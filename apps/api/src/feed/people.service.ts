import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ANDROID_CHANNELS, PEOPLE_PAGE_SIZE, type ActivityPage, type FollowResult, type PeoplePage, type PersonPosts, type PersonProfile } from '@bgym/shared';
import { StorageService } from '../media/storage.service.js';
import { NotificationSettingsService } from '../notifications/notification-settings.service.js';
import { PushService } from '../notifications/push.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { type Audience, CommunityAccessService, type Viewer } from './community-access.service.js';
import { decodeCursor, encodeCursor } from './cursor.js';
import { PostsService } from './posts.service.js';

/** At most one phone alert per follower in this long, however often they follow and unfollow. */
const ALERT_AGAIN_AFTER = 30 * 24 * 60 * 60_000;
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
    private readonly settings: NotificationSettingsService,
    private readonly push: PushService,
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
    const { count } = await this.prisma.follow.createMany({ data: [{ followerId: viewer.userId, followedId: personId }], skipDuplicates: true });
    if (count) this.alert(viewer.userId, personId);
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
    const byMe = await this.followedAmong(viewer.userId, page.map((r) => r[other].id));
    const last = page.at(-1);
    return {
      people: page.map((r) => ({ ...this.toPerson(r[other]), followedByMe: byMe.has(r[other].id), mine: r[other].id === viewer.userId })),
      nextCursor: rows.length > PEOPLE_PAGE_SIZE && last ? encodeCursor({ createdAt: last.createdAt, id: last[other].id }) : null,
    };
  }

  /** What happened to you lately, newest first. Someone who unfollowed (or was blocked) is no longer listed. */
  async activity(userId: string, cursor?: string): Promise<ActivityPage> {
    const after = decodeCursor(cursor);
    const [me, rows] = await Promise.all([
      this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { activitySeenAt: true } }),
      this.prisma.follow.findMany({
        where: {
          followedId: userId,
          follower: { status: 'active' },
          ...(after && { OR: [{ createdAt: { lt: after.createdAt } }, { createdAt: after.createdAt, followerId: { lt: after.id } }] }),
        },
        orderBy: [{ createdAt: 'desc' }, { followerId: 'desc' }],
        take: PEOPLE_PAGE_SIZE + 1,
        select: { createdAt: true, follower: { select: personSelect } },
      }),
    ]);
    const page = rows.slice(0, PEOPLE_PAGE_SIZE);
    const byMe = await this.followedAmong(userId, page.map((r) => r.follower.id));
    const last = page.at(-1);
    return {
      items: page.map((r) => ({
        type: 'follow',
        person: { ...this.toPerson(r.follower), followedByMe: byMe.has(r.follower.id), mine: false },
        at: r.createdAt.toISOString(),
        isNew: !me.activitySeenAt || r.createdAt > me.activitySeenAt,
      })),
      nextCursor: rows.length > PEOPLE_PAGE_SIZE && last ? encodeCursor({ createdAt: last.createdAt, id: last.follower.id }) : null,
    };
  }

  async unread(userId: string): Promise<number> {
    const { activitySeenAt } = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { activitySeenAt: true } });
    return this.prisma.follow.count({ where: { followedId: userId, follower: { status: 'active' }, ...(activitySeenAt && { createdAt: { gt: activitySeenAt } }) } });
  }

  async markSeen(userId: string): Promise<void> {
    await this.prisma.user.update({ where: { id: userId }, data: { activitySeenAt: new Date() } });
  }

  /** "… started following you" on their phone, if they want it. Never delays or fails the follow. */
  private alert(followerId: string, followedId: string): void {
    void (async () => {
      if (!(await this.settings.allowing([followedId], 'followers', 'push')).has(followedId)) return;
      // Claim the alert first, so quick repeats (or two servers) send it once.
      const { count: first } = await this.prisma.followAlert.createMany({ data: [{ followerId, followedId }], skipDuplicates: true });
      const { count: again } = first ? { count: 0 } : await this.prisma.followAlert.updateMany({ where: { followerId, followedId, sentAt: { lt: new Date(Date.now() - ALERT_AGAIN_AFTER) } }, data: { sentAt: new Date() } });
      if (!first && !again) return;
      const follower = await this.prisma.user.findUniqueOrThrow({ where: { id: followerId }, select: personSelect });
      await this.push.send([followedId], { title: 'New follower', body: `${this.toPerson(follower).name} started following you.`, channelId: ANDROID_CHANNELS.community, data: { url: '/activity' } });
    })().catch(() => undefined);
  }

  /** Which of these people someone follows. */
  private async followedAmong(userId: string, ids: string[]): Promise<Set<string>> {
    const rows = await this.prisma.follow.findMany({ where: { followerId: userId, followedId: { in: ids } }, select: { followedId: true } });
    return new Set(rows.map((r) => r.followedId));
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
