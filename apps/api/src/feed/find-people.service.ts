import { Injectable } from '@nestjs/common';
import { PEOPLE_PAGE_SIZE, type PersonListItem, type SuggestedPerson } from '@bgym/shared';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { CommunityAccessService, type Viewer } from './community-access.service.js';
import { PeopleService, personSelect } from './people.service.js';

const SUGGESTIONS = 20;
/** "Active on BGYM" means posted in this long. */
const RECENT_POSTS = 30 * 24 * 60 * 60_000;

/**
 * Finding people to follow, by name or from suggestions. Nobody is told where someone trains
 * unless that person posts from there, and people who only shop or book can't be searched for.
 */
@Injectable()
export class FindPeopleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: CommunityAccessService,
    private readonly people: PeopleService,
  ) {}

  /** Each word must start a part of the name. The people you follow come first, then the most followed. */
  async search(viewer: Viewer, q: string): Promise<PersonListItem[]> {
    const words = q.toLowerCase().split(/[\s-]+/).filter(Boolean);
    if (!words.length) return [];
    const { hidden } = await this.access.audience(viewer);
    const out = [viewer.userId, ...hidden];
    const matches = words.map((w) => Prisma.sql`AND ' ' || replace(lower(u.name), '-', ' ') LIKE ${`% ${w.replace(/[\\%_]/g, '\\$&')}%`}`);
    const found = await this.prisma.$queryRaw<Array<{ id: string; name: string; avatarThumbKey: string | null }>>`
      SELECT u.id, u.name, u."avatarThumbKey"
      FROM users u
      WHERE u.status = 'active' AND u.id <> ALL(${out}::uuid[])
        AND (u."communityAcceptedAt" IS NOT NULL OR EXISTS (SELECT 1 FROM follows f WHERE f."followerId" = u.id))
        ${Prisma.join(matches, ' ')}
      ORDER BY EXISTS (SELECT 1 FROM follows f WHERE f."followerId" = ${viewer.userId}::uuid AND f."followedId" = u.id) DESC,
        (SELECT count(*) FROM follows f WHERE f."followedId" = u.id) DESC, u.name, u.id
      LIMIT ${PEOPLE_PAGE_SIZE}`;
    return this.people.toPeople(viewer.userId, found);
  }

  /** Followers first, then people followed by those you follow, then people posting from your gyms, then anyone active. */
  async suggestions(viewer: Viewer): Promise<SuggestedPerson[]> {
    const audience = await this.access.audience(viewer);
    const me = viewer.userId;
    const byMine = { follower: { status: 'active', followers: { some: { followerId: me } } } } satisfies Prisma.FollowWhereInput;
    const memberPosts = { authorKind: 'member', status: 'published', gym: { status: 'active' } } satisfies Prisma.PostWhereInput;
    const fromMyGyms = { ...memberPosts, gymId: { in: this.access.communityGyms(audience) } } satisfies Prisma.PostWhereInput;
    const notYet = { id: { notIn: [me, ...audience.hidden] }, status: 'active', name: { not: null }, followers: { none: { followerId: me } }, followRequests: { none: { followerId: me } } } satisfies Prisma.UserWhereInput;
    const most = { orderBy: [{ followers: { _count: 'desc' } }, { id: 'asc' }], take: SUGGESTIONS } satisfies Prisma.UserFindManyArgs;

    const [followers, mutual, gymMates, active] = await Promise.all([
      this.prisma.user.findMany({ where: { ...notYet, following: { some: { followedId: me } } }, ...most, select: personSelect }),
      this.prisma.user.findMany({
        where: { AND: [notYet, { followers: { some: byMine } }] },
        ...most,
        select: { ...personSelect, followers: { where: byMine, take: 1, orderBy: { createdAt: 'desc' }, select: { follower: { select: { name: true } } } }, _count: { select: { followers: { where: byMine } } } },
      }),
      this.prisma.user.findMany({ where: { ...notYet, isPrivate: false, posts: { some: fromMyGyms } }, ...most, select: { ...personSelect, posts: { where: fromMyGyms, take: 1, orderBy: { createdAt: 'desc' }, select: { gym: { select: { name: true } } } } } }),
      this.prisma.user.findMany({ where: { ...notYet, isPrivate: false, posts: { some: { ...memberPosts, createdAt: { gt: new Date(Date.now() - RECENT_POSTS) } } } }, ...most, select: personSelect }),
    ]);

    const reasons = new Map<string, string>();
    const chosen: typeof followers = [];
    const add = (p: (typeof followers)[number], reason: string) => {
      if (reasons.has(p.id) || chosen.length >= SUGGESTIONS) return;
      reasons.set(p.id, reason);
      chosen.push(p);
    };
    for (const p of followers) add(p, 'Follows you');
    for (const p of mutual.sort((a, b) => b._count.followers - a._count.followers)) {
      const others = p._count.followers - 1;
      add(p, `Followed by ${p.followers[0]?.follower.name ?? 'BGYM member'}${others ? ` and ${others} ${others === 1 ? 'other' : 'others'}` : ''}`);
    }
    for (const p of gymMates) add(p, `Posts from ${p.posts[0]?.gym.name}`);
    for (const p of active) add(p, 'Active on BGYM');
    return (await this.people.toPeople(me, chosen)).map((p) => ({ ...p, reason: reasons.get(p.id)! }));
  }
}
