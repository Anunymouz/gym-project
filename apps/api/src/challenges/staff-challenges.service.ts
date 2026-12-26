import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { accraToday, type ChallengeInput, MAX_OPEN_CHALLENGES, type StaffChallenge, type StaffChallengePerson } from '@bgym/shared';
import { AuditService } from '../audit/audit.service.js';
import type { Challenge } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { phaseOf, type Standing, standings, toDay, trainedDays } from './standings.js';

/** A gym's own challenges, for its owner and managers. */
@Injectable()
export class StaffChallengesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** Newest first, cancelled ones left out. */
  async list(gymId: string): Promise<StaffChallenge[]> {
    const rows = await this.prisma.challenge.findMany({ where: { gymId, cancelledAt: null }, orderBy: [{ startsOn: 'desc' }, { id: 'desc' }], take: 50 });
    return this.shape(rows);
  }

  async create(gymId: string, actorId: string, input: ChallengeInput): Promise<StaffChallenge> {
    const today = accraToday();
    if (input.startsOn < today) throw new BadRequestException('Start it today or later.');
    const row = await this.prisma.$transaction(async (tx) => {
      // One at a time per gym, so two people adding at once can't pass the limit.
      await tx.$queryRaw`SELECT id FROM gyms WHERE id = ${gymId}::uuid FOR UPDATE`;
      const open = await tx.challenge.count({ where: { gymId, cancelledAt: null, endsOn: { gte: new Date(today) } } });
      if (open >= MAX_OPEN_CHALLENGES) throw new BadRequestException(`You can have ${MAX_OPEN_CHALLENGES} challenges at a time. End one first.`);
      return tx.challenge.create({ data: { gymId, ...input, startsOn: new Date(input.startsOn), endsOn: new Date(input.endsOn) } });
    });
    await this.audit.record({ action: 'gym.challenge_created', actorId, targetType: 'challenge', targetId: row.id, metadata: { gymId, ...input } });
    return (await this.shape([row]))[0]!;
  }

  /** Once it has started, only the words can change: people joined for that goal, those dates and that prize. */
  async update(gymId: string, id: string, actorId: string, input: ChallengeInput): Promise<StaffChallenge> {
    const row = await this.find(gymId, id);
    const today = accraToday();
    if (phaseOf(row, today) === 'upcoming') {
      if (input.startsOn < today) throw new BadRequestException('Start it today or later.');
    } else if (input.goalDays !== row.goalDays || input.prize !== row.prize || input.startsOn !== toDay(row.startsOn) || input.endsOn !== toDay(row.endsOn)) {
      throw new BadRequestException('It has started, so only the name and details can change.');
    }
    const updated = await this.prisma.challenge.update({ where: { id }, data: { ...input, startsOn: new Date(input.startsOn), endsOn: new Date(input.endsOn) } });
    await this.audit.record({ action: 'gym.challenge_updated', actorId, targetType: 'challenge', targetId: id, metadata: { gymId, ...input } });
    return (await this.shape([updated]))[0]!;
  }

  /** Takes it out of the app. */
  async cancel(gymId: string, id: string, actorId: string): Promise<void> {
    await this.find(gymId, id);
    await this.prisma.challenge.update({ where: { id }, data: { cancelledAt: new Date() } });
    await this.audit.record({ action: 'gym.challenge_cancelled', actorId, targetType: 'challenge', targetId: id, metadata: { gymId } });
  }

  async people(gymId: string, id: string): Promise<StaffChallengePerson[]> {
    await this.find(gymId, id);
    const rows = await this.prisma.$queryRaw<Standing[]>`SELECT * FROM (${standings(id)}) s ORDER BY s.place, s."joinedAt", s."userId" LIMIT 200`;
    const users = await this.prisma.user.findMany({ where: { id: { in: rows.map((r) => r.userId) } }, select: { id: true, name: true } });
    const names = new Map(users.map((u) => [u.id, u.name]));
    return rows.map((r) => ({ id: r.userId, name: names.get(r.userId) ?? 'BGYM member', place: r.place, days: r.days, selfLogged: r.selfLogged }));
  }

  async remove(gymId: string, id: string, userId: string, actorId: string): Promise<void> {
    await this.find(gymId, id);
    const { count } = await this.prisma.challengeEntry.updateMany({ where: { challengeId: id, userId, removedAt: null }, data: { removedAt: new Date() } });
    if (count) await this.audit.record({ action: 'gym.challenge_person_removed', actorId, targetType: 'challenge', targetId: id, metadata: { gymId, userId } });
  }

  private async find(gymId: string, id: string): Promise<Challenge> {
    const row = await this.prisma.challenge.findFirst({ where: { id, gymId, cancelledAt: null } });
    if (!row) throw new NotFoundException('Challenge not found');
    return row;
  }

  private async shape(rows: Challenge[]): Promise<StaffChallenge[]> {
    const ids = rows.map((r) => r.id);
    const [people, finished] = await Promise.all([
      this.prisma.challengeEntry.groupBy({ by: ['challengeId'], where: { challengeId: { in: ids }, removedAt: null, user: { status: 'active' } }, _count: true }),
      this.prisma.$queryRaw<{ challengeId: string; finished: number }[]>`
        SELECT t."challengeId", count(*)::int AS finished
        FROM (SELECT "challengeId", "userId", count(*) AS days FROM (${trainedDays(ids)}) d GROUP BY 1, 2) t
        JOIN challenges c ON c.id = t."challengeId" WHERE t.days >= c."goalDays" GROUP BY 1`,
    ]);
    const today = accraToday();
    return rows.map((c) => ({
      id: c.id, title: c.title, details: c.details, prize: c.prize, goalDays: c.goalDays, startsOn: toDay(c.startsOn), endsOn: toDay(c.endsOn), phase: phaseOf(c, today),
      people: people.find((p) => p.challengeId === c.id)?._count ?? 0,
      finished: finished.find((f) => f.challengeId === c.id)?.finished ?? 0,
    }));
  }
}
