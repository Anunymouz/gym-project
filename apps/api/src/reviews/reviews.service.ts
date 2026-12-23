import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import {
  REVIEWS_PAGE_SIZE,
  reviewerName,
  toRating,
  type MyReview,
  type ReceivedReviews,
  type ReportInput,
  type Review,
  type ReviewInput,
  type ReviewPage,
  type ReviewSummary,
  type ReviewTargetType,
} from '@bgym/shared';
import { AuditService } from '../audit/audit.service.js';
import { CommunityAccessService, type Viewer } from '../feed/community-access.service.js';
import { decodeCursor, encodeCursor } from '../feed/cursor.js';
import { fileReport } from '../feed/posts.service.js';
import { Prisma } from '../generated/prisma/client.js';
import { StorageService } from '../media/storage.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { buyableProduct } from '../store/catalogue.service.js';
import { listedWhere } from '../trainers/trainers.service.js';

const reviewSelect = {
  id: true, userId: true, rating: true, body: true, reply: true, repliedAt: true, editedAt: true, createdAt: true,
  user: { select: { name: true, firstName: true, lastName: true, avatarThumbKey: true } },
  product: { select: { title: true } },
} satisfies Prisma.ReviewSelect;
type Row = Prisma.ReviewGetPayload<{ select: typeof reviewSelect }>;

const NOT_ELIGIBLE: Record<ReviewTargetType, string> = {
  gym: 'Reviews are from people who have been members of this gym on BGYM.',
  trainer: 'You can review a trainer after your first session with them.',
  product: 'You can review a product once your order has been delivered.',
};
const OWN: Record<ReviewTargetType, string> = {
  gym: 'You work at this gym, so you can’t review it.',
  trainer: 'You can’t review yourself.',
  product: 'You can’t review your own products.',
};
const REMOVED = 'Your review was removed by the BGYM team because it broke our community rules.';

const target = (type: ReviewTargetType, id: string) => (type === 'gym' ? { gymId: id } : type === 'trainer' ? { trainerId: id } : { productId: id });

/**
 * Reviews of gyms, trainers and products. Only people who paid can write one: a gym's members
 * (now or before), a trainer's clients after a session, a product's buyers after delivery. The
 * people behind it can't review themselves, but can answer each review once, in public.
 * Averages live on the gym, trainer or product and are kept by a database trigger.
 */
@Injectable()
export class ReviewsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly access: CommunityAccessService,
    private readonly audit: AuditService,
  ) {}

  /** Newest first, for anyone signed in, while the gym, trainer or product is live. */
  async list(viewer: Viewer, type: ReviewTargetType, id: string, cursor?: string): Promise<ReviewPage> {
    if (!(await this.isLive(type, id))) throw new NotFoundException('Not found');
    const { hidden } = await this.access.audience(viewer);
    const where = target(type, id);
    const [summary, page] = await Promise.all([this.summary(where), this.page({ ...where, userId: { notIn: [...hidden] } }, cursor)]);
    return { summary, reviews: page.rows.map((r) => this.toReview(r, viewer.userId)), nextCursor: page.nextCursor };
  }

  /** The viewer's own review and whether they can write one. Works for trainers and products no longer listed. */
  async mine(userId: string, type: ReviewTargetType, id: string): Promise<MyReview> {
    const about = await this.about(type, id);
    const [review, reason] = await Promise.all([
      this.prisma.review.findFirst({ where: { userId, ...target(type, id) }, select: { rating: true, body: true, status: true } }),
      this.blockedReason(userId, type, id),
    ]);
    const removed = !!review && review.status !== 'published';
    return {
      target: { type, id, ...about },
      canReview: !removed && !reason,
      reason: removed ? REMOVED : reason,
      review: review && !removed ? { rating: review.rating, body: review.body } : null,
    };
  }

  /** Writes the person's review, or updates the one they have. */
  async save(userId: string, type: ReviewTargetType, id: string, input: ReviewInput): Promise<MyReview> {
    await this.about(type, id);
    const reason = await this.blockedReason(userId, type, id);
    if (reason) throw new ForbiddenException(reason);
    await this.access.requireRules(userId);
    const where = { userId, ...target(type, id) };
    const data = { rating: input.rating, body: input.body || null };
    const edit = () => this.prisma.review.updateMany({ where: { ...where, status: 'published' }, data: { ...data, editedAt: new Date() } });
    if ((await edit()).count === 0) {
      try {
        await this.prisma.review.create({ data: { ...where, ...data } });
      } catch (err) {
        if (!(err instanceof Prisma.PrismaClientKnownRequestError) || err.code !== 'P2002') throw err;
        // They already have one: sent twice at the same moment (edit it), or removed by the BGYM team.
        if ((await edit()).count === 0) throw new ForbiddenException(REMOVED);
      }
    }
    return this.mine(userId, type, id);
  }

  async remove(userId: string, type: ReviewTargetType, id: string): Promise<void> {
    const { count } = await this.prisma.review.deleteMany({ where: { userId, ...target(type, id), status: 'published' } });
    if (!count) throw new NotFoundException('Review not found');
  }

  async report(viewer: Viewer, reviewId: string, input: ReportInput): Promise<void> {
    const review = await this.prisma.review.findFirst({ where: { id: reviewId, status: 'published' }, select: { userId: true } });
    if (!review) throw new NotFoundException('Review not found');
    if (review.userId === viewer.userId) throw new BadRequestException('This is your own review. You can edit or delete it.');
    await fileReport(this.prisma, viewer.userId, 'review', reviewId, input);
  }

  // ── The gym, trainer or seller ──

  async received(viewerId: string, where: Prisma.ReviewWhereInput, cursor?: string): Promise<ReceivedReviews> {
    const [summary, unanswered, page] = await Promise.all([
      this.summary(where),
      this.prisma.review.count({ where: { ...where, status: 'published', reply: null } }),
      this.page(where, cursor),
    ]);
    return { summary, unanswered, reviews: page.rows.map((r) => ({ ...this.toReview(r, viewerId), subject: r.product?.title ?? null })), nextCursor: page.nextCursor };
  }

  /** Writes, changes or (with null) takes back the public answer. */
  async reply(viewer: Viewer, reviewId: string, body: string | null): Promise<void> {
    const { count } = await this.prisma.review.updateMany({
      where: { id: reviewId, status: 'published', ...(body === null && { reply: { not: null } }), OR: this.answersFor(viewer) },
      data: { reply: body, repliedAt: body === null ? null : new Date(), repliedById: body === null ? null : viewer.userId },
    });
    if (!count) throw new NotFoundException('Review not found');
  }

  /** BGYM team: takes down an abusive reply and closes the reports on it. The review stays. */
  async removeReply(actorId: string, reviewId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.review.updateMany({ where: { id: reviewId, reply: { not: null } }, data: { reply: null, repliedAt: null, repliedById: null } });
      if (!count) throw new NotFoundException('Not found, or already removed');
      await tx.report.updateMany({ where: { targetType: 'review', targetId: reviewId, status: 'open' }, data: { status: 'actioned', resolvedAt: new Date(), resolvedById: actorId } });
    });
    await this.audit.record({ action: 'review.reply_removed', actorId, targetType: 'review', targetId: reviewId });
  }

  // ── helpers ──

  /** Whose reviews this person may answer: gyms they own or manage, themselves as a trainer, their products. */
  private answersFor(viewer: Viewer): Prisma.ReviewWhereInput[] {
    const { userId } = viewer;
    return [
      { gym: { staff: { some: { userId, role: { in: ['owner', 'manager'] } } } } },
      { trainer: { userId } },
      { product: { seller: { type: 'partner', users: { some: { userId } } } } },
      ...(viewer.roles.includes('admin') ? [{ product: { seller: { type: 'platform' as const } } }] : []),
    ];
  }

  private async isLive(type: ReviewTargetType, id: string): Promise<boolean> {
    if (type === 'gym') return (await this.prisma.gym.count({ where: { id, status: 'active' } })) > 0;
    if (type === 'trainer') return (await this.prisma.trainer.count({ where: { id, ...listedWhere() } })) > 0;
    return (await this.prisma.product.count({ where: { id, ...buyableProduct() } })) > 0;
  }

  /** What's being reviewed, by name and picture (404 if it doesn't exist). */
  private async about(type: ReviewTargetType, id: string): Promise<{ name: string; imageUrl: string | null }> {
    const url = (key?: string | null) => (key ? this.storage.publicUrl(key) : null);
    if (type === 'gym') {
      const g = await this.prisma.gym.findUnique({ where: { id }, select: { name: true, coverUrl: true } });
      if (g) return { name: g.name, imageUrl: g.coverUrl };
    } else if (type === 'trainer') {
      const t = await this.prisma.trainer.findUnique({ where: { id }, select: { photoThumbKey: true, user: { select: { name: true } } } });
      if (t) return { name: t.user.name ?? 'Trainer', imageUrl: url(t.photoThumbKey) };
    } else {
      const p = await this.prisma.product.findUnique({ where: { id }, select: { title: true, images: { orderBy: { sortOrder: 'asc' }, take: 1, select: { thumbKey: true } } } });
      if (p) return { name: p.title, imageUrl: url(p.images[0]?.thumbKey) };
    }
    throw new NotFoundException('Not found');
  }

  /** Why this person can't review it, or null if they can. */
  private async blockedReason(userId: string, type: ReviewTargetType, id: string): Promise<string | null> {
    const now = new Date();
    let own: number;
    let paid: number;
    if (type === 'gym') {
      [own, paid] = await Promise.all([
        this.prisma.gym.count({ where: { id, OR: [{ staff: { some: { userId } } }, { trainers: { some: { userId, status: 'active' } } }] } }),
        this.prisma.membership.count({ where: { userId, gymId: id, status: { in: ['active', 'expired'] }, startsAt: { lte: now } } }),
      ]);
    } else if (type === 'trainer') {
      [own, paid] = await Promise.all([
        this.prisma.trainer.count({ where: { id, userId } }),
        // A session that has ended counts even if the trainer hasn't marked it completed: they can't hold a review back.
        this.prisma.booking.count({ where: { userId, trainerId: id, OR: [{ status: 'completed' }, { status: 'confirmed', endsAt: { lte: now } }] } }),
      ]);
    } else {
      [own, paid] = await Promise.all([
        this.prisma.partnerUser.count({ where: { userId, seller: { products: { some: { id } } } } }),
        this.prisma.orderItem.count({ where: { variant: { productId: id }, order: { userId, status: 'delivered' } } }),
      ]);
    }
    return own ? OWN[type] : paid ? null : NOT_ELIGIBLE[type];
  }

  private async summary(where: Prisma.ReviewWhereInput): Promise<ReviewSummary> {
    const groups = await this.prisma.review.groupBy({ by: ['rating'], where: { ...where, status: 'published' }, _count: true });
    const breakdown: ReviewSummary['breakdown'] = [0, 0, 0, 0, 0];
    for (const g of groups) breakdown[g.rating - 1] = g._count;
    const count = breakdown.reduce((n, c) => n + c, 0);
    return { rating: toRating(count, breakdown.reduce((n, c, i) => n + c * (i + 1), 0)), breakdown };
  }

  private async page(where: Prisma.ReviewWhereInput, cursor?: string): Promise<{ rows: Row[]; nextCursor: string | null }> {
    const after = decodeCursor(cursor);
    const rows = await this.prisma.review.findMany({
      where: { ...where, status: 'published', ...(after && { OR: [{ createdAt: { lt: after.createdAt } }, { createdAt: after.createdAt, id: { lt: after.id } }] }) },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: REVIEWS_PAGE_SIZE + 1,
      select: reviewSelect,
    });
    const page = rows.slice(0, REVIEWS_PAGE_SIZE);
    return { rows: page, nextCursor: rows.length > REVIEWS_PAGE_SIZE ? encodeCursor(page.at(-1)!) : null };
  }

  private toReview(r: Row, viewerId: string): Review {
    return {
      id: r.id,
      rating: r.rating,
      body: r.body,
      author: { id: r.userId, name: reviewerName(r.user.firstName, r.user.lastName, r.user.name), avatarUrl: this.storage.avatarUrl(r.user.avatarThumbKey) },
      mine: r.userId === viewerId,
      createdAt: r.createdAt.toISOString(),
      edited: r.editedAt !== null,
      reply: r.reply && r.repliedAt ? { body: r.reply, at: r.repliedAt.toISOString() } : null,
    };
  }
}
