import { randomUUID } from 'node:crypto';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import type { AdminReport, MyReview, ReceivedReviews, ReviewPage } from '@bgym/shared';
import { AppModule } from '../src/app.module.js';
import { TokenService } from '../src/auth/token.service.js';
import type { BookingStatus, OrderStatus, Role } from '../src/generated/prisma/client.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { setupApp } from '../src/setup-app.js';

const run = `rv${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const DAY = 86_400_000;
type Person = { id: string; auth: Record<string, string> };

describe('Reviews (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let gymId = '';
  let planId = '';
  let trainerId = '';
  let productId = '';
  let variantId = '';
  let sellerId = '';
  let owner: Person;
  let desk: Person;
  let coach: Person;
  let partner: Person;
  let admin: Person;
  const slug = `${run}-gym`;
  const users: string[] = [];
  const http = () => request(app.getHttpServer());

  async function user(label: string, roles: Role[] = ['member'], rules = true): Promise<Person> {
    const u = await prisma.user.create({ data: { email: `${label}.${run}@example.com`, name: `${label} Tester`, firstName: label, lastName: 'Tester', roles, communityAcceptedAt: rules ? new Date() : null } });
    users.push(u.id);
    return { id: u.id, auth: { Authorization: `Bearer ${(await app.get(TokenService).startSession(u.id, roles, {})).accessToken}` } };
  }
  const join = (userId: string, startsInDays = -10, status: 'active' | 'expired' | 'pending' | 'cancelled' = 'active') =>
    prisma.membership.create({ data: { userId, gymId, planId, status, startsAt: new Date(Date.now() + startsInDays * DAY), endsAt: new Date(Date.now() + (startsInDays + 30) * DAY) } });
  let slot = 0;
  const session = (userId: string, status: BookingStatus, daysAgo: number) => {
    const startsAt = new Date(Date.now() - daysAgo * DAY + slot++ * 2 * 3_600_000);
    return prisma.booking.create({ data: { userId, trainerId, status, startsAt, endsAt: new Date(startsAt.getTime() + 3_600_000) } });
  };
  const order = (userId: string, status: OrderStatus) =>
    prisma.order.create({
      data: {
        number: `${run}-${randomUUID().slice(0, 8)}`, userId, sellerId, status, subtotalPesewas: 1000, deliveryFeePesewas: 0, totalPesewas: 1000, addressSnapshot: {}, contactPhone: '+233240000000',
        items: { create: { variantId, sellerId, titleSnapshot: 'Rope', unitPricePesewas: 1000, quantity: 1 } },
      },
    });
  const write = (who: Person, type: string, id: string, body: object) => http().put(`/v1/me/reviews/${type}/${id}`).set(who.auth).send(body);
  const page = async (who: Person, type: string, id: string) => (await http().get(`/v1/reviews/${type}/${id}`).set(who.auth).expect(200)).body as ReviewPage;
  const mine = async (who: Person, type: string, id: string) => (await http().get(`/v1/me/reviews/${type}/${id}`).set(who.auth).expect(200)).body as MyReview;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication({ logger: false });
    setupApp(app);
    await app.init();
    prisma = app.get(PrismaService);

    owner = await user('Owner', ['member', 'gym_staff']);
    desk = await user('Desk', ['member', 'gym_staff']);
    coach = await user('Coach', ['member', 'trainer']);
    partner = await user('Partner', ['member', 'partner']);
    admin = await user('Admin', ['member', 'admin']);
    // Far from the sample gyms, so other tests never see it nearby.
    const [gym] = await prisma.$queryRaw<Array<{ id: string }>>`
      INSERT INTO gyms (id, name, slug, "addressText", location, "openingHours", facilities, status, "updatedAt")
      VALUES (gen_random_uuid(), ${`Review Gym ${run}`}, ${slug}, 'Tamale', ST_SetSRID(ST_MakePoint(-0.85, 9.4), 4326)::geography, '{}'::jsonb, '{}', 'active', now()) RETURNING id`;
    gymId = gym!.id;
    planId = (await prisma.membershipPlan.create({ data: { gymId, name: 'Monthly', durationDays: 30, pricePesewas: 10000 } })).id;
    await prisma.gymStaff.createMany({ data: [{ gymId, userId: owner.id, role: 'owner' }, { gymId, userId: desk.id, role: 'front_desk' }] });
    trainerId = (await prisma.trainer.create({ data: { userId: coach.id, gymId, status: 'active', listed: true, bio: 'Coach', specialties: ['Strength'], sessionPricePesewas: 5000, paystackSubaccountCode: `ACCT_${run}` } })).id;
    sellerId = (await prisma.seller.create({ data: { type: 'partner', name: `Seller ${run}`, users: { create: { userId: partner.id } } } })).id;
    const product = await prisma.product.create({ data: { sellerId, categoryId: (await prisma.category.findFirstOrThrow()).id, title: `Rope ${run}`, status: 'active', variants: { create: { name: 'One size', sku: run.toUpperCase(), pricePesewas: 1000, stock: 5 } } }, include: { variants: true } });
    productId = product.id;
    variantId = product.variants[0]!.id;
  });

  afterAll(async () => {
    await prisma.report.deleteMany({ where: { reporterUserId: { in: users } } });
    await prisma.order.deleteMany({ where: { sellerId } });
    await prisma.product.deleteMany({ where: { sellerId } });
    await prisma.seller.deleteMany({ where: { id: sellerId } });
    await prisma.booking.deleteMany({ where: { trainerId } });
    await prisma.trainer.deleteMany({ where: { id: trainerId } });
    await prisma.membership.deleteMany({ where: { gymId } });
    await prisma.auditLog.deleteMany({ where: { actorId: { in: users } } });
    await prisma.gym.deleteMany({ where: { id: gymId } });
    await prisma.session.deleteMany({ where: { userId: { in: users } } });
    await prisma.user.deleteMany({ where: { id: { in: users } } });
    await app.close();
  });

  it('lets only people who have been members review a gym', async () => {
    const stranger = await user('Stranger');
    const unpaid = await user('Unpaid');
    const future = await user('Future');
    const past = await user('Past');
    await join(unpaid.id, -1, 'pending');
    await join(future.id, 5);
    await join(past.id, -60, 'expired');

    await http().get(`/v1/reviews/gym/${gymId}`).expect(401);
    for (const who of [stranger, unpaid, future]) {
      expect(await mine(who, 'gym', gymId)).toMatchObject({ canReview: false, reason: expect.stringContaining('member'), review: null });
      await write(who, 'gym', gymId, { rating: 5 }).expect(403);
    }
    expect(await mine(past, 'gym', gymId)).toMatchObject({ canReview: true, reason: null, target: { type: 'gym', name: `Review Gym ${run}` } });
    await write(past, 'gym', gymId, { rating: 4, body: '  Clean and never too full.  ' }).expect(200);

    // Staff can't review their own gym, even with a membership; nor can its trainers.
    for (const insider of [owner, coach]) {
      await join(insider.id);
      await write(insider, 'gym', gymId, { rating: 5 }).expect(403);
    }

    const seen = await page(stranger, 'gym', gymId);
    expect(seen.summary).toEqual({ rating: { average: 4, count: 1 }, breakdown: [0, 0, 0, 1, 0] });
    // A surname is never sent to other people.
    expect(seen.reviews[0]).toMatchObject({ rating: 4, body: 'Clean and never too full.', author: { name: 'Past T.' }, mine: false, edited: false, reply: null });
    expect(JSON.stringify(seen)).not.toContain('Tester');
    await write(past, 'gym', randomUUID(), { rating: 4 }).expect(404);
    await write(past, 'planet', gymId, { rating: 4 }).expect(400);
    for (const rating of [0, 6, 3.5]) await write(past, 'gym', gymId, { rating }).expect(400);
  });

  it('keeps one review per person, and the average right through edits, deletes and races', async () => {
    const before = (await page(owner, 'gym', gymId)).summary.rating!;
    const people = await Promise.all(['Aa', 'Bb', 'Cc', 'Dd'].map((n) => user(n)));
    for (const p of people) await join(p.id);
    // Everyone at once, and one person tapping twice.
    await Promise.all([...people.map((p) => write(p, 'gym', gymId, { rating: 5 }).expect(200)), write(people[0]!, 'gym', gymId, { rating: 5 }).expect(200)]);
    const sum = before.average * before.count;
    let gym = await prisma.gym.findUniqueOrThrow({ where: { id: gymId } });
    expect([gym.ratingCount, gym.ratingSum]).toEqual([before.count + 4, sum + 20]);

    await write(people[0]!, 'gym', gymId, { rating: 1, body: 'Changed my mind' }).expect(200);
    expect((await mine(people[0]!, 'gym', gymId)).review).toEqual({ rating: 1, body: 'Changed my mind' });
    const listed = (await page(people[0]!, 'gym', gymId)).reviews.find((r) => r.mine);
    expect(listed).toMatchObject({ rating: 1, edited: true });
    gym = await prisma.gym.findUniqueOrThrow({ where: { id: gymId } });
    expect([gym.ratingCount, gym.ratingSum]).toEqual([before.count + 4, sum + 16]);

    await http().delete(`/v1/me/reviews/gym/${gymId}`).set(people[0]!.auth).expect(204);
    await http().delete(`/v1/me/reviews/gym/${gymId}`).set(people[0]!.auth).expect(404);
    gym = await prisma.gym.findUniqueOrThrow({ where: { id: gymId } });
    expect([gym.ratingCount, gym.ratingSum]).toEqual([before.count + 3, sum + 15]);

    // The same number shows on the gym's page and in the list of gyms.
    const rating = (await page(owner, 'gym', gymId)).summary.rating;
    expect((await http().get(`/v1/gyms/${slug}`).expect(200)).body.rating).toEqual(rating);
    const near = (await http().get('/v1/gyms/nearby?lat=9.4&lng=-0.85&radiusKm=5').expect(200)).body as Array<{ id: string; rating: unknown }>;
    expect(near.find((g) => g.id === gymId)?.rating).toEqual(rating);
  });

  it('lets clients review a trainer after a session, even if the trainer never marked it done', async () => {
    const [booked, missed, cancelled, unmarked, done] = await Promise.all(['Booked', 'Missed', 'Cancelled', 'Unmarked', 'Done'].map((n) => user(n)));
    await session(booked!.id, 'confirmed', -3);
    await session(missed!.id, 'no_show', 3);
    await session(cancelled!.id, 'cancelled', 3);
    await session(unmarked!.id, 'confirmed', 4);
    await session(done!.id, 'completed', 5);
    for (const who of [booked, missed, cancelled]) await write(who!, 'trainer', trainerId, { rating: 5 }).expect(403);
    await write(unmarked!, 'trainer', trainerId, { rating: 2 }).expect(200);
    await write(done!, 'trainer', trainerId, { rating: 5 }).expect(200);
    await session(coach.id, 'completed', 6);
    await write(coach, 'trainer', trainerId, { rating: 5 }).expect(403);

    expect((await http().get(`/v1/trainers/${trainerId}`).set(done!.auth).expect(200)).body.rating).toEqual({ average: 3.5, count: 2 });
    const cards = (await http().get(`/v1/trainers?gym=${slug}`).set(done!.auth).expect(200)).body;
    expect(cards[0].rating).toEqual({ average: 3.5, count: 2 });
  });

  it('lets buyers review a product once it has been delivered', async () => {
    const buyer = await user('Buyer');
    const waiting = await user('Waiting');
    await order(waiting.id, 'out_for_delivery');
    const { id: orderId } = await order(buyer.id, 'delivered');
    await write(waiting, 'product', productId, { rating: 5 }).expect(403);
    await write(buyer, 'product', productId, { rating: 3 }).expect(200);
    expect((await http().get(`/v1/store/products/${productId}`).set(buyer.auth).expect(200)).body.rating).toEqual({ average: 3, count: 1 });
    // The order says which product each line was, so the app can link to its review.
    expect((await http().get(`/v1/me/orders/${orderId}`).set(buyer.auth).expect(200)).body.items[0].productId).toBe(productId);
    await order(partner.id, 'delivered');
    await write(partner, 'product', productId, { rating: 5 }).expect(403);
  });

  it('lets the gym, trainer and seller reply to their own reviews only', async () => {
    const outsider = await user('Outsider');
    const inbox = async (who: Person, path: string, status = 200) => (await http().get(path).set(who.auth).expect(status)).body as ReceivedReviews;
    const gymInbox = await inbox(owner, `/v1/staff/gyms/${gymId}/reviews`);
    const trainerInbox = await inbox(coach, '/v1/trainer/reviews');
    const productInbox = await inbox(partner, '/v1/partner/reviews');
    await inbox(outsider, `/v1/staff/gyms/${gymId}/reviews`, 403);
    await inbox(outsider, '/v1/trainer/reviews', 403);
    await inbox(owner, '/v1/partner/reviews', 403);
    expect(gymInbox.unanswered).toBe(gymInbox.reviews.length);
    expect(productInbox.reviews[0]).toMatchObject({ subject: `Rope ${run}`, rating: 3 });

    const reply = (who: Person, id: string, body = 'Thank you, see you soon!') => http().put(`/v1/reviews/${id}/reply`).set(who.auth).send({ body });
    const target = gymInbox.reviews.at(-1)!.id;
    for (const who of [outsider, desk, coach, partner]) await reply(who, target).expect(404);
    await reply(owner, trainerInbox.reviews[0]!.id).expect(404); // the trainer answers for themselves
    await reply(owner, target, ' ').expect(400);
    await reply(owner, target).expect(200);
    await reply(coach, trainerInbox.reviews[0]!.id).expect(200);
    await reply(partner, productInbox.reviews[0]!.id).expect(200);
    expect((await page(outsider, 'gym', gymId)).reviews.find((r) => r.id === target)?.reply).toMatchObject({ body: 'Thank you, see you soon!' });
    expect((await inbox(owner, `/v1/staff/gyms/${gymId}/reviews`)).unanswered).toBe(gymInbox.unanswered - 1);
    await http().delete(`/v1/reviews/${target}/reply`).set(outsider.auth).expect(404);
    await http().delete(`/v1/reviews/${target}/reply`).set(owner.auth).expect(204);
    expect((await page(outsider, 'gym', gymId)).reviews.find((r) => r.id === target)?.reply).toBeNull();
  });

  it('needs the community rules, hides blocked people, and lets the BGYM team remove a reported review for good', async () => {
    const rude = await user('Rude', ['member'], false);
    const reader = await user('Reader');
    await join(rude.id);
    expect((await write(rude, 'gym', gymId, { rating: 1 }).expect(403)).body).toMatchObject({ code: 'community_rules' });
    await http().post('/v1/me/community-rules').set(rude.auth).expect(204);
    await write(rude, 'gym', gymId, { rating: 1, body: 'Something abusive' }).expect(200);
    const review = (await page(reader, 'gym', gymId)).reviews.find((r) => r.body === 'Something abusive')!;
    const before = (await page(reader, 'gym', gymId)).summary.rating!;

    await http().put(`/v1/me/blocks/${rude.id}`).set(reader.auth).expect(204);
    expect((await page(reader, 'gym', gymId)).reviews.map((r) => r.id)).not.toContain(review.id);

    const report = (who: Person) => http().post(`/v1/reviews/${review.id}/report`).set(who.auth).send({ reason: 'offensive' });
    await report(rude).expect(400);
    await report(owner).expect(204);
    await report(owner).expect(409);
    const open = (await http().get('/v1/admin/reports').set(admin.auth).expect(200)).body as AdminReport[];
    expect(open.find((r) => r.target?.id === review.id)).toMatchObject({ targetType: 'review', target: { body: 'Something abusive', rating: 1, gymName: `Review Gym ${run}`, author: 'Rude Tester' } });
    await http().post(`/v1/admin/reviews/${review.id}/remove`).set(owner.auth).expect(403);
    await http().post(`/v1/admin/reviews/${review.id}/remove`).set(admin.auth).expect(204);

    const after = await page(owner, 'gym', gymId);
    expect(after.reviews.map((r) => r.id)).not.toContain(review.id);
    expect(after.summary.rating!.count).toBe(before.count - 1);
    // It can't be edited, deleted or posted again to get around the removal.
    expect(await mine(rude, 'gym', gymId)).toMatchObject({ canReview: false, reason: expect.stringContaining('removed'), review: null });
    await write(rude, 'gym', gymId, { rating: 1, body: 'Again' }).expect(403);
    await http().delete(`/v1/me/reviews/gym/${gymId}`).set(rude.auth).expect(404);
  });

  it('lets the BGYM team take down an abusive reply without losing the review', async () => {
    const [first] = ((await http().get('/v1/trainer/reviews').set(coach.auth).expect(200)).body as ReceivedReviews).reviews;
    await http().put(`/v1/reviews/${first!.id}/reply`).set(coach.auth).send({ body: 'A rude reply' }).expect(200);
    await http().post(`/v1/admin/reviews/${first!.id}/remove-reply`).set(coach.auth).expect(403);
    await http().post(`/v1/admin/reviews/${first!.id}/remove-reply`).set(admin.auth).expect(204);
    await http().post(`/v1/admin/reviews/${first!.id}/remove-reply`).set(admin.auth).expect(404);
    expect((await page(owner, 'trainer', trainerId)).reviews.find((r) => r.id === first!.id)).toMatchObject({ reply: null });
  });

  it('pages through reviews newest first, without gaps or repeats', async () => {
    const people = await Promise.all(Array.from({ length: 22 }, (_, i) => user(`P${i}`)));
    await prisma.review.createMany({ data: people.map((p, i) => ({ userId: p.id, productId, rating: 4, createdAt: new Date(Date.now() - Math.floor(i / 3) * 1000) })) });
    const first = await page(owner, 'product', productId);
    const second = (await http().get(`/v1/reviews/product/${productId}?cursor=${first.nextCursor}`).set(owner.auth).expect(200)).body as ReviewPage;
    const ids = [...first.reviews, ...second.reviews].map((r) => r.id);
    expect(first.reviews).toHaveLength(20);
    expect(second.nextCursor).toBeNull();
    expect(new Set(ids).size).toBe(23);
    expect(ids).toHaveLength(23);
  });

  it('hides reviews of a paused gym from strangers; the database refuses broken rows', async () => {
    await prisma.gym.update({ where: { id: gymId }, data: { status: 'suspended' } });
    await http().get(`/v1/reviews/gym/${gymId}`).set(partner.auth).expect(404);
    await prisma.gym.update({ where: { id: gymId }, data: { status: 'active' } });
    const u = await user('Raw');
    await expect(prisma.review.create({ data: { userId: u.id, rating: 5 } })).rejects.toThrow();
    await expect(prisma.review.create({ data: { userId: u.id, gymId, productId, rating: 5 } })).rejects.toThrow();
    await expect(prisma.review.create({ data: { userId: u.id, gymId, rating: 9 } })).rejects.toThrow();
  });
});
