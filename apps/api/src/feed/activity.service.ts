import { Injectable } from '@nestjs/common';
import { PEOPLE_PAGE_SIZE, type ActivityItem, type ActivityPage } from '@bgym/shared';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { decodeCursor, encodeCursor } from './cursor.js';
import { PeopleService, personSelect } from './people.service.js';
import { PostsService } from './posts.service.js';

const REQUESTS_SHOWN = 50;

interface Happened {
  kind: ActivityItem['type'];
  /** The follower, the liked post or comment, or the comment or reply written. */
  id: string;
  at: Date;
  personId: string;
  postId: string | null;
  others: number;
  text: string | null;
}

/**
 * What happened to someone in the community, read from what's there now: an unfollow, a like
 * taken back, a deleted comment or a block takes it out again.
 */
@Injectable()
export class ActivityService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly people: PeopleService,
    private readonly posts: PostsService,
  ) {}

  /** Newest first. */
  async page(userId: string, cursor?: string): Promise<ActivityPage> {
    const after = decodeCursor(cursor);
    const [me, requests, rows] = await Promise.all([
      this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { activitySeenAt: true } }),
      after ? [] : this.prisma.followRequest.findMany({ where: { followedId: userId, follower: { status: 'active' } }, orderBy: { createdAt: 'desc' }, take: REQUESTS_SHOWN, select: { follower: { select: personSelect } } }),
      this.prisma.$queryRaw<Happened[]>`
        SELECT * FROM (${this.happened(userId)}) h
        ${after ? Prisma.sql`WHERE (h.at, h.id) < (${after.createdAt}, ${after.id}::uuid)` : Prisma.empty}
        ORDER BY h.at DESC, h.id DESC
        LIMIT ${PEOPLE_PAGE_SIZE + 1}`,
    ]);
    const page = rows.slice(0, PEOPLE_PAGE_SIZE);
    const users = await this.prisma.user.findMany({ where: { id: { in: page.map((r) => r.personId) } }, select: personSelect });
    const [asking, listed, posts] = await Promise.all([
      this.people.toPeople(userId, requests.map((r) => r.follower)),
      this.people.toPeople(userId, users),
      this.posts.previews(page.flatMap((r) => r.postId ?? [])),
    ]);
    const people = new Map(listed.map((p) => [p.id, p]));
    const last = page.at(-1);
    return {
      requests: asking,
      items: page.flatMap((r): ActivityItem[] => {
        const person = people.get(r.personId);
        if (!person) return [];
        const base = { id: `${r.kind}:${r.id}`, person, at: r.at.toISOString(), isNew: !me.activitySeenAt || r.at > me.activitySeenAt };
        if (r.kind === 'follow') return [{ type: 'follow', ...base }];
        const post = posts.get(r.postId!);
        if (!post) return [];
        if (r.kind === 'like') return [{ type: 'like', ...base, others: r.others, post }];
        const text = r.text ?? '';
        return [r.kind === 'comment_like' ? { type: 'comment_like', ...base, others: r.others, text, post } : { type: r.kind, ...base, text, post }];
      }),
      nextCursor: rows.length > PEOPLE_PAGE_SIZE && last ? encodeCursor({ createdAt: last.at, id: last.id }) : null,
    };
  }

  /** How many lines are new since Activity was last opened, with follow requests. */
  async unread(userId: string): Promise<number> {
    const { activitySeenAt } = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { activitySeenAt: true } });
    const [requests, [found]] = await Promise.all([
      this.prisma.followRequest.count({ where: { followedId: userId, follower: { status: 'active' }, ...(activitySeenAt && { createdAt: { gt: activitySeenAt } }) } }),
      this.prisma.$queryRaw<[{ count: number }]>`SELECT count(*)::int AS count FROM (${this.happened(userId, activitySeenAt)}) h`,
    ]);
    return requests + found.count;
  }

  async markSeen(userId: string): Promise<void> {
    await this.prisma.user.update({ where: { id: userId }, data: { activitySeenAt: new Date() } });
  }

  /** New followers, likes (one line per post, by its latest like) and comments on their own posts, and replies to them and likes on their comments on any post they can open; not what they did themselves. */
  private happened(userId: string, since?: Date | null): Prisma.Sql {
    const recent = (createdAt: Prisma.Sql) => (since ? Prisma.sql`AND ${createdAt} > ${since}` : Prisma.empty);
    const liveGym = Prisma.sql`(g.id IS NULL OR g.status = 'active')`; // names no gym, or a live one
    const theirPosts = Prisma.sql`p."authorUserId" = ${userId}::uuid AND p."authorKind" = 'member' AND p.status = 'published' AND ${liveGym}`;
    const notBlocked = (id: Prisma.Sql) => Prisma.sql`NOT EXISTS (
      SELECT 1 FROM user_blocks b WHERE (b."blockerId" = ${userId}::uuid AND b."blockedId" = ${id}) OR (b."blockerId" = ${id} AND b."blockedId" = ${userId}::uuid))`;
    const byOthers = Prisma.sql`u.status = 'active' AND u.id <> ${userId}::uuid AND ${notBlocked(Prisma.sql`u.id`)}`;
    // Posts (p, by a) they commented on and can still open.
    const canOpen = Prisma.sql`p.status = 'published' AND ${liveGym} AND (p."authorKind" = 'gym' OR a.id = ${userId}::uuid OR (${notBlocked(Prisma.sql`a.id`)}
          AND (NOT a."isPrivate" OR EXISTS (SELECT 1 FROM follows f WHERE f."followerId" = ${userId}::uuid AND f."followedId" = a.id))))`;
    return Prisma.sql`
      SELECT 'follow' AS kind, f."followerId" AS id, f."createdAt" AS at, f."followerId" AS "personId", NULL::uuid AS "postId", 0 AS others, NULL AS text
      FROM follows f JOIN users u ON u.id = f."followerId"
      WHERE f."followedId" = ${userId}::uuid AND ${byOthers} ${recent(Prisma.sql`f."createdAt"`)}
      UNION ALL
      SELECT 'like', p.id, max(l."createdAt"), (array_agg(l."userId" ORDER BY l."createdAt" DESC, l."userId"))[1], p.id, count(*)::int - 1, NULL
      FROM posts p LEFT JOIN gyms g ON g.id = p."gymId" JOIN post_likes l ON l."postId" = p.id JOIN users u ON u.id = l."userId"
      WHERE ${theirPosts} AND ${byOthers} ${recent(Prisma.sql`l."createdAt"`)}
      GROUP BY p.id
      UNION ALL
      SELECT 'comment', c.id, c."createdAt", c."userId", p.id, 0, c.body
      FROM posts p LEFT JOIN gyms g ON g.id = p."gymId" JOIN post_comments c ON c."postId" = p.id JOIN users u ON u.id = c."userId"
      WHERE ${theirPosts} AND c.status = 'published' AND c."replyToUserId" IS DISTINCT FROM ${userId}::uuid AND ${byOthers} ${recent(Prisma.sql`c."createdAt"`)}
      UNION ALL
      SELECT 'reply', c.id, c."createdAt", c."userId", p.id, 0, c.body
      FROM post_comments c JOIN posts p ON p.id = c."postId" LEFT JOIN gyms g ON g.id = p."gymId" JOIN users u ON u.id = c."userId" JOIN users a ON a.id = p."authorUserId"
      WHERE c."replyToUserId" = ${userId}::uuid AND c.status = 'published' AND ${canOpen} AND ${byOthers} ${recent(Prisma.sql`c."createdAt"`)}
      UNION ALL
      SELECT 'comment_like', c.id, max(l."createdAt"), (array_agg(l."userId" ORDER BY l."createdAt" DESC, l."userId"))[1], p.id, count(*)::int - 1, c.body
      FROM post_comments c JOIN comment_likes l ON l."commentId" = c.id JOIN posts p ON p.id = c."postId" LEFT JOIN gyms g ON g.id = p."gymId" JOIN users u ON u.id = l."userId" JOIN users a ON a.id = p."authorUserId"
      WHERE c."userId" = ${userId}::uuid AND c.status = 'published' AND ${canOpen} AND ${byOthers} ${recent(Prisma.sql`l."createdAt"`)}
      GROUP BY c.id, p.id`;
  }
}
