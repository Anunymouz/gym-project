import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import type { FeedPage } from '@bgym/shared';
import { AppModule } from '../src/app.module.js';
import { TokenService } from '../src/auth/token.service.js';
import { PushService } from '../src/notifications/push.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { setupApp } from '../src/setup-app.js';

const run = `follow${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const DAY = 86_400_000;

describe('Following people and their profiles (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let gymId = '';
  const users: string[] = [];
  const http = () => request(app.getHttpServer());

  async function user(label: string) {
    const u = await prisma.user.create({ data: { email: `${label}.${run}@example.com`, name: `${label} Tester`, roles: ['member'], communityAcceptedAt: new Date() } });
    users.push(u.id);
    return { ...u, auth: { Authorization: `Bearer ${(await app.get(TokenService).startSession(u.id, ['member'], {})).accessToken}` } };
  }
  async function member(label: string) {
    const u = await user(label);
    const plan = await prisma.membershipPlan.findFirstOrThrow({ where: { gymId } });
    await prisma.membership.create({ data: { userId: u.id, gymId, planId: plan.id, startsAt: new Date(Date.now() - DAY), endsAt: new Date(Date.now() + 20 * DAY), status: 'active' } });
    return u;
  }
  type Person = Awaited<ReturnType<typeof user>>;
  const follow = (by: Person, who: string) => http().put(`/v1/me/following/${who}`).set(by.auth);
  const profile = async (by: Person, who: Person) => (await http().get(`/v1/people/${who.id}`).set(by.auth).expect(200)).body;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication({ logger: false });
    setupApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    gymId = (await prisma.gym.findUniqueOrThrow({ where: { slug: 'legon-strength-club' } })).id;
  });

  afterAll(async () => {
    await new Promise((r) => setTimeout(r, 200)); // let fire-and-forget pushes finish
    await prisma.post.deleteMany({ where: { authorUserId: { in: users } } });
    await prisma.membership.deleteMany({ where: { userId: { in: users } } });
    await prisma.session.deleteMany({ where: { userId: { in: users } } });
    await prisma.user.deleteMany({ where: { id: { in: users } } });
    await app.close();
  });

  it('follows and unfollows once each; needs a gym to follow, not to unfollow', async () => {
    const [ama, kofi, gymless] = [await member('ama'), await member('kofi'), await user('gymless')];
    expect((await follow(gymless, ama.id).expect(403)).body.code).toBe('gym_required');
    await follow(ama, ama.id).expect(400);
    await follow(ama, crypto.randomUUID()).expect(404);
    await http().put(`/v1/me/following/${ama.id}`).expect(401);

    expect((await follow(kofi, ama.id).expect(200)).body).toEqual({ following: true, followers: 1 });
    expect((await follow(kofi, ama.id).expect(200)).body).toEqual({ following: true, followers: 1 });
    expect(await profile(kofi, ama)).toMatchObject({ followers: 1, following: 0, followedByMe: true, followsMe: false, mine: false });
    expect(await profile(ama, kofi)).toMatchObject({ followers: 0, following: 1, followedByMe: false, followsMe: true });

    await prisma.membership.updateMany({ where: { userId: kofi.id }, data: { status: 'expired', endsAt: new Date(Date.now() - 1000) } });
    expect((await http().delete(`/v1/me/following/${ama.id}`).set(kofi.auth).expect(200)).body).toEqual({ following: false, followers: 0 });
    await http().delete(`/v1/me/following/${ama.id}`).set(kofi.auth).expect(200);
  });

  it('shows a profile with the person’s posts and the gyms they post from, and nothing private', async () => {
    const [ama, reader] = [await member('poster'), await user('reader')];
    // Where someone trains isn't shown until they post from it themselves.
    expect((await profile(reader, ama)).gyms).toEqual([]);
    const at = Date.now() - 60_000;
    await prisma.post.createMany({ data: Array.from({ length: 23 }, (_, i) => ({ gymId, authorUserId: ama.id, authorKind: 'member' as const, body: `Set ${i + 1}`, createdAt: new Date(at + i) })) });
    // Posts they made as gym staff belong to the gym, not to them.
    await prisma.post.create({ data: { gymId, authorUserId: ama.id, authorKind: 'gym', body: 'From the gym' } });
    const seen = await profile(reader, ama);
    expect(seen).toEqual({ id: ama.id, name: 'poster Tester', avatarUrl: null, gyms: [{ name: 'Legon Strength Club', slug: 'legon-strength-club' }], posts: 23, followers: 0, following: 0, followedByMe: false, followsMe: false, mine: false });
    expect((await profile(ama, ama)).mine).toBe(true);

    const page = (await http().get(`/v1/people/${ama.id}/posts`).set(reader.auth).expect(200)).body;
    const rest = (await http().get(`/v1/people/${ama.id}/posts`).query({ cursor: page.nextCursor }).set(reader.auth).expect(200)).body;
    expect([...page.posts, ...rest.posts].map((p: { body: string }) => p.body)).toEqual(Array.from({ length: 23 }, (_, i) => `Set ${23 - i}`));
    expect(rest.nextCursor).toBeNull();
    await http().get(`/v1/people/${ama.id}`).expect(401);

    await prisma.user.update({ where: { id: ama.id }, data: { status: 'suspended' } });
    await http().get(`/v1/people/${ama.id}`).set(reader.auth).expect(404);
  });

  it('tells people about new followers: once per person on the phone, and in the app until seen', async () => {
    const [ama, kofi, esi] = [await member('alerted'), await member('newfan'), await member('newfan2')];
    const push = app.get(PushService);
    const alerts = async () => {
      await new Promise((r) => setTimeout(r, 150)); // sent after the response
      return push.outbox.filter((m) => m.userId === ama.id).map((m) => m.message);
    };
    const unread = async () => (await http().get('/v1/me/activity/unread').set(ama.auth).expect(200)).body.count;
    const activity = async () => (await http().get('/v1/me/activity').set(ama.auth).expect(200)).body;
    await http().put('/v1/me/devices').set(ama.auth).send({ token: `ExponentPushToken[${run}xxxxxxxxxx]`, platform: 'ios' }).expect(204);
    expect(await unread()).toBe(0);
    expect(await activity()).toEqual({ items: [], nextCursor: null });

    await follow(kofi, ama.id).expect(200);
    expect(await alerts()).toEqual([expect.objectContaining({ title: 'New follower', body: 'newfan Tester started following you.', data: { url: '/activity' } })]);
    // Again, or unfollowing and following again: no second alert.
    await follow(kofi, ama.id).expect(200);
    await http().delete(`/v1/me/following/${ama.id}`).set(kofi.auth).expect(200);
    expect(await unread()).toBe(0);
    await follow(kofi, ama.id).expect(200);
    expect(await alerts()).toHaveLength(1);
    expect(await unread()).toBe(1);
    // A follow long after the last alert is news again.
    await http().delete(`/v1/me/following/${ama.id}`).set(kofi.auth).expect(200);
    await prisma.followAlert.updateMany({ where: { followerId: kofi.id }, data: { sentAt: new Date(Date.now() - 31 * DAY) } });
    await follow(kofi, ama.id).expect(200);
    expect(await alerts()).toHaveLength(2);

    // In the app: new until seen, with who you follow back.
    await follow(ama, kofi.id).expect(200);
    expect(await activity()).toEqual({ items: [{ type: 'follow', person: { id: kofi.id, name: 'newfan Tester', avatarUrl: null, followedByMe: true, mine: false }, at: expect.any(String), isNew: true }], nextCursor: null });
    await http().post('/v1/me/activity/seen').set(ama.auth).expect(204);
    expect(await unread()).toBe(0);
    expect((await activity()).items[0].isNew).toBe(false);

    // Turned off: nothing on the phone, still in the app.
    await http().patch('/v1/me/notifications').set(ama.auth).send({ topic: 'followers', channel: 'push', enabled: false }).expect(200);
    await follow(esi, ama.id).expect(200);
    expect(await alerts()).toHaveLength(2);
    expect(await unread()).toBe(1);
    expect((await activity()).items.map((i: { person: { id: string }; isNew: boolean }) => [i.person.id, i.isNew])).toEqual([[esi.id, true], [kofi.id, false]]);
    await http().get('/v1/me/activity').expect(401);
  });

  it('has a Following feed: people you follow, your gyms and your own posts, page by page', async () => {
    const [ama, kofi, esi, gymless] = [await member('ffama'), await member('ffkofi'), await member('ffesi'), await user('ffgymless')];
    const other = await prisma.gym.findUniqueOrThrow({ where: { slug: 'iron-haven-east-legon' } });
    const at = Date.now() + 60_000; // newest, so other tests' posts don't matter
    const post = (who: Person, body: string, i: number, kind: 'member' | 'gym' = 'member', gym = gymId) => ({ gymId: gym, authorUserId: who.id, authorKind: kind, body: `${run} ${body}`, createdAt: new Date(at + i) });
    await prisma.post.createMany({
      data: [
        ...Array.from({ length: 22 }, (_, i) => post(kofi, `kofi ${i}`, i)),
        post(esi, 'esi', 30), // not followed
        post(ama, 'mine', 31),
        post(esi, 'my gym', 32, 'gym'),
        post(esi, 'another gym', 33, 'gym', other.id),
        post(kofi, 'their other gym', 34, 'gym', other.id), // following someone doesn't bring in posts they write as a gym
      ],
    });
    await follow(ama, kofi.id).expect(200);
    const all = async (who: Person) => {
      const bodies: string[] = [];
      let cursor: string | null = null;
      do {
        const { body }: { body: FeedPage } = await http().get('/v1/feed').query({ show: 'following', ...(cursor ? { cursor } : {}) }).set(who.auth).expect(200);
        bodies.push(...body.posts.map((p) => p.body ?? ''));
        cursor = body.nextCursor;
      } while (cursor);
      return bodies.filter((b) => b.startsWith(run)).map((b) => b.slice(run.length + 1));
    };
    expect(await all(ama)).toEqual(['my gym', 'mine', ...Array.from({ length: 22 }, (_, i) => `kofi ${21 - i}`)]);
    expect(await all(gymless)).toEqual([]);
    await http().put(`/v1/me/blocks/${kofi.id}`).set(ama.auth).expect(204);
    expect(await all(ama)).toEqual(['my gym', 'mine']);
    // Everyone's posts stay the default.
    const open = (await http().get('/v1/feed').set(ama.auth).expect(200)).body.posts.map((p: { body: string }) => p.body);
    expect(open).toContain(`${run} esi`);
    await http().get('/v1/feed').query({ show: 'nonsense' }).set(ama.auth).expect(400);
    await prisma.post.deleteMany({ where: { body: { startsWith: run } } });
  });

  it('marks posts by people you follow, and lists followers and following', async () => {
    const [ama, kofi, esi] = [await member('star'), await member('fan'), await member('fan2')];
    const post = (await http().post('/v1/posts').set(ama.auth).field('gymId', gymId).field('body', 'Hello').expect(201)).body;
    const followed = async () => (await http().get(`/v1/posts/${post.id}`).set(kofi.auth).expect(200)).body.followingAuthor;
    expect(await followed()).toBe(false);
    await follow(kofi, ama.id).expect(200);
    await follow(esi, ama.id).expect(200);
    await follow(kofi, esi.id).expect(200);
    expect(await followed()).toBe(true);
    const inFeed = ((await http().get('/v1/feed').set(kofi.auth).expect(200)).body.posts as { id: string; followingAuthor: boolean }[]).find((p) => p.id === post.id);
    expect(inFeed?.followingAuthor).toBe(true);

    const list = async (who: Person, which: 'followers' | 'following', by: Person) => (await http().get(`/v1/people/${who.id}/${which}`).set(by.auth).expect(200)).body;
    expect(await list(ama, 'followers', kofi)).toEqual({
      people: [
        { id: esi.id, name: 'fan2 Tester', avatarUrl: null, followedByMe: true, mine: false },
        { id: kofi.id, name: 'fan Tester', avatarUrl: null, followedByMe: false, mine: true },
      ],
      nextCursor: null,
    });
    expect((await list(kofi, 'following', ama)).people.map((p: { id: string }) => p.id)).toEqual([esi.id, ama.id]);
    // Someone you blocked is left out of other people's lists too.
    await http().put(`/v1/me/blocks/${esi.id}`).set(ama.auth).expect(204);
    expect((await list(kofi, 'following', ama)).people.map((p: { id: string }) => p.id)).toEqual([ama.id]);
    await http().get(`/v1/people/${ama.id}/followers`).query({ cursor: 'nope' }).set(kofi.auth).expect(400);
  });
});
