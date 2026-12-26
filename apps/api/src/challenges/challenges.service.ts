import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { accraToday, type ChallengeCard, type ChallengeDetail, type ChallengeLeader, type ChallengeList, type TrainedToday } from '@bgym/shared';
import { CommunityAccessService, type Viewer } from '../feed/community-access.service.js';
import { personSelect } from '../feed/people.service.js';
import { Prisma } from '../generated/prisma/client.js';
import { StorageService } from '../media/storage.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { phaseOf, type Standing, standings, toDay, trainedDays } from './standings.js';

const DAY = 86_400_000;
/** A finished challenge stays this long, so people see how it ended. */
const RESULTS_DAYS = 7;
const HOME_LIMIT = 8;
const LEADERS = 50;
const cardInclude = { gym: { select: { id: true, name: true, slug: true, coverUrl: true } } } as const;
type Row = Prisma.ChallengeGetPayload<{ include: typeof cardInclude }>;

/** Gym challenges for members. Anyone signed in can join one, with or without a membership at the gym. */
@Injectable()
export class ChallengesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly access: CommunityAccessService,
  ) {}

  /** For Home: the ones you're in, then ones you can join, your gyms' first. */
  async home(viewer: Viewer): Promise<ChallengeList> {
    const today = new Date(accraToday());
    const a = await this.access.audience(viewer);
    const live = { cancelledAt: null, gym: { status: 'active' as const } };
    const [mine, mineOpen, others] = await Promise.all([
      this.prisma.challenge.findMany({ where: { ...live, endsOn: { gte: new Date(today.getTime() - RESULTS_DAYS * DAY) }, entries: { some: { userId: viewer.userId, removedAt: null } } }, include: cardInclude, orderBy: [{ endsOn: 'asc' }, { id: 'asc' }], take: HOME_LIMIT }),
      ...[{ in: this.access.communityGyms(a) }, { notIn: this.access.communityGyms(a) }].map((gymId) =>
        this.prisma.challenge.findMany({ where: { ...live, gymId, endsOn: { gte: today }, entries: { none: { userId: viewer.userId } } }, include: cardInclude, orderBy: [{ startsOn: 'asc' }, { id: 'asc' }], take: HOME_LIMIT }),
      ),
    ]);
    // Running ones first, so the results of an ended one don't push today's button out of sight.
    const running = mine.filter((c) => c.endsOn >= today);
    const ended = mine.filter((c) => c.endsOn < today);
    return this.list(viewer.userId, [...running, ...(mineOpen ?? []), ...(others ?? []), ...ended].slice(0, HOME_LIMIT));
  }

  /** A gym's challenges: running, coming up, and just finished. */
  async ofGym(viewer: Viewer, slug: string): Promise<ChallengeList> {
    const since = new Date(new Date(accraToday()).getTime() - RESULTS_DAYS * DAY);
    const rows = await this.prisma.challenge.findMany({ where: { cancelledAt: null, gym: { slug, status: 'active' }, endsOn: { gte: since } }, include: cardInclude, orderBy: [{ endsOn: 'desc' }, { id: 'asc' }], take: HOME_LIMIT });
    const order = { live: 0, upcoming: 1, ended: 2 };
    const today = accraToday();
    return this.list(viewer.userId, rows.sort((x, y) => order[phaseOf(x, today)] - order[phaseOf(y, today)]));
  }

  async one(viewer: Viewer, id: string): Promise<ChallengeDetail> {
    const row = await this.find(id);
    const [{ hidden }, { today, challenges }, all] = await Promise.all([
      this.access.audience(viewer),
      this.list(viewer.userId, [row]),
      this.prisma.$queryRaw<Standing[]>`
        SELECT * FROM (SELECT s.*, row_number() OVER (ORDER BY s.place, s."joinedAt", s."userId") AS n FROM (${standings(id)}) s) t
        WHERE t.n <= ${LEADERS} OR t."userId" = ${viewer.userId}::uuid ORDER BY t.n`,
    ]);
    const shown = all.filter((s) => !hidden.has(s.userId));
    const ids = shown.map((s) => s.userId);
    const [people, follows, requests] = await Promise.all([
      this.prisma.user.findMany({ where: { id: { in: ids } }, select: personSelect }),
      this.prisma.follow.findMany({ where: { followerId: viewer.userId, followedId: { in: ids } }, select: { followedId: true } }),
      this.prisma.followRequest.findMany({ where: { followerId: viewer.userId, followedId: { in: ids } }, select: { followedId: true } }),
    ]);
    const byId = new Map(people.map((p) => [p.id, p]));
    const followed = new Set(follows.map((f) => f.followedId));
    const requested = new Set(requests.map((r) => r.followedId));
    const leaders = shown.map((s): ChallengeLeader => {
      const p = byId.get(s.userId);
      return {
        place: s.place,
        days: s.days,
        person: { id: s.userId, name: p?.name ?? 'BGYM member', avatarUrl: this.storage.avatarUrl(p?.avatarThumbKey ?? null), followedByMe: followed.has(s.userId), requestedByMe: requested.has(s.userId), mine: s.userId === viewer.userId },
      };
    });
    return { today, challenge: challenges[0]!, leaders: leaders.slice(0, LEADERS), me: leaders.find((l) => l.person.mine) ?? null };
  }

  async join(viewer: Viewer, id: string): Promise<ChallengeDetail> {
    const row = await this.find(id);
    if (phaseOf(row, accraToday()) === 'ended') throw new BadRequestException('This challenge has ended.');
    const key = { challengeId: id, userId: viewer.userId };
    await this.prisma.challengeEntry.createMany({ data: [key], skipDuplicates: true });
    const entry = await this.prisma.challengeEntry.findUnique({ where: { challengeId_userId: key }, select: { removedAt: true } });
    if (entry?.removedAt) throw new ForbiddenException('The gym took you off this challenge. Talk to them if that’s a mistake.');
    return this.one(viewer, id);
  }

  async leave(viewer: Viewer, id: string): Promise<ChallengeDetail> {
    // A removed entry stays, so leaving isn't a way back in.
    await this.prisma.challengeEntry.deleteMany({ where: { challengeId: id, userId: viewer.userId, removedAt: null } });
    return this.one(viewer, id);
  }

  /** "I trained today". Only today: yesterday can't be filled in later. */
  async logToday(userId: string, on: boolean): Promise<TrainedToday> {
    const key = { userId, day: new Date(accraToday()) };
    if (on) await this.prisma.trainingDay.createMany({ data: [key], skipDuplicates: true });
    else await this.prisma.trainingDay.deleteMany({ where: key });
    return this.today(userId);
  }

  private async today(userId: string): Promise<TrainedToday> {
    const start = new Date(accraToday());
    const [logged, workout, checkIn] = await Promise.all([
      this.prisma.trainingDay.findUnique({ where: { userId_day: { userId, day: start } }, select: { day: true } }),
      this.prisma.workoutSession.findFirst({ where: { userId, completedAt: { gte: start } }, select: { id: true } }),
      this.prisma.checkIn.findFirst({ where: { userId, result: 'ok', createdAt: { gte: start } }, select: { id: true } }),
    ]);
    const proven = !!workout || !!checkIn;
    return { trained: proven || !!logged, canUndo: !!logged && !proven };
  }

  private async list(userId: string, rows: Row[]): Promise<ChallengeList> {
    const ids = rows.map((r) => r.id);
    const [today, people, entries, days] = await Promise.all([
      this.today(userId),
      this.prisma.challengeEntry.groupBy({ by: ['challengeId'], where: { challengeId: { in: ids }, removedAt: null, user: { status: 'active' } }, _count: true }),
      this.prisma.challengeEntry.findMany({ where: { challengeId: { in: ids }, userId, removedAt: null }, select: { challengeId: true } }),
      this.prisma.$queryRaw<{ challengeId: string; days: number }[]>`SELECT "challengeId", count(*)::int AS days FROM (${trainedDays(ids, userId)}) d GROUP BY 1`,
    ]);
    const now = accraToday();
    const joined = new Set(entries.map((e) => e.challengeId));
    return {
      today,
      challenges: rows.map((c): ChallengeCard => ({
        id: c.id, gym: c.gym, title: c.title, details: c.details, prize: c.prize, goalDays: c.goalDays, startsOn: toDay(c.startsOn), endsOn: toDay(c.endsOn), phase: phaseOf(c, now),
        people: people.find((p) => p.challengeId === c.id)?._count ?? 0,
        joined: joined.has(c.id),
        myDays: days.find((d) => d.challengeId === c.id)?.days ?? 0,
      })),
    };
  }

  private async find(id: string): Promise<Row> {
    const row = await this.prisma.challenge.findFirst({ where: { id, cancelledAt: null, gym: { status: 'active' } }, include: cardInclude });
    if (!row) throw new NotFoundException('This challenge is no longer there.');
    return row;
  }
}
