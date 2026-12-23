import { Injectable, NotFoundException } from '@nestjs/common';
import { COMMENTS_PAGE_SIZE, REPLIES_SHOWN, type CommentInput, type CommentPage, type LikeResult, type PostComment, type ReplyPage, type ReportInput } from '@bgym/shared';
import { AuditService } from '../audit/audit.service.js';
import { StorageService } from '../media/storage.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { type Audience, CommunityAccessService, type Viewer } from './community-access.service.js';
import { decodeCursor, encodeCursor } from './cursor.js';
import { PostAlertsService } from './post-alerts.service.js';
import { fileReport, PostsService } from './posts.service.js';

const commentSelect = (viewerId: string) => ({ id: true, body: true, createdAt: true, userId: true, parentId: true, replyToUserId: true, parent: { select: { userId: true } }, replyTo: { select: { name: true } }, user: { select: { id: true, name: true, avatarThumbKey: true } },
  likeCount: true, likes: { where: { userId: viewerId }, select: { userId: true } },
}) satisfies Prisma.PostCommentSelect;
const GONE = 'This comment is no longer there.';
type CommentRow = Prisma.PostCommentGetPayload<{ select: ReturnType<typeof commentSelect> }>;

/**
 * Comments on posts. Anyone who can see a post can read its comments; people who belong
 * to a gym can comment. A comment can be deleted by its writer, by the post's author, and by
 * the gym's owners and managers (and the BGYM team). Replies sit one level deep, under the comment
 * that started the thread, and go when it's deleted.
 */
@Injectable()
export class CommentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly posts: PostsService,
    private readonly access: CommunityAccessService,
    private readonly audit: AuditService,
    private readonly storage: StorageService,
    private readonly alerts: PostAlertsService,
  ) {}

  /** Top comments with their first replies, oldest first, like a conversation. */
  async list(viewer: Viewer, postId: string, cursor?: string): Promise<CommentPage> {
    const { post, audience } = await this.posts.visible(viewer, postId);
    const after = decodeCursor(cursor);
    const shown: Prisma.PostCommentWhereInput = { status: 'published', userId: { notIn: [...audience.hidden] } };
    const rows = await this.prisma.postComment.findMany({
      where: {
        postId,
        parentId: null,
        ...shown,
        ...(after && { OR: [{ createdAt: { gt: after.createdAt } }, { createdAt: after.createdAt, id: { gt: after.id } }] }),
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: COMMENTS_PAGE_SIZE + 1,
      select: {
        ...commentSelect(viewer.userId),
        replies: { where: shown, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], take: REPLIES_SHOWN, select: commentSelect(viewer.userId) },
        _count: { select: { replies: { where: shown } } },
      },
    });
    const page = rows.slice(0, COMMENTS_PAGE_SIZE);
    return {
      comments: page.map((c) => ({
        ...this.toComment(c, audience, post),
        replies: c.replies.map((r) => this.toComment(r, audience, post)),
        replyCount: c._count.replies,
        repliesCursor: c._count.replies > c.replies.length && c.replies.length ? encodeCursor(c.replies.at(-1)!) : null,
      })),
      nextCursor: rows.length > COMMENTS_PAGE_SIZE ? encodeCursor(page.at(-1)!) : null,
      canComment: this.access.canInteract(audience),
    };
  }

  /** The rest of a comment's replies, oldest first. */
  async replies(viewer: Viewer, commentId: string, cursor?: string): Promise<ReplyPage> {
    const parent = await this.prisma.postComment.findFirst({ where: { id: commentId, parentId: null, status: 'published' }, select: { postId: true, userId: true } });
    if (!parent) throw new NotFoundException('Comment not found');
    const { post, audience } = await this.posts.visible(viewer, parent.postId);
    if (audience.hidden.has(parent.userId)) throw new NotFoundException('Comment not found');
    const after = decodeCursor(cursor);
    const rows = await this.prisma.postComment.findMany({
      where: {
        parentId: commentId,
        status: 'published',
        userId: { notIn: [...audience.hidden] },
        ...(after && { OR: [{ createdAt: { gt: after.createdAt } }, { createdAt: after.createdAt, id: { gt: after.id } }] }),
      },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: COMMENTS_PAGE_SIZE + 1,
      select: commentSelect(viewer.userId),
    });
    const page = rows.slice(0, COMMENTS_PAGE_SIZE);
    return { replies: page.map((r) => this.toComment(r, audience, post)), nextCursor: rows.length > COMMENTS_PAGE_SIZE ? encodeCursor(page.at(-1)!) : null };
  }

  async add(viewer: Viewer, postId: string, { body, replyTo }: CommentInput): Promise<PostComment> {
    const { post, audience } = await this.posts.visible(viewer, postId);
    this.access.requireCanInteract(audience);
    await this.access.requireRules(viewer.userId);
    const answered = replyTo ? await this.prisma.postComment.findFirst({ where: { id: replyTo, postId, status: 'published', userId: { notIn: [...audience.hidden] } }, select: { id: true, userId: true, parentId: true } }) : null;
    if (replyTo && !answered) throw new NotFoundException(GONE);
    const parentId = answered && (answered.parentId ?? answered.id);
    const comment = await this.prisma.$transaction(async (tx) => {
      // Holds the thread until this is saved, so a reply can't slip in as its comment is deleted.
      if (parentId && !(await tx.postComment.updateMany({ where: { id: parentId, status: 'published' }, data: { status: 'published' } })).count) throw new NotFoundException(GONE);
      const created = await tx.postComment.create({ data: { postId, userId: viewer.userId, body, parentId, replyToUserId: answered?.userId }, select: commentSelect(viewer.userId) });
      await tx.post.update({ where: { id: postId }, data: { commentCount: { increment: 1 } } });
      return created;
    });
    this.alerts.commented(post, viewer.userId, body, answered?.userId);
    return this.toComment(comment, audience, post);
  }

  async remove(viewer: Viewer, commentId: string): Promise<{ commentCount: number }> {
    const comment = await this.prisma.postComment.findFirst({
      where: { id: commentId, status: 'published' },
      select: { id: true, userId: true, postId: true, post: { select: { gymId: true, authorKind: true, authorUserId: true } } },
    });
    if (!comment) throw new NotFoundException('Comment not found');
    const audience = await this.access.audience(viewer);
    if (!this.canDelete(audience, comment.userId, comment.post)) throw new NotFoundException('Comment not found');
    // Exactly once: two taps can't decrement the count twice.
    const commentCount = await this.prisma.$transaction(async (tx) => {
      await removeThread(tx, commentId);
      return (await tx.post.findUniqueOrThrow({ where: { id: comment.postId }, select: { commentCount: true } })).commentCount;
    });
    if (comment.userId !== viewer.userId && comment.post.authorUserId !== viewer.userId) {
      await this.audit.record({ action: 'comment.removed', actorId: viewer.userId, targetType: 'comment', targetId: commentId, metadata: { gymId: comment.post.gymId } });
    }
    return { commentCount };
  }

  /** Same rules as liking a post. Counts stay exact under double taps. */
  async like(viewer: Viewer, commentId: string, on: boolean): Promise<LikeResult> {
    const comment = await this.prisma.postComment.findFirst({ where: { id: commentId, status: 'published' }, select: { id: true, postId: true, userId: true, body: true } });
    if (!comment) throw new NotFoundException('Comment not found');
    const { audience } = await this.posts.visible(viewer, comment.postId);
    if (audience.hidden.has(comment.userId)) throw new NotFoundException('Comment not found');
    this.access.requireCanInteract(audience);
    const pair = { commentId, userId: viewer.userId };
    const { changed, likeCount } = await this.prisma.$transaction(async (tx) => {
      const { count } = on ? await tx.commentLike.createMany({ data: [pair], skipDuplicates: true }) : await tx.commentLike.deleteMany({ where: pair });
      const after = await tx.postComment.update({ where: { id: commentId }, data: { likeCount: { increment: on ? count : -count } }, select: { likeCount: true } });
      return { changed: count > 0, likeCount: after.likeCount };
    });
    if (on && changed) this.alerts.likedComment(comment, viewer.userId);
    return { likeCount, likedByMe: on };
  }

  async report(viewer: Viewer, commentId: string, input: ReportInput): Promise<void> {
    const comment = await this.prisma.postComment.findFirst({ where: { id: commentId, status: 'published' }, select: { postId: true, userId: true } });
    if (!comment) throw new NotFoundException('Comment not found');
    const { audience } = await this.posts.visible(viewer, comment.postId);
    if (audience.hidden.has(comment.userId)) throw new NotFoundException('Comment not found');
    await fileReport(this.prisma, viewer.userId, 'comment', commentId, input);
  }

  private canDelete(a: Audience, commentUserId: string, post: { gymId: string; authorKind: string; authorUserId: string }): boolean {
    return commentUserId === a.userId || (post.authorKind === 'member' && post.authorUserId === a.userId) || this.access.moderates(a, post.gymId);
  }

  private toComment(
    c: CommentRow,
    a: Audience,
    post: { gymId: string; authorKind: string; authorUserId: string },
  ): PostComment {
    return {
      id: c.id,
      body: c.body,
      author: { id: c.user.id, name: c.user.name ?? 'BGYM member', avatarUrl: this.storage.avatarUrl(c.user.avatarThumbKey) },
      canDelete: this.canDelete(a, c.userId, post),
      createdAt: c.createdAt.toISOString(),
      parentId: c.parentId,
      // Only when it isn't clear from the thread, and never someone blocked.
      replyTo: c.replyToUserId && c.replyToUserId !== c.parent?.userId && !a.hidden.has(c.replyToUserId) ? (c.replyTo?.name ?? 'BGYM member') : null,
      likeCount: c.likeCount,
      likedByMe: c.likes.length > 0,
    };
  }
}

/** Removes a comment, and its replies if it has any, and takes them off the post's count. Returns how many went (0: already gone). */
export async function removeThread(tx: Prisma.TransactionClient, commentId: string): Promise<number> {
  const removed = { status: 'removed' as const };
  // One after the other: a reply being saved right now holds the comment, and is there for the second line.
  const { count } = await tx.postComment.updateMany({ where: { id: commentId, status: 'published' }, data: removed });
  if (!count) return 0;
  const replies = await tx.postComment.updateMany({ where: { parentId: commentId, status: 'published' }, data: removed });
  const total = count + replies.count;
  const { postId } = await tx.postComment.findUniqueOrThrow({ where: { id: commentId }, select: { postId: true } });
  await tx.post.update({ where: { id: postId }, data: { commentCount: { decrement: total } } });
  return total;
}
