import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PEOPLE_PAGE_SIZE, type FollowResult, type PeoplePage, type PersonPosts, type PersonProfile } from '@bgym/shared';
import { StorageService } from '../media/storage.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { type Audience, CommunityAccessService, type Viewer } from './community-access.service.js';
import { decodeCursor, encodeCursor } from './cursor.js';
import { PostsService } from './posts.service.js';

const personSelect = { id: true, name: true, avatarThumbKey: true } as const;

/**
 * People's profiles and following. Anyone signed in can open a profile; following needs a gym.
 * Followers see the person's stories (posts are open to everyone). Following ends when either blocks the other.
 */
@Injectable()
export class PeopleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly posts: PostsService,
    private readonly access: CommunityAccessService,
  ) {}

  async profile(viewer: Viewer, personId: string): Promise<PersonProfile> {
    const { person } = await this.visible(viewer, personId);
    const theirPosts = { authorUserId: personId, authorKind: 'member', status: 'published' } as const;
    const [gyms, posts, followers, following, followedByMe, followsMe] = await Promise.all([
      // Only gyms they've posted from: where someone trains isn't shown until they share it.
      this.prisma.gym.findMany({
        where: { status: 'active', posts: { some: theirPosts }, memberships: { some: { userId: personId, status: 'active', endsAt: { gt: new Date() } } } },
        select: { name: true, slug: true },
        orderBy: { name: 'asc' },
      }),
      this.prisma.post.count({ where: { ...theirPosts, gym: { status: 'active' } } }),
      this.followerCount(personId),
      this.prisma.follow.count({ where: { followerId: personId, followed: { status: 'active' } } }),
      this.prisma.follow.count({ where: { followerId: viewer.userId, followedId: personId } }),
      this.prisma.follow.count({ where: { followerId: personId, followedId: viewer.userId } }),
    ]);
    return { ...this.toPerson(person), gyms, posts, followers, following, followedByMe: followedByMe > 0, followsMe: followsMe > 0, mine: personId === viewer.userId };
  }

  async postsOf(viewer: Viewer, personId: string, cursor?: string): Promise<PersonPosts> {
    await this.visible(viewer, personId);
    return this.posts.byPerson(viewer.userId, personId, cursor);
  }

  async follow(viewer: Viewer, personId: string): Promise<FollowResult> {
    if (personId === viewer.userId) throw new BadRequestException('You can’t follow yourself.');
    const { audience } = await this.visible(viewer, personId);
    this.access.requireCanInteract(audience);
    await this.prisma.follow.createMany({ data: [{ followerId: viewer.userId, followedId: personId }], skipDuplicates: true });
    return { following: true, followers: await this.followerCount(personId) };
  }

  /** Always allowed, even without a gym. */
  async unfollow(userId: string, personId: string): Promise<FollowResult> {
    await this.prisma.follow.deleteMany({ where: { followerId: userId, followedId: personId } });
    return { following: false, followers: await this.followerCount(personId) };
  }

  /** Newest first. People the viewer blocked (or who blocked them) are left out. */
  async list(viewer: Viewer, personId: string, which: 'followers' | 'following', cursor?: string): Promise<PeoplePage> {
    const { audience } = await this.visible(viewer, personId);
    const after = decodeCursor(cursor);
    // The person on the other side of each follow.
    const [mine, theirs, other] = which === 'followers' ? (['followedId', 'followerId', 'follower'] as const) : (['followerId', 'followedId', 'followed'] as const);
    const rows = await this.prisma.follow.findMany({
      where: {
        [mine]: personId,
        [theirs]: { notIn: [...audience.hidden] },
        [other]: { status: 'active' },
        ...(after && { OR: [{ createdAt: { lt: after.createdAt } }, { createdAt: after.createdAt, [theirs]: { lt: after.id } }] }),
      },
      orderBy: [{ createdAt: 'desc' }, { [theirs]: 'desc' }],
      take: PEOPLE_PAGE_SIZE + 1,
      select: { createdAt: true, follower: { select: personSelect }, followed: { select: personSelect } },
    });
    const page = rows.slice(0, PEOPLE_PAGE_SIZE);
    const followed = await this.prisma.follow.findMany({ where: { followerId: viewer.userId, followedId: { in: page.map((r) => r[other].id) } }, select: { followedId: true } });
    const byMe = new Set(followed.map((f) => f.followedId));
    const last = page.at(-1);
    return {
      people: page.map((r) => ({ ...this.toPerson(r[other]), followedByMe: byMe.has(r[other].id), mine: r[other].id === viewer.userId })),
      nextCursor: rows.length > PEOPLE_PAGE_SIZE && last ? encodeCursor({ createdAt: last.createdAt, id: last[other].id }) : null,
    };
  }

  /** An active person the viewer isn't blocked from (404 otherwise: no probing). */
  private async visible(viewer: Viewer, personId: string) {
    const [person, audience]: [{ id: string; name: string | null; avatarThumbKey: string | null } | null, Audience] = await Promise.all([
      this.prisma.user.findFirst({ where: { id: personId, status: 'active' }, select: personSelect }),
      this.access.audience(viewer),
    ]);
    if (!person || audience.hidden.has(personId)) throw new NotFoundException('Person not found');
    return { person, audience };
  }

  private followerCount(personId: string): Promise<number> {
    return this.prisma.follow.count({ where: { followedId: personId, follower: { status: 'active' } } });
  }

  private toPerson(p: { id: string; name: string | null; avatarThumbKey: string | null }) {
    return { id: p.id, name: p.name ?? 'BGYM member', avatarUrl: this.storage.avatarUrl(p.avatarThumbKey) };
  }
}
