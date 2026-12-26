import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import { accraToday, type ChallengeDetail, type ChallengeList } from '@bgym/shared';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { TokenService } from '../src/auth/token.service.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { setupApp } from '../src/setup-app.js';

const run = `chal${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const DAY = 86_400_000;
const day = (offset: number) => accraToday(Date.now() + offset * DAY);
const at = (offset: number) => new Date(new Date(accraToday()).getTime() + offset * DAY + 1000);

describe('Gym challenges (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let gymId = '';
  let otherGymId = '';
  const slug = run.toLowerCase();
  const users: string[] = [];
  const http = () => request(app.getHttpServer());

  async function user(label: string) {
    const u = await prisma.user.create({ data: { email: `${label}.${run}@example.com`, name: `${label} Tester` } });
    users.push(u.id);
    return { ...u, auth: { Authorization: `Bearer ${(await app.get(TokenService).startSession(u.id, ['member'], {})).accessToken}` } };
  }
  async function staff(label: string, role: 'owner' | 'manager' | 'front_desk', gym = gymId) {
    const u = await user(label);
    await prisma.gymStaff.create({ data: { gymId: gym, userId: u.id, role } });
    return u;
  }
  const challenge = (over: Record<string, unknown> = {}) => prisma.challenge.create({ data: { gymId, title: 'Test challenge', goalDays: 3, startsOn: new Date(day(-5)), endsOn: new Date(day(5)), ...over } });
  const join = (auth: Record<string, string>, id: string) => http().put(`/v1/challenges/${id}/join`).set(auth);
  const detail = async (auth: Record<string, string>, id: string) => (await http().get(`/v1/challenges/${id}`).set(auth).expect(200)).body as ChallengeDetail;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication({ logger: false });
    setupApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    const make = async (s: string) => {
      const [row] = await prisma.$queryRaw<{ id: string }[]>`
        INSERT INTO gyms (id, name, slug, "addressText", location, "openingHours", facilities, status, "updatedAt")
        VALUES (gen_random_uuid(), 'Challenge Test Gym', ${s}, 'Accra', ST_SetSRID(ST_MakePoint(-10, 0), 4326)::geography, '{}', '{}', 'active', now()) RETURNING id`;
      return row!.id;
    };
    gymId = await make(slug);
    otherGymId = await make(`${slug}-b`);
  });

  afterAll(async () => {
    await prisma.checkIn.deleteMany({ where: { gymId: { in: [gymId, otherGymId] } } });
    await prisma.auditLog.deleteMany({ where: { actorId: { in: users } } });
    await prisma.gymStaff.deleteMany({ where: { userId: { in: users } } });
    await prisma.gym.deleteMany({ where: { id: { in: [gymId, otherGymId] } } });
    await prisma.session.deleteMany({ where: { userId: { in: users } } });
    await prisma.user.deleteMany({ where: { id: { in: users } } });
    await app.close();
  });

  it('owners add a challenge; people with no membership see it on the gym’s page and Home, and join', async () => {
    const owner = await staff('owner', 'owner');
    const desk = await staff('desk', 'front_desk');
    const rival = await staff('rival', 'owner', otherGymId);
    const input = { title: 'January 20', details: '', prize: 'A free month', goalDays: 20, startsOn: day(0), endsOn: day(29) };
    const path = `/v1/staff/gyms/${gymId}/challenges`;
    await http().post(path).set(desk.auth).send(input).expect(403);
    await http().post(path).set(rival.auth).send(input).expect(403);
    await http().post(path).set(owner.auth).send({ ...input, startsOn: day(-1) }).expect(400);
    await http().post(path).set(owner.auth).send({ ...input, goalDays: 31 }).expect(400);
    await http().post(path).set(owner.auth).send({ ...input, endsOn: day(-1) }).expect(400);
    const made = (await http().post(path).set(owner.auth).send(input).expect(201)).body;
    expect(made).toMatchObject({ title: 'January 20', details: null, phase: 'live', people: 0, finished: 0 });

    const ama = await user('ama');
    const onPage = (await http().get(`/v1/gyms/${slug}/challenges`).set(ama.auth).expect(200)).body as ChallengeList;
    expect(onPage).toMatchObject({ today: { trained: false, canUndo: false }, challenges: [{ id: made.id, joined: false, myDays: 0, gym: { slug } }] });
    await prisma.gymFollow.create({ data: { gymId, userId: ama.id } });
    expect(((await http().get('/v1/challenges').set(ama.auth).expect(200)).body as ChallengeList).challenges[0]).toMatchObject({ id: made.id, joined: false });
    expect((await join(ama.auth, made.id).expect(200)).body).toMatchObject({ challenge: { joined: true, people: 1 }, me: { place: 1, days: 0 } });
    await join(ama.auth, made.id).expect(200);
    expect((await detail(ama.auth, made.id)).challenge.people).toBe(1);

    // Under way: the words can change, the goal and prize can't.
    await http().patch(`${path}/${made.id}`).set(owner.auth).send({ ...input, goalDays: 10 }).expect(400);
    await http().patch(`${path}/${made.id}`).set(owner.auth).send({ ...input, prize: null }).expect(400);
    expect((await http().patch(`${path}/${made.id}`).set(owner.auth).send({ ...input, title: 'New year, 20 days' }).expect(200)).body.title).toBe('New year, 20 days');
    await http().patch(`/v1/staff/gyms/${otherGymId}/challenges/${made.id}`).set(rival.auth).send(input).expect(404);

    await http().post(path).set(owner.auth).send(input).expect(201);
    await http().post(path).set(owner.auth).send(input).expect(201);
    await http().post(path).set(owner.auth).send(input).expect(400);

    await http().delete(`${path}/${made.id}`).set(desk.auth).expect(403);
    await http().delete(`${path}/${made.id}`).set(owner.auth).expect(204);
    await http().get(`/v1/challenges/${made.id}`).set(ama.auth).expect(404);
  });

  it('counts each day once, however someone trained, and only days inside the challenge', async () => {
    const c = await challenge();
    const kofi = await user('kofi');
    const yaw = await user('yaw');
    const workout = await prisma.workout.findFirstOrThrow({ where: { isPublished: true } });
    await join(kofi.auth, c.id).expect(200);
    await join(yaw.auth, c.id).expect(200);
    const session = (offset: number) => ({ userId: kofi.id, workoutId: workout.id, completedAt: at(offset) });
    await prisma.workoutSession.createMany({ data: [session(-6), session(-5), session(-5), session(-3)] });
    await prisma.checkIn.createMany({ data: [{ gymId: otherGymId, userId: kofi.id, scannedById: kofi.id, result: 'ok', createdAt: at(-3) }, { gymId, userId: kofi.id, scannedById: kofi.id, result: 'expired', createdAt: at(-2) }] });
    expect((await detail(kofi.auth, c.id)).me).toMatchObject({ days: 2, place: 1 });

    expect((await http().put('/v1/me/trained-today').set(kofi.auth).expect(200)).body).toEqual({ trained: true, canUndo: true });
    await http().put('/v1/me/trained-today').set(kofi.auth).expect(200);
    expect((await detail(kofi.auth, c.id)).me?.days).toBe(3);
    expect((await http().delete('/v1/me/trained-today').set(kofi.auth).expect(200)).body).toEqual({ trained: false, canUndo: false });
    await http().put('/v1/me/trained-today').set(kofi.auth).expect(200);
    await prisma.workoutSession.create({ data: { userId: kofi.id, workoutId: workout.id } });
    const now = await detail(kofi.auth, c.id);
    expect(now).toMatchObject({ today: { trained: true, canUndo: false }, me: { days: 3 }, challenge: { myDays: 3 } });
    expect(now.leaders.map((l) => [l.person.id, l.place, l.days])).toEqual([[kofi.id, 1, 3], [yaw.id, 2, 0]]);
  });

  it('shows staff who is in it, and lets them take someone off for good', async () => {
    const c = await challenge({ goalDays: 1 });
    const manager = await staff('manager', 'manager');
    const [a, b] = [await user('esi'), await user('kwame')];
    for (const u of [a, b]) {
      await join(u.auth, c.id).expect(200);
      await http().put('/v1/me/trained-today').set(u.auth).expect(200);
    }
    const base = `/v1/staff/gyms/${gymId}/challenges`;
    expect((await http().get(`${base}/${c.id}/people`).set(manager.auth).expect(200)).body).toMatchObject([{ id: a.id, place: 1, days: 1, selfLogged: 1 }, { id: b.id, place: 1 }]);
    expect((await http().get(base).set(manager.auth).expect(200)).body.find((x: { id: string }) => x.id === c.id)).toMatchObject({ people: 2, finished: 2 });
    await http().delete(`${base}/${c.id}/people/${b.id}`).set(manager.auth).expect(204);
    await http().delete(`/v1/challenges/${c.id}/join`).set(b.auth).expect(200);
    await join(b.auth, c.id).expect(403);
    expect(await detail(b.auth, c.id)).toMatchObject({ me: null, challenge: { joined: false, people: 1, myDays: 0 } });
    await http().get(`${base}/${c.id}/people`).set(a.auth).expect(403);
  });

  it('hides people across a block, keeps results after the end, and takes no one in then', async () => {
    const c = await challenge({ endsOn: new Date(day(-1)), goalDays: 1 });
    const [a, b, late] = [await user('abena'), await user('fiifi'), await user('late')];
    await prisma.challengeEntry.createMany({ data: [{ challengeId: c.id, userId: a.id }, { challengeId: c.id, userId: b.id }] });
    await prisma.trainingDay.createMany({ data: [{ userId: b.id, day: new Date(day(-1)) }, { userId: a.id, day: new Date(day(0)) }] });
    await prisma.userBlock.create({ data: { blockerId: b.id, blockedId: a.id } });
    const seen = await detail(a.auth, c.id);
    expect(seen.leaders.map((l) => l.person.id)).toEqual([a.id]);
    // Their place still counts the hidden person, and training after the end doesn't count.
    expect(seen).toMatchObject({ me: { place: 2, days: 0 }, challenge: { phase: 'ended' } });
    await join(late.auth, c.id).expect(400);
    await http().get(`/v1/challenges/${c.id}`).expect(401);
  });
});
