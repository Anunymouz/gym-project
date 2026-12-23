import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { ANDROID_CHANNELS, PEOPLE_PAGE_SIZE, type ActivityPage, type FollowResult, type PeoplePage, type PersonPosts, type PersonListItem, type PersonProfile, type Privacy } from '@bgym/shared';
import { StorageService } from '../media/storage.service.js';
import { NotificationSettingsService } from '../notifications/notification-settings.service.js';
import { PushService } from '../notifications/push.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { type Audience, CommunityAccessService, type Viewer } from './community-access.service.js';
import { decodeCursor, encodeCursor } from './cursor.js';
import { PostsService } from './posts.service.js';

/** At most one phone alert per follower in this long, however often they follow and unfollow. */
const ALERT_AGAIN_AFTER = 30 * 24 * 60 * 60_000;
const REQUESTS_SHOWN = 50;
const personSelect = { id: true, name: true, avatarThumbKey: true } as const;

/**
 * People's profiles and following. Anyone signed in can open a profile; following needs a gym.
 * Followers see the person's stories (posts are open to everyone). A private account approves its
 * followers, and only they see what's in it. Following ends when either blocks the other.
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
    const { person, canSee, followedByMe } = await this.visible(viewer, personId);
    const theirPosts = { authorUserId: personId, authorKind: 'member', status: 'published' } as const;
    const [gyms, posts, followers, following, followsMe, requested] = await Promise.all([
      // Only gyms they've posted from: where someone trains isn't shown until they share it.
      !canSee ? [] : this.prisma.gym.findMany({
        where: { status: 'active', posts: { some: theirPosts }, memberships: { some: { userId: personId, status: 'active', endsAt: { gt: new Date() } } } },
        select: { name: true, slug: true },
        orderBy: { name: 'asc' },
      }),
      this.prisma.post.count({ where: { ...theirPosts, gym: { status: 'active' } } }),
      this.followerCount(personId),
      this.prisma.follow.count({ where: { followerId: personId, followed: { status: 'active' } } }),
      this.prisma.follow.count({ where: { followerId: personId, followedId: viewer.userId } }),
      this.prisma.followRequest.count({ where: { followerId: viewer.userId, followedId: personId } }),
    ]);
    return { ...this.toPerson(person), gyms, posts, followers, following, followedByMe, followsMe: followsMe > 0, requestedByMe: requested > 0, mine: personId === viewer.userId, isPrivate: person.isPrivate, canSee };
  }

  async postsOf(viewer: Viewer, personId: string, cursor?: string): Promise<PersonPosts> {
    await this.open(viewer, personId);
    return this.posts.byPerson(viewer.userId, personId, cursor);
  }

  async follow(viewer: Viewer, personId: string): Promise<FollowResult> {
    if (personId === viewer.userId) throw new BadRequestException('You can’t follow yourself.');
    const { audience, person, followedByMe } = await this.visible(viewer, personId);
    this.access.requireCanInteract(audience);
    const pair = { followerId: viewer.userId, followedId: personId };
    if (person.isPrivate && !followedByMe) {
      const { count } = await this.prisma.followRequest.createMany({ data: [pair], skipDuplicates: true });
      if (count) this.alert(viewer.userId, personId, 'asked to follow you');
      return { following: false, requested: true, followers: await this.followerCount(personId) };
    }
    const { count } = await this.prisma.follow.createMany({ data: [pair], skipDuplicates: true });
    if (count) this.alert(viewer.userId, personId, 'started following you');
    return { following: true, requested: false, followers: await this.followerCount(personId) };
  }

  /** Unfollows, or takes back a request. Always allowed, even without a gym. */
  async unfollow(userId: string, personId: string): Promise<FollowResult> {
    const where = { followerId: userId, followedId: personId };
    await this.prisma.$transaction([this.prisma.followRequest.deleteMany({ where }), this.prisma.follow.deleteMany({ where })]);
    return { following: false, requested: false, followers: await this.followerCount(personId) };
  }

  /** Stops someone following you. They aren't told. */
  async removeFollower(userId: string, followerId: string): Promise<void> {
    await this.prisma.follow.deleteMany({ where: { followerId, followedId: userId } });
  }

  /** Confirms or declines someone's request to follow you. */
  async answer(userId: string, followerId: string, accept: boolean): Promise<void> {
    const where = { followerId_followedId: { followerId, followedId: userId } };
    await this.prisma.$transaction(async (tx) => {
      const request = await tx.followRequest.findUnique({ where, select: { createdAt: true } });
      // Counted, so a request taken back (or answered twice) at the same moment isn't confirmed.
      const { count } = await tx.followRequest.deleteMany({ where: { followerId, followedId: userId } });
      if (!request || !count) throw new NotFoundException('This request is no longer there.');
      // Dated when they asked: someone you confirmed yourself isn't news in Activity.
      if (accept) await tx.follow.createMany({ data: [{ followerId, followedId: userId, createdAt: request.createdAt }], skipDuplicates: true });
    });
    if (accept) this.tellAccepted(userId, followerId);
  }

  /** Private accounts approve their followers; existing followers stay. Going public accepts everyone waiting. */
  async setPrivacy(userId: string, { isPrivate }: Privacy): Promise<Privacy> {
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: userId }, data: { isPrivate } });
      if (isPrivate) return;
      const waiting = await tx.followRequest.findMany({ where: { followedId: userId }, select: { followerId: true, followedId: true, createdAt: true } });
      const { count } = await tx.followRequest.deleteMany({ where: { followedId: userId, followerId: { in: waiting.map((w) => w.followerId) } } });
      if (count) await tx.follow.createMany({ data: waiting, skipDuplicates: true });
    });
    return { isPrivate };
  }

  /** Newest first. People the viewer blocked (or who blocked them) are left out. */
  async list(viewer: Viewer, personId: string, which: 'followers' | 'following', cursor?: string): Promise<PeoplePage> {
    const { audience } = await this.open(viewer, personId);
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
    const people = await this.toPeople(viewer.userId, page.map((r) => r[other]));
    const last = page.at(-1);
    return {
      people,
      nextCursor: rows.length > PEOPLE_PAGE_SIZE && last ? encodeCursor({ createdAt: last.createdAt, id: last[other].id }) : null,
    };
  }

  /** What happened to you lately, newest first. Someone who unfollowed (or was blocked) is no longer listed. */
  async activity(userId: string, cursor?: string): Promise<ActivityPage> {
    const after = decodeCursor(cursor);
    const [me, requests, rows] = await Promise.all([
      this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { activitySeenAt: true } }),
      after ? [] : this.prisma.followRequest.findMany({ where: { followedId: userId, follower: { status: 'active' } }, orderBy: { createdAt: 'desc' }, take: REQUESTS_SHOWN, select: { follower: { select: personSelect } } }),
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
    const [asking, people] = await Promise.all([this.toPeople(userId, requests.map((r) => r.follower)), this.toPeople(userId, page.map((r) => r.follower))]);
    const last = page.at(-1);
    return {
      requests: asking,
      items: page.map((r, i) => ({
        type: 'follow',
        person: people[i]!,
        at: r.createdAt.toISOString(),
        isNew: !me.activitySeenAt || r.createdAt > me.activitySeenAt,
      })),
      nextCursor: rows.length > PEOPLE_PAGE_SIZE && last ? encodeCursor({ createdAt: last.createdAt, id: last.follower.id }) : null,
    };
  }

  async unread(userId: string): Promise<number> {
    const { activitySeenAt } = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { activitySeenAt: true } });
    const where = { followedId: userId, follower: { status: 'active' }, ...(activitySeenAt && { createdAt: { gt: activitySeenAt } }) } as const;
    const [follows, requests] = await Promise.all([this.prisma.follow.count({ where }), this.prisma.followRequest.count({ where })]);
    return follows + requests;
  }

  async markSeen(userId: string): Promise<void> {
    await this.prisma.user.update({ where: { id: userId }, data: { activitySeenAt: new Date() } });
  }

  /** "… started following you" (or asked to) on their phone, if they want it. Never delays or fails the follow. */
  private alert(followerId: string, followedId: string, did: 'started following you' | 'asked to follow you'): void {
    void (async () => {
      if (!(await this.settings.allowing([followedId], 'followers', 'push')).has(followedId)) return;
      // Claim the alert first, so quick repeats (or two servers) send it once.
      const { count: first } = await this.prisma.followAlert.createMany({ data: [{ followerId, followedId }], skipDuplicates: true });
      const { count: again } = first ? { count: 0 } : await this.prisma.followAlert.updateMany({ where: { followerId, followedId, sentAt: { lt: new Date(Date.now() - ALERT_AGAIN_AFTER) } }, data: { sentAt: new Date() } });
      if (!first && !again) return;
      const follower = await this.prisma.user.findUniqueOrThrow({ where: { id: followerId }, select: personSelect });
      await this.push.send([followedId], { title: did === 'asked to follow you' ? 'Follow request' : 'New follower', body: `${this.toPerson(follower).name} ${did}.`, channelId: ANDROID_CHANNELS.community, data: { url: '/activity' } });
    })().catch(() => undefined);
  }

  private tellAccepted(byId: string, followerId: string): void {
    void (async () => {
      if (!(await this.settings.allowing([followerId], 'followers', 'push')).has(followerId)) return;
      const by = await this.prisma.user.findUniqueOrThrow({ where: { id: byId }, select: personSelect });
      await this.push.send([followerId], { title: 'Request accepted', body: `${this.toPerson(by).name} accepted your follow request.`, channelId: ANDROID_CHANNELS.community, data: { url: `/person/${byId}` } });
    })().catch(() => undefined);
  }

  /** People as shown in a list, with whether the viewer follows them or has asked to. */
  private async toPeople(viewerId: string, people: Array<{ id: string; name: string | null; avatarThumbKey: string | null }>): Promise<PersonListItem[]> {
    const mine = { where: { followerId: viewerId, followedId: { in: people.map((p) => p.id) } }, select: { followedId: true } };
    const [follows, requests] = await Promise.all([this.prisma.follow.findMany(mine), this.prisma.followRequest.findMany(mine)]);
    const followed = new Set(follows.map((r) => r.followedId));
    const requested = new Set(requests.map((r) => r.followedId));
    return people.map((p) => ({ ...this.toPerson(p), followedByMe: followed.has(p.id), requestedByMe: requested.has(p.id), mine: p.id === viewerId }));
  }

  /** What's in an account (posts, followers, following): theirs, public, or followed by the viewer. */
  private async open(viewer: Viewer, personId: string) {
    const found = await this.visible(viewer, personId);
    if (!found.canSee) throw new ForbiddenException({ message: 'This account is private.', code: 'private_account' });
    return found;
  }

  /** An active person the viewer isn't blocked from (404 otherwise: no probing). */
  private async visible(viewer: Viewer, personId: string) {
    const [person, audience, follows]: [{ id: string; name: string | null; avatarThumbKey: string | null; isPrivate: boolean } | null, Audience, number] = await Promise.all([
      this.prisma.user.findFirst({ where: { id: personId, status: 'active' }, select: { ...personSelect, isPrivate: true } }),
      this.access.audience(viewer),
      this.prisma.follow.count({ where: { followerId: viewer.userId, followedId: personId } }),
    ]);
    if (!person || audience.hidden.has(personId)) throw new NotFoundException('Person not found');
    const followedByMe = follows > 0;
    return { person, audience, followedByMe, canSee: !person.isPrivate || followedByMe || personId === viewer.userId };
  }

  private followerCount(personId: string): Promise<number> {
    return this.prisma.follow.count({ where: { followedId: personId, follower: { status: 'active' } } });
  }

  private toPerson(p: { id: string; name: string | null; avatarThumbKey: string | null }) {
    return { id: p.id, name: p.name ?? 'BGYM member', avatarUrl: this.storage.avatarUrl(p.avatarThumbKey) };
  }
}
