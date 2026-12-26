import type { ChallengePhase } from '@bgym/shared';
import { Prisma } from '../generated/prisma/client.js';

export const toDay = (d: Date) => d.toISOString().slice(0, 10);

export function phaseOf(c: { startsOn: Date; endsOn: Date }, today: string): ChallengePhase {
  return toDay(c.startsOn) > today ? 'upcoming' : toDay(c.endsOn) < today ? 'ended' : 'live';
}

/**
 * Every day each person in these challenges trained while it ran, once per day however they trained:
 * a guided workout, a check-in at any gym, or saying so themselves ("proven" is false when that's all
 * there is). Days are Accra days (UTC). People the gym removed, and closed accounts, are left out.
 */
export const trainedDays = (challengeIds: string[], userId?: string) => Prisma.sql`
  SELECT e."challengeId", e."userId", d.day, bool_or(d.proven) AS proven
  FROM challenge_entries e
  JOIN challenges c ON c.id = e."challengeId"
  JOIN users u ON u.id = e."userId" AND u.status = 'active'
  JOIN LATERAL (
    SELECT t.day, false AS proven FROM training_days t WHERE t."userId" = e."userId" AND t.day BETWEEN c."startsOn" AND c."endsOn"
    UNION ALL
    SELECT (w."completedAt" AT TIME ZONE 'UTC')::date, true FROM workout_sessions w
      WHERE w."userId" = e."userId" AND w."completedAt" >= c."startsOn"::timestamp AT TIME ZONE 'UTC' AND w."completedAt" < (c."endsOn" + 1)::timestamp AT TIME ZONE 'UTC'
    UNION ALL
    SELECT (k."createdAt" AT TIME ZONE 'UTC')::date, true FROM check_ins k
      WHERE k."userId" = e."userId" AND k.result = 'ok' AND k."createdAt" >= c."startsOn"::timestamp AT TIME ZONE 'UTC' AND k."createdAt" < (c."endsOn" + 1)::timestamp AT TIME ZONE 'UTC'
  ) d ON true
  WHERE e."challengeId" = ANY(${challengeIds}::uuid[]) AND e."removedAt" IS NULL ${userId ? Prisma.sql`AND e."userId" = ${userId}::uuid` : Prisma.empty}
  GROUP BY 1, 2, 3`;

/** Everyone in one challenge with their days and place; the same number of days is the same place. */
export const standings = (challengeId: string) => Prisma.sql`
  SELECT e."userId", count(d.day)::int AS days, count(d.day) FILTER (WHERE NOT d.proven)::int AS "selfLogged",
         rank() OVER (ORDER BY count(d.day) DESC)::int AS place, e."joinedAt"
  FROM challenge_entries e
  JOIN users u ON u.id = e."userId" AND u.status = 'active'
  LEFT JOIN (${trainedDays([challengeId])}) d ON d."userId" = e."userId"
  WHERE e."challengeId" = ${challengeId}::uuid AND e."removedAt" IS NULL
  GROUP BY e."userId", e."joinedAt"`;

export interface Standing {
  userId: string;
  days: number;
  selfLogged: number;
  place: number;
}
