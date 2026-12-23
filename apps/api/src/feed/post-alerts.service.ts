import { Injectable } from '@nestjs/common';
import { ANDROID_CHANNELS } from '@bgym/shared';
import { NotificationSettingsService } from '../notifications/notification-settings.service.js';
import { PushService } from '../notifications/push.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { CommunityAccessService } from './community-access.service.js';

/** A post's (or comment's) likes alert the phone at most this often, however many come in. */
const LIKES_EVERY = 60 * 60_000;
const MAX_QUOTE = 120;

const quoted = (text: string) => {
  const letters = Array.from(new Intl.Segmenter().segment(text), (s) => s.segment); // whole emojis
  return `“${letters.length > MAX_QUOTE ? `${letters.slice(0, MAX_QUOTE).join('').trimEnd()}…` : text}”`;
};
const withOthers = (name: string, others: number) => (others === 0 ? name : `${name} and ${others} ${others === 1 ? 'other' : 'others'}`);
/** Not told about likes in the last hour. */
const dueForLikes = () => ({ OR: [{ likesAlertedAt: null }, { likesAlertedAt: { lt: new Date(Date.now() - LIKES_EVERY) } }] });

/** Likes and comments on a member's own post, and replies to and likes on their comments, on their phone if they want it. Never delays or fails the like or comment. */
@Injectable()
export class PostAlertsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: NotificationSettingsService,
    private readonly push: PushService,
    private readonly access: CommunityAccessService,
  ) {}

  liked(post: { id: string; authorKind: string; authorUserId: string }, byId: string): void {
    if (post.authorKind !== 'member' || post.authorUserId === byId) return;
    void (async () => {
      if (!(await this.settings.allowing([post.authorUserId], 'likes', 'push')).has(post.authorUserId)) return;
      // Claim the hour first, so likes at the same moment (or two servers) send one alert.
      const { count } = await this.prisma.post.updateMany({ where: { id: post.id, ...dueForLikes() }, data: { likesAlertedAt: new Date() } });
      if (!count) return;
      const [name, others] = await Promise.all([this.nameOf(byId), this.prisma.postLike.count({ where: { postId: post.id, userId: { notIn: [byId, post.authorUserId] } } })]);
      await this.send(post.authorUserId, post.id, 'New like', `${withOthers(name, others)} liked your post.`);
    })().catch(() => undefined);
  }

  likedComment(comment: { id: string; postId: string; userId: string; body: string }, byId: string): void {
    const writer = comment.userId;
    if (writer === byId) return;
    void (async () => {
      if (!(await this.settings.allowing([writer], 'likes', 'push')).has(writer) || !(await this.canOpen(writer, comment.postId))) return;
      const { count } = await this.prisma.postComment.updateMany({ where: { id: comment.id, ...dueForLikes() }, data: { likesAlertedAt: new Date() } });
      if (!count) return;
      const [name, others] = await Promise.all([this.nameOf(byId), this.prisma.commentLike.count({ where: { commentId: comment.id, userId: { notIn: [byId, writer] } } })]);
      await this.send(writer, comment.postId, 'New like', `${withOthers(name, others)} liked your comment: ${quoted(comment.body)}`);
    })().catch(() => undefined);
  }

  /** Tells the post's author, or the person answered. The author being answered hears it once, as a reply. */
  commented(post: { id: string; authorKind: string; authorUserId: string }, byId: string, text: string, answeredId?: string): void {
    const tell = async (userId: string, did: 'commented' | 'replied to you') => {
      if (userId === byId || !(await this.settings.allowing([userId], 'comments', 'push')).has(userId)) return;
      if (did === 'replied to you' && !(await this.canOpen(userId, post.id))) return;
      await this.send(userId, post.id, did === 'commented' ? 'New comment' : 'New reply', `${await this.nameOf(byId)} ${did}: ${quoted(text)}`);
    };
    if (answeredId) void tell(answeredId, 'replied to you').catch(() => undefined);
    if (post.authorKind === 'member' && post.authorUserId !== answeredId) void tell(post.authorUserId, 'commented').catch(() => undefined);
  }

  /** Someone may have commented before the post's author went private or blocked them. */
  private async canOpen(userId: string, postId: string): Promise<boolean> {
    const audience = await this.access.audience({ userId, roles: [] });
    return (await this.prisma.post.count({ where: { id: postId, ...this.access.postsFor(audience) } })) > 0;
  }

  private async nameOf(userId: string): Promise<string> {
    return (await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { name: true } })).name ?? 'BGYM member';
  }

  private send(userId: string, postId: string, title: string, body: string): Promise<number> {
    return this.push.send([userId], { title, body, channelId: ANDROID_CHANNELS.community, data: { url: `/post/${postId}` } });
  }
}
