import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import type { ActivityItem, ActivityPage, CommentThread, FeedPage, PersonListItem, PostComment, SuggestedPerson } from '@bgym/shared';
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

  it('follows and unfollows once each, with or without a gym', async () => {
    const [ama, kofi, gymless] = [await member('ama'), await member('kofi'), await user('gymless')];
    expect((await follow(gymless, ama.id).expect(200)).body.following).toBe(true);
    await http().delete(`/v1/me/following/${ama.id}`).set(gymless.auth).expect(200);
    await follow(ama, ama.id).expect(400);
    await follow(ama, crypto.randomUUID()).expect(404);
    await http().put(`/v1/me/following/${ama.id}`).expect(401);

    expect((await follow(kofi, ama.id).expect(200)).body).toEqual({ following: true, requested: false, followers: 1 });
    expect((await follow(kofi, ama.id).expect(200)).body).toEqual({ following: true, requested: false, followers: 1 });
    expect(await profile(kofi, ama)).toMatchObject({ followers: 1, following: 0, followedByMe: true, followsMe: false, mine: false });
    expect(await profile(ama, kofi)).toMatchObject({ followers: 0, following: 1, followedByMe: false, followsMe: true });

    await prisma.membership.updateMany({ where: { userId: kofi.id }, data: { status: 'expired', endsAt: new Date(Date.now() - 1000) } });
    expect((await http().delete(`/v1/me/following/${ama.id}`).set(kofi.auth).expect(200)).body).toEqual({ following: false, requested: false, followers: 0 });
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
    expect(seen).toEqual({ id: ama.id, name: 'poster Tester', avatarUrl: null, gyms: [{ name: 'Legon Strength Club', slug: 'legon-strength-club' }], posts: 23, followers: 0, following: 0, followedByMe: false, followsMe: false, mine: false, isPrivate: false, requestedByMe: false, canSee: true });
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
    expect(await activity()).toEqual({ requests: [], items: [], nextCursor: null });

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
    expect(await activity()).toEqual({ requests: [], items: [{ type: 'follow', id: `follow:${kofi.id}`, person: { id: kofi.id, name: 'newfan Tester', avatarUrl: null, followedByMe: true, requestedByMe: false, mine: false }, at: expect.any(String), isNew: true }], nextCursor: null });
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

  it('tells people about likes (grouped, at most hourly on the phone) and comments on their posts', async () => {
    const [ama, kofi, esi, yaw] = [await member('lkama'), await member('lkkofi'), await member('lkesi'), await member('lkyaw')];
    const push = app.get(PushService);
    const alerts = async () => {
      await new Promise((r) => setTimeout(r, 150));
      return push.outbox.filter((m) => m.userId === ama.id).map((m) => [m.message.body, m.message.data?.url]);
    };
    const activity = async (cursor?: string) => (await http().get('/v1/me/activity').query(cursor ? { cursor } : {}).set(ama.auth).expect(200)).body;
    const unread = async () => (await http().get('/v1/me/activity/unread').set(ama.auth).expect(200)).body.count;
    const like = (who: Person, id: string, on = true) => http()[on ? 'put' : 'delete'](`/v1/posts/${id}/like`).set(who.auth).expect(200);
    const comment = async (who: Person, id: string, body: string) => (await http().post(`/v1/posts/${id}/comments`).set(who.auth).send({ body }).expect(201)).body;
    await http().put('/v1/me/devices').set(ama.auth).send({ token: `ExponentPushToken[${run}likesxxxxx]`, platform: 'ios' }).expect(204);
    const post = (await http().post('/v1/posts').set(ama.auth).field('gymId', gymId).field('body', 'Squats').expect(201)).body;
    const url = `/post/${post.id}`;

    // Your own likes and comments aren't news.
    await like(ama, post.id);
    await comment(ama, post.id, 'Mine');
    expect(await alerts()).toEqual([]);
    expect(await unread()).toBe(0);

    await like(kofi, post.id);
    expect(await alerts()).toEqual([['lkkofi Tester liked your post.', url]]);
    await like(esi, post.id);
    await like(esi, post.id, false);
    await like(esi, post.id);
    expect(await alerts()).toHaveLength(1);
    await prisma.post.update({ where: { id: post.id }, data: { likesAlertedAt: new Date(Date.now() - 61 * 60_000) } });
    await like(yaw, post.id);
    expect((await alerts()).at(-1)).toEqual(['lkyaw Tester and 2 others liked your post.', url]);
    expect(await unread()).toBe(1); // one line for the post, however many likes
    expect((await activity()).items).toEqual([
      { type: 'like', id: `like:${post.id}`, person: { id: yaw.id, name: 'lkyaw Tester', avatarUrl: null, followedByMe: false, requestedByMe: false, mine: false }, others: 2, post: { id: post.id, text: 'Squats', thumbUrl: null }, at: expect.any(String), isNew: true },
    ]);

    const long = 'Great depth! '.repeat(20).trim();
    const c = await comment(esi, post.id, long);
    const [body] = (await alerts()).at(-1)!;
    expect(body).toMatch(/^lkesi Tester commented: “Great depth!.*…”$/);
    expect(body!.length).toBeLessThan(180);
    await comment(kofi, post.id, 'Nice');
    expect((await alerts()).at(-1)).toEqual(['lkkofi Tester commented: “Nice”', url]);
    await follow(yaw, ama.id).expect(200);
    const kinds = (await activity()).items.map((i: { type: string; person: { id: string }; text?: string }) => [i.type, i.person.id, i.text]);
    expect(kinds).toEqual([['follow', yaw.id, undefined], ['comment', kofi.id, 'Nice'], ['comment', esi.id, long], ['like', yaw.id, undefined]]);
    expect(await unread()).toBe(4);
    await http().post('/v1/me/activity/seen').set(ama.auth).expect(204);
    expect(await unread()).toBe(0);
    await like(esi, post.id, false);
    await like(esi, post.id);
    expect(await unread()).toBe(1);

    // Gone from Activity: deleted comments, taken-back likes, and people blocked since.
    await http().delete(`/v1/comments/${c.id}`).set(esi.auth).expect(200);
    await like(yaw, post.id, false);
    await http().put(`/v1/me/blocks/${kofi.id}`).set(ama.auth).expect(204);
    expect((await activity()).items.map((i: { type: string; person: { id: string }; others?: number }) => [i.type, i.person.id, i.others])).toEqual([['like', esi.id, 0], ['follow', yaw.id, undefined]]);

    // Turned off: nothing on the phone, still in the app.
    const before = (await alerts()).length;
    for (const topic of ['likes', 'comments']) await http().patch('/v1/me/notifications').set(ama.auth).send({ topic, channel: 'push', enabled: false }).expect(200);
    await prisma.post.update({ where: { id: post.id }, data: { likesAlertedAt: null } });
    await like(yaw, post.id);
    await comment(yaw, post.id, 'Quiet');
    expect(await alerts()).toHaveLength(before);
    expect((await activity()).items[0]).toMatchObject({ type: 'comment', text: 'Quiet' });

    // Page by page, across kinds, without gaps or repeats.
    const at = Date.now() - 60_000;
    await prisma.postComment.createMany({ data: Array.from({ length: 70 }, (_, i) => ({ postId: post.id, userId: yaw.id, body: `c${i}`, createdAt: new Date(at - Math.floor(i / 3)) })) });
    const ids: string[] = [];
    let cursor: string | null = null;
    do {
      const page: ActivityPage = await activity(cursor ?? undefined);
      ids.push(...page.items.map((i) => i.id));
      cursor = page.nextCursor;
    } while (cursor);
    expect(ids).toHaveLength(73);
    expect(new Set(ids).size).toBe(73);

    // A post that's gone takes its likes and comments with it; so do posts made as a gym.
    await http().delete(`/v1/posts/${post.id}`).set(ama.auth).expect(204);
    const gymPost = await prisma.post.create({ data: { gymId, authorUserId: ama.id, authorKind: 'gym', body: 'From the gym' } });
    await like(yaw, gymPost.id);
    expect((await activity()).items.map((i: { type: string }) => i.type)).toEqual(['follow']);
  });

  describe('replies to comments', () => {
    const say = (who: Person, postId: string, body: string, replyTo?: string) => http().post(`/v1/posts/${postId}/comments`).set(who.auth).send({ body, replyTo });
    const said = async (who: Person, postId: string, body: string, replyTo?: string): Promise<PostComment> => (await say(who, postId, body, replyTo).expect(201)).body;
    const threads = async (who: Person, postId: string): Promise<CommentThread[]> => (await http().get(`/v1/posts/${postId}/comments`).set(who.auth).expect(200)).body.comments;
    const count = async (who: Person, postId: string) => (await http().get(`/v1/posts/${postId}`).set(who.auth).expect(200)).body.commentCount;
    const newPost = async (who: Person): Promise<string> => (await http().post('/v1/posts').set(who.auth).field('gymId', gymId).field('body', 'Bench day').expect(201)).body.id;

    it('groups replies under their comment, page by page, and keeps counts exact', async () => {
      const [ama, kofi, esi] = [await member('rpama'), await member('rpkofi'), await member('rpesi')];
      const post = await newPost(ama);
      const first = await said(kofi, post, 'How heavy?');
      expect(first).toMatchObject({ parentId: null, replyTo: null });
      const second = await said(esi, post, 'Nice');
      const answer = await said(ama, post, '80 kg', first.id);
      expect(answer).toMatchObject({ parentId: first.id, replyTo: null });
      // Answering a reply stays in the same thread and says who it's for.
      const back = await said(esi, post, 'Strong!', answer.id);
      expect(back).toMatchObject({ parentId: first.id, replyTo: 'rpama Tester' });
      for (let i = 0; i < 3; i++) await said(kofi, post, `more ${i}`, first.id);

      const list = await threads(esi, post);
      expect(list.map((c) => [c.id, c.replyCount, c.replies.map((r) => r.body)])).toEqual([[first.id, 5, ['80 kg', 'Strong!']], [second.id, 0, []]]);
      expect(list[1]!.repliesCursor).toBeNull();
      const more = (await http().get(`/v1/comments/${first.id}/replies`).query({ cursor: list[0]!.repliesCursor }).set(esi.auth).expect(200)).body;
      expect(more).toMatchObject({ nextCursor: null });
      expect(more.replies.map((r: PostComment) => r.body)).toEqual(['more 0', 'more 1', 'more 2']);
      expect(await count(ama, post)).toBe(7);

      // Only comments on this post, that are still there, can be answered.
      const elsewhere = await said(kofi, await newPost(kofi), 'Other post');
      await say(ama, post, 'Hi', elsewhere.id).expect(404);
      await say(ama, post, 'Hi', crypto.randomUUID()).expect(404);
      await say(ama, post, 'Hi', 'nope').expect(400);

      // Someone blocked: their replies go, and the count with them.
      await http().put(`/v1/me/blocks/${ama.id}`).set(esi.auth).expect(204);
      await http().get(`/v1/posts/${post}`).set(esi.auth).expect(404);
      await http().get(`/v1/comments/${first.id}/replies`).set(esi.auth).expect(404);
      expect((await threads(ama, post)).map((c) => [c.id, c.replyCount])).toEqual([[first.id, 4]]);
      await say(ama, post, 'Hi', back.id).expect(404);

      // Deleting a reply removes one; deleting a comment takes its replies with it, once.
      expect((await http().delete(`/v1/comments/${answer.id}`).set(ama.auth).expect(200)).body).toEqual({ commentCount: 6 });
      const [a, b] = await Promise.all([http().delete(`/v1/comments/${first.id}`).set(kofi.auth), http().delete(`/v1/comments/${first.id}`).set(ama.auth)]);
      expect([a.status, b.status]).toContain(200);
      expect(await count(ama, post)).toBe(1);
      await say(ama, post, 'Too late', first.id).expect(404);
      expect(await prisma.postComment.count({ where: { postId: post, status: 'published' } })).toBe(1);

      // The BGYM team removing a comment does the same.
      const third = await said(kofi, post, 'Rude');
      await said(kofi, post, 'Ruder', third.id);
      const boss = await user('rpadmin');
      await prisma.user.update({ where: { id: boss.id }, data: { roles: ['admin'] } });
      const auth = { Authorization: `Bearer ${(await app.get(TokenService).startSession(boss.id, ['admin'], {})).accessToken}` };
      await http().post(`/v1/admin/comments/${third.id}/remove`).set(auth).expect(204);
      expect(await count(ama, post)).toBe(1);
    });

    it('tells the person answered, once, and only about posts they can still open', async () => {
      const [ama, kofi, esi] = [await member('raama'), await member('rakofi'), await member('raesi')];
      const push = app.get(PushService);
      const alerts = async (who: Person) => {
        await new Promise((r) => setTimeout(r, 150));
        return push.outbox.filter((m) => m.userId === who.id).map((m) => m.message.body);
      };
      const activity = async (who: Person): Promise<ActivityItem[]> => (await http().get('/v1/me/activity').set(who.auth).expect(200)).body.items;
      for (const [who, n] of [[ama, 'raama'], [kofi, 'rakofi']] as const) await http().put('/v1/me/devices').set(who.auth).send({ token: `ExponentPushToken[${run}${n}xxxx]`, platform: 'ios' }).expect(204);
      const post = await newPost(ama);
      const question = await said(kofi, post, 'How heavy?');
      const answer = await said(ama, post, '80 kg', question.id);
      expect(await alerts(kofi)).toEqual(['raama Tester replied to you: “80 kg”']);
      await said(kofi, post, 'Wow', answer.id);
      // The post's author hears about a reply to them once, as a reply.
      expect(await alerts(ama)).toEqual(['rakofi Tester commented: “How heavy?”', 'rakofi Tester replied to you: “Wow”']);
      expect((await activity(ama)).map((i) => [i.type, 'text' in i && i.text])).toEqual([['reply', 'Wow'], ['comment', 'How heavy?']]);
      // Two others talking on the post: the author hears a comment, the person answered a reply.
      await said(esi, post, 'Same here', question.id);
      expect((await alerts(ama)).at(-1)).toBe('raesi Tester commented: “Same here”');
      expect((await alerts(kofi)).at(-1)).toBe('raesi Tester replied to you: “Same here”');
      // Answering yourself isn't news.
      const before = (await alerts(kofi)).length;
      await said(kofi, post, 'Anyone?', question.id);
      expect(await alerts(kofi)).toHaveLength(before);
      expect((await activity(kofi)).map((i) => [i.type, i.person.id])).toEqual([['reply', esi.id], ['reply', ama.id]]);
      expect((await http().get('/v1/me/activity/unread').set(kofi.auth)).body.count).toBe(2);

      // The author goes private and kofi isn't a follower: no more news from a post kofi can't open.
      await http().put('/v1/me/privacy').set(ama.auth).send({ isPrivate: true }).expect(200);
      await said(ama, post, 'Private now', question.id);
      expect(await alerts(kofi)).toHaveLength(before);
      expect(await activity(kofi)).toEqual([]);
    });
  });

  it('lets people like comments and replies, and tells the writer (grouped, at most hourly on the phone)', async () => {
    const [ama, kofi, esi, gymless] = [await member('clama'), await member('clkofi'), await member('clesi'), await user('clgymless')];
    const push = app.get(PushService);
    const alerts = async () => {
      await new Promise((r) => setTimeout(r, 150));
      return push.outbox.filter((m) => m.userId === kofi.id).map((m) => [m.message.body, m.message.data?.url]);
    };
    const like = (who: Person, id: string, on = true) => http()[on ? 'put' : 'delete'](`/v1/comments/${id}/like`).set(who.auth);
    const activity = async (): Promise<ActivityItem[]> => (await http().get('/v1/me/activity').set(kofi.auth).expect(200)).body.items;
    const say = async (who: Person, body: string, replyTo?: string): Promise<PostComment> => (await http().post(`/v1/posts/${post}/comments`).set(who.auth).send({ body, replyTo }).expect(201)).body;
    const thread = async (who: Person): Promise<CommentThread> => (await http().get(`/v1/posts/${post}/comments`).set(who.auth).expect(200)).body.comments[0];
    const post: string = (await http().post('/v1/posts').set(ama.auth).field('gymId', gymId).field('body', 'Row day').expect(201)).body.id;
    await http().put('/v1/me/devices').set(kofi.auth).send({ token: `ExponentPushToken[${run}clkofixxxx]`, platform: 'ios' }).expect(204);

    const comment = await say(kofi, 'Good pull');
    expect(comment).toMatchObject({ likeCount: 0, likedByMe: false });
    const reply = await say(ama, 'Thanks', comment.id);
    await like(gymless, reply.id).expect(200);
    await like(gymless, reply.id, false).expect(200);
    await like(kofi, crypto.randomUUID()).expect(404);
    await http().put(`/v1/comments/${comment.id}/like`).expect(401);

    // Your own like counts but isn't news; two taps count once.
    expect((await like(kofi, comment.id).expect(200)).body).toEqual({ likeCount: 1, likedByMe: true });
    await Promise.all([like(esi, comment.id), like(esi, comment.id)]);
    expect((await like(esi, comment.id).expect(200)).body).toEqual({ likeCount: 2, likedByMe: true });
    await like(kofi, reply.id).expect(200);
    expect(await thread(kofi)).toMatchObject({ likeCount: 2, likedByMe: true, replies: [{ id: reply.id, likeCount: 1, likedByMe: true }] });
    expect(await thread(ama)).toMatchObject({ likeCount: 2, likedByMe: false, replies: [{ likeCount: 1, likedByMe: false }] });
    expect((await http().get(`/v1/comments/${comment.id}/replies`).set(kofi.auth).expect(200)).body.replies[0]).toMatchObject({ likeCount: 1, likedByMe: true });

    const url = `/post/${post}`;
    expect((await alerts()).filter(([b]) => b!.includes('liked'))).toEqual([['clesi Tester liked your comment: “Good pull”', url]]);
    await like(ama, comment.id).expect(200);
    expect((await alerts()).filter(([b]) => b!.includes('liked'))).toHaveLength(1);
    await prisma.postComment.update({ where: { id: comment.id }, data: { likesAlertedAt: new Date(Date.now() - 61 * 60_000) } });
    await like(ama, comment.id, false).expect(200);
    await like(ama, comment.id).expect(200);
    expect((await alerts()).at(-1)).toEqual(['clama Tester and 1 other liked your comment: “Good pull”', url]);
    expect((await activity())[0]).toMatchObject({ type: 'comment_like', id: `comment_like:${comment.id}`, person: { id: ama.id }, others: 1, text: 'Good pull', post: { id: post }, isNew: true });

    // Taken back, or the post closed to them: gone.
    expect((await like(ama, comment.id, false).expect(200)).body).toEqual({ likeCount: 2, likedByMe: false });
    expect((await activity()).find((i) => i.type === 'comment_like')).toMatchObject({ person: { id: esi.id }, others: 0 });
    await http().put('/v1/me/privacy').set(ama.auth).send({ isPrivate: true }).expect(200);
    await like(esi, comment.id).expect(404);
    expect(await activity()).toEqual([]);
    await http().put('/v1/me/privacy').set(ama.auth).send({ isPrivate: false }).expect(200);
    // Blocked people can't like each other's comments; deleted ones can't be liked.
    await http().put(`/v1/me/blocks/${esi.id}`).set(kofi.auth).expect(204);
    await like(esi, comment.id).expect(404);
    await http().delete(`/v1/comments/${reply.id}`).set(ama.auth).expect(200);
    await like(kofi, reply.id).expect(404);
  });

  describe('finding people', () => {
    const tag = run.slice(-6).replace(/[0-9]/g, (d) => 'ghijklmnop'[Number(d)]!); // letters only, so names stay unique to this run
    const named = async (p: Person, name: string | null, data: { communityAcceptedAt?: Date | null; isPrivate?: boolean } = {}) => prisma.user.update({ where: { id: p.id }, data: { name, ...data } });
    const search = async (by: Person, q: string): Promise<PersonListItem[]> => (await http().get('/v1/people').query({ q }).set(by.auth).expect(200)).body;

    it('searches by name: every word starts a part of the name; who you follow first', async () => {
      const [me, kwame, akua, nana] = [await user('fsme'), await member('fskwame'), await member('fsakua'), await member('fsnana')];
      await named(kwame, `Kwame Zed${tag}`);
      await named(akua, `Akua Zed${tag}`);
      await named(nana, `Nana-Yaa Zed${tag}`);
      const names = async (q: string) => (await search(me, q)).map((p) => p.name.split(' ')[0]);
      expect(await search(me, `zed${tag}`)).toHaveLength(3);
      expect(await names(`ZED${tag} kwa`)).toEqual(['Kwame']);
      expect(await names(`yaa zed${tag}`)).toEqual(['Nana-Yaa']);
      expect(await names(`nana-y zed${tag}`)).toEqual(['Nana-Yaa']);
      // Not the middle of a word, not an email, and no wildcards.
      expect(await names(`wame zed${tag}`)).toEqual([]);
      expect(await search(me, `fskwame.${run}@example.com`)).toEqual([]);
      expect(await search(me, `%% zed${tag}`)).toEqual([]);
      expect(await search(me, `z_d${tag}`)).toEqual([]);

      await prisma.follow.create({ data: { followerId: me.id, followedId: nana.id } });
      await prisma.follow.create({ data: { followerId: akua.id, followedId: kwame.id } });
      expect(await search(me, `zed${tag}`)).toEqual([
        { id: nana.id, name: `Nana-Yaa Zed${tag}`, avatarUrl: null, followedByMe: true, requestedByMe: false, mine: false },
        expect.objectContaining({ id: kwame.id, followedByMe: false }),
        expect.objectContaining({ id: akua.id }),
      ]);
      await http().get('/v1/people').query({ q: 'k' }).set(me.auth).expect(400);
      await http().get('/v1/people').query({ q: 'kwame' }).expect(401);
    });

    it('leaves out yourself, blocked and suspended people, and anyone who hasn’t joined in; private accounts can be found', async () => {
      const [me, blocked, blocker, gone, quiet, hush] = [await member('fxme'), await member('fxblocked'), await member('fxblocker'), await member('fxgone'), await member('fxquiet'), await member('fxhush')];
      for (const [p, n] of [[me, 'Me'], [blocked, 'Blocked'], [blocker, 'Blocker'], [gone, 'Gone']] as const) await named(p, `${n} Qux${tag}`);
      await named(quiet, `Quiet Qux${tag}`, { communityAcceptedAt: null });
      await named(hush, `Hush Qux${tag}`, { isPrivate: true });
      await http().put(`/v1/me/blocks/${blocked.id}`).set(me.auth).expect(204);
      await http().put(`/v1/me/blocks/${me.id}`).set(blocker.auth).expect(204);
      await prisma.user.update({ where: { id: gone.id }, data: { status: 'suspended' } });
      expect((await search(me, `qux${tag}`)).map((p) => p.id)).toEqual([hush.id]);
      // Following someone is joining in too.
      await prisma.follow.create({ data: { followerId: quiet.id, followedId: hush.id } });
      expect((await search(me, `qux${tag}`)).map((p) => p.id).sort()).toEqual([hush.id, quiet.id].sort());
    });

    it('suggests followers, people your people follow, and people who post from your gym, and says why', async () => {
      const [me, fan, friend, friend2, theirs, poster, secret, shy, asked, blocked] = [await member('sgme'), await member('sgfan'), await member('sgfriend'), await member('sgfriendtwo'), await member('sgtheirs'), await member('sgposter'), await member('sgsecret'), await member('sgshy'), await member('sgasked'), await member('sgblocked')];
      const suggestions = async (): Promise<SuggestedPerson[]> => (await http().get('/v1/me/suggestions').set(me.auth).expect(200)).body;
      await prisma.user.updateMany({ where: { id: { in: [secret.id, asked.id] } }, data: { isPrivate: true } });
      await prisma.follow.createMany({
        data: [[fan, me], [blocked, me], [asked, me], [me, friend], [me, friend2], [friend, theirs], [friend2, theirs], [friend, me], [friend, fan]].map(([a, b]) => ({ followerId: a!.id, followedId: b!.id })),
      });
      await prisma.post.createMany({ data: [poster, secret, friend, blocked].map((p) => ({ gymId, authorUserId: p.id, authorKind: 'member' as const, body: 'Hi' })) });
      await follow(me, asked.id).expect(200);
      await http().put(`/v1/me/blocks/${blocked.id}`).set(me.auth).expect(204);

      const list = await suggestions();
      const why = (p: Person) => list.find((s) => s.id === p.id)?.reason;
      expect(list[0]).toEqual({ id: fan.id, name: 'sgfan Tester', avatarUrl: null, followedByMe: false, requestedByMe: false, mine: false, reason: 'Follows you' });
      expect(why(theirs)).toMatch(/^Followed by sgfriend(two)? Tester and 1 other$/);
      expect(why(poster)).toBe('Posts from Legon Strength Club');
      // Already followed or asked, blocked, yourself; and a member who hasn't shown where they train.
      for (const p of [me, friend, friend2, asked, blocked, secret, shy]) expect(why(p)).toBeUndefined();
      expect(new Set(list.map((s) => s.id)).size).toBe(list.length);
      expect(list.length).toBeLessThanOrEqual(20);

      await http().put(`/v1/me/following/${fan.id}`).set(me.auth).expect(200);
      expect((await suggestions()).map((s) => s.id)).not.toContain(fan.id);
      await http().get('/v1/me/suggestions').expect(401);
    });
  });

  describe('private accounts', () => {
    afterEach(() => prisma.post.deleteMany({ where: { body: { startsWith: run } } }));
    const privacy = (who: Person, isPrivate: boolean) => http().put('/v1/me/privacy').set(who.auth).send({ isPrivate }).expect(200);
    const answer = (who: Person, asker: Person, yes: boolean) => http()[yes ? 'put' : 'delete'](`/v1/me/follow-requests/${asker.id}`).set(who.auth);
    const activity = async (who: Person) => (await http().get('/v1/me/activity').set(who.auth).expect(200)).body;
    const requests = async (who: Person) => (await activity(who)).requests.map((p: { id: string }) => p.id);

    it('hides posts, stories, gyms and follower lists from everyone but approved followers', async () => {
      const [ama, old, stranger] = [await member('pvama'), await member('pvold'), await member('pvstranger')];
      const post = (await http().post('/v1/posts').set(ama.auth).field('gymId', gymId).field('body', `${run} private`).expect(201)).body;
      const comment = (await http().post(`/v1/posts/${post.id}/comments`).set(old.auth).send({ body: 'Nice' }).expect(201)).body;
      const story = await prisma.story.create({ data: { gymId, authorUserId: ama.id, authorKind: 'member', type: 'image', key: `x/${run}`, thumbKey: `x/${run}t`, width: 10, height: 10, expiresAt: new Date(Date.now() + DAY) } });
      const gymPost = await prisma.post.create({ data: { gymId, authorUserId: ama.id, authorKind: 'gym', body: `${run} as the gym` } });
      await follow(old, ama.id).expect(200);
      expect((await privacy(ama, true)).body).toEqual({ isPrivate: true });

      // Existing followers stay; so does the owner's own view.
      for (const who of [old, ama]) {
        expect(await profile(who, ama)).toMatchObject({ isPrivate: true, canSee: true, posts: 1, gyms: [{ slug: 'legon-strength-club' }] });
        await http().get(`/v1/posts/${post.id}`).set(who.auth).expect(200);
        expect((await http().get('/v1/feed').set(who.auth).expect(200)).body.posts.map((p: { id: string }) => p.id)).toContain(post.id);
        await http().get(`/v1/people/${ama.id}/followers`).set(who.auth).expect(200);
      }
      // Everyone else sees that the account exists, with its counts, and nothing in it, whichever way they try.
      expect(await profile(stranger, ama)).toMatchObject({ name: 'pvama Tester', isPrivate: true, canSee: false, posts: 1, followers: 1, gyms: [] });
      const seen = (await http().get('/v1/feed').set(stranger.auth).expect(200)).body.posts.map((p: { id: string }) => p.id);
      expect(seen).not.toContain(post.id);
      expect(seen).toContain(gymPost.id); // what they post as their gym is the gym's
      for (const path of ['posts', 'followers', 'following']) expect((await http().get(`/v1/people/${ama.id}/${path}`).set(stranger.auth).expect(403)).body.code).toBe('private_account');
      await http().get(`/v1/posts/${post.id}`).set(stranger.auth).expect(404);
      await http().get(`/v1/posts/${post.id}/comments`).set(stranger.auth).expect(404);
      await http().post(`/v1/posts/${post.id}/comments`).set(stranger.auth).send({ body: 'Hi' }).expect(404);
      await http().put(`/v1/posts/${post.id}/like`).set(stranger.auth).expect(404);
      await http().post(`/v1/comments/${comment.id}/report`).set(stranger.auth).send({ reason: 'spam' }).expect(404);
      await http().post(`/v1/stories/${story.id}/view`).set(stranger.auth).expect(404);
      await http().get(`/v1/posts/${post.id}`).expect(401);

      // Unfollowing (or being removed as a follower) closes it again.
      await http().delete(`/v1/me/followers/${old.id}`).set(ama.auth).expect(204);
      await http().get(`/v1/posts/${post.id}`).set(old.auth).expect(404);
      expect(await profile(old, ama)).toMatchObject({ followedByMe: false, canSee: false, followers: 0 });
    });

    it('asks first: requests are confirmed, declined or cancelled', async () => {
      const [ama, kofi, esi] = [await member('rqama'), await member('rqkofi'), await member('rqesi')];
      const push = app.get(PushService);
      const alerts = async (who: Person) => {
        await new Promise((r) => setTimeout(r, 150));
        return push.outbox.filter((m) => m.userId === who.id).map((m) => m.message.body);
      };
      await http().put('/v1/me/devices').set(ama.auth).send({ token: `ExponentPushToken[${run}amaxxxxxxx]`, platform: 'ios' }).expect(204);
      await http().put('/v1/me/devices').set(kofi.auth).send({ token: `ExponentPushToken[${run}kofixxxxxx]`, platform: 'ios' }).expect(204);
      await privacy(ama, true);

      expect((await follow(kofi, ama.id).expect(200)).body).toEqual({ following: false, requested: true, followers: 0 });
      await follow(kofi, ama.id).expect(200);
      expect(await profile(kofi, ama)).toMatchObject({ followedByMe: false, requestedByMe: true, canSee: false });
      expect(await requests(ama)).toEqual([kofi.id]);
      expect(await alerts(ama)).toEqual(['rqkofi Tester asked to follow you.']);
      expect((await http().get('/v1/me/activity/unread').set(ama.auth)).body.count).toBe(1);
      await http().post('/v1/me/activity/seen').set(ama.auth).expect(204);

      // Only the person asked can answer, and only once.
      await answer(esi, kofi, true).expect(404);
      await answer(ama, kofi, true).expect(204);
      await answer(ama, kofi, true).expect(404);
      expect(await profile(kofi, ama)).toMatchObject({ followedByMe: true, requestedByMe: false, canSee: true, followers: 1 });
      expect(await alerts(kofi)).toEqual(['rqama Tester accepted your follow request.']);
      expect(await alerts(ama)).toHaveLength(1);
      // Confirmed by hand, so it's in Activity but isn't news.
      expect(await activity(ama)).toMatchObject({ requests: [], items: [{ person: { id: kofi.id }, isNew: false }] });
      expect((await http().get('/v1/me/activity/unread').set(ama.auth)).body.count).toBe(0);
      // Following again when already approved asks nothing.
      expect((await follow(kofi, ama.id).expect(200)).body).toEqual({ following: true, requested: false, followers: 1 });

      await follow(esi, ama.id).expect(200);
      await answer(ama, esi, false).expect(204);
      expect(await profile(esi, ama)).toMatchObject({ requestedByMe: false, canSee: false });
      await follow(esi, ama.id).expect(200);
      expect((await http().delete(`/v1/me/following/${ama.id}`).set(esi.auth).expect(200)).body).toEqual({ following: false, requested: false, followers: 1 });
      expect(await requests(ama)).toEqual([]);
      await answer(ama, esi, true).expect(404);

      // Blocking drops their request.
      await follow(esi, ama.id).expect(200);
      await http().put(`/v1/me/blocks/${esi.id}`).set(ama.auth).expect(204);
      await http().delete(`/v1/me/blocks/${esi.id}`).set(ama.auth).expect(204);
      expect(await requests(ama)).toEqual([]);
      // Going public accepts everyone waiting.
      await follow(esi, ama.id).expect(200);
      await privacy(ama, false);
      expect(await profile(esi, ama)).toMatchObject({ followedByMe: true, requestedByMe: false, isPrivate: false, followers: 2 });
      expect(await requests(ama)).toEqual([]);
      await http().put('/v1/me/privacy').set(ama.auth).send({ isPrivate: 'yes' }).expect(400);
      await http().put('/v1/me/privacy').send({ isPrivate: true }).expect(401);
    });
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
        { id: esi.id, name: 'fan2 Tester', avatarUrl: null, followedByMe: true, requestedByMe: false, mine: false },
        { id: kofi.id, name: 'fan Tester', avatarUrl: null, followedByMe: false, requestedByMe: false, mine: true },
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
