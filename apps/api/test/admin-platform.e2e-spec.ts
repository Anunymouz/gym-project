import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import type { AdminOverview, AdminPeople } from '@bgym/shared';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { TokenService } from '../src/auth/token.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { setupApp } from '../src/setup-app.js';

const run = `plat${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const DAY = 24 * 60 * 60 * 1000;

describe('BGYM team overview and members (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const users: string[] = [];
  const http = () => request(app.getHttpServer());

  async function user(label: string, roles: Array<'member' | 'admin' | 'gym_staff'> = ['member'], status: 'active' | 'suspended' | 'deleted' = 'active') {
    const u = await prisma.user.create({ data: { email: `${label}.${run}@example.com`, name: `${label} ${run}`, roles, status } });
    users.push(u.id);
    return { ...u, auth: { Authorization: `Bearer ${(await app.get(TokenService).startSession(u.id, roles, {})).accessToken}` } };
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication<INestApplication<App>>({ logger: false, rawBody: true });
    setupApp(app);
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await prisma.membership.deleteMany({ where: { userId: { in: users } } });
    await prisma.payment.deleteMany({ where: { userId: { in: users } } });
    await prisma.session.deleteMany({ where: { userId: { in: users } } });
    await prisma.user.deleteMany({ where: { id: { in: users } } });
    await app.close();
  });

  it('is for the BGYM team only', async () => {
    const owner = await user('owner', ['member', 'gym_staff']);
    for (const path of ['/v1/admin/overview', '/v1/admin/members']) {
      await http().get(path).expect(401);
      await http().get(path).set(owner.auth).expect(403);
    }
  });

  it('counts a new member’s payment and lists them under the right filters', async () => {
    const admin = await user('admin', ['member', 'admin']);
    const before = (await http().get('/v1/admin/overview').set(admin.auth).expect(200)).body as AdminOverview;
    expect(before.checkInsByDay).toHaveLength(7);

    const joined = await user('joined');
    const lapsed = await user('lapsed');
    await user('gone', ['member'], 'deleted');
    const gym = await prisma.gym.findUniqueOrThrow({ where: { slug: 'iron-haven-east-legon' }, include: { plans: true } });
    const now = Date.now();
    const pay = (userId: string) => prisma.payment.create({ data: { userId, type: 'membership', provider: 'dev', reference: `${run}-${userId}`, amountPesewas: 35000, platformFeePesewas: 700, status: 'success', paidAt: new Date(now) } });
    const base = { gymId: gym.id, planId: gym.plans[0]!.id };
    await prisma.membership.create({ data: { ...base, userId: joined.id, status: 'active', startsAt: new Date(now - DAY), endsAt: new Date(now + 9 * DAY), paymentId: (await pay(joined.id)).id } });
    await prisma.membership.create({ data: { ...base, userId: lapsed.id, status: 'expired', startsAt: new Date(now - 40 * DAY), endsAt: new Date(now - 10 * DAY) } });

    // Other test files share this database and run at the same time, so compare with "at least".
    const after = (await http().get('/v1/admin/overview').set(admin.auth).expect(200)).body as AdminOverview;
    expect(after.money.memberships.paidPesewas).toBeGreaterThan(0);
    expect(after.money.memberships.bgymPesewas).toBeGreaterThanOrEqual(700);
    expect(after.people.withMembership).toBeGreaterThanOrEqual(1);
    expect(after.gymsLive).toBeGreaterThanOrEqual(1);

    const names = async (filter: string) => {
      const res = await http().get('/v1/admin/members').query({ filter, q: run }).set(admin.auth).expect(200);
      const body = res.body as AdminPeople;
      expect(body.total).toBe(body.people.length);
      return body.people.map((p) => p.name!.split(' ')[0]).sort();
    };
    expect(await names('all')).toEqual(['admin', 'joined', 'lapsed', 'owner']);
    expect(await names('joined')).toEqual(['joined']);
    expect(await names('none')).toEqual(['admin', 'lapsed', 'owner']);
    expect(await names('work')).toEqual(['admin', 'owner']);

    const found = (await http().get('/v1/admin/members').query({ q: joined.email.toUpperCase() }).set(admin.auth).expect(200)).body as AdminPeople;
    expect(found.people).toEqual([expect.objectContaining({ email: joined.email, memberships: [expect.objectContaining({ gymId: gym.id, gym: gym.name })] })]);
    await http().get('/v1/admin/members').query({ page: 0 }).set(admin.auth).expect(400);
    const far = (await http().get('/v1/admin/members').query({ q: run, page: 2 }).set(admin.auth).expect(200)).body as AdminPeople;
    expect(far).toMatchObject({ total: 4, people: [] });
  });
});
