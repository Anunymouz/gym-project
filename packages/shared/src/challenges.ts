import { z } from 'zod';
import type { PersonListItem, PostGym } from './posts.js';

/** A gym's challenge: train on so many days between two dates, both included (Accra time = UTC). */
export const MAX_CHALLENGE_DAYS = 92;
export const MAX_CHALLENGE_GOAL = 60;
/** Challenges a gym can have running or coming up at once. */
export const MAX_OPEN_CHALLENGES = 3;

const DAY_MS = 86_400_000;
/** Today's calendar day in Accra, e.g. "2027-01-04". */
export const accraToday = (now = Date.now()) => new Date(now).toISOString().slice(0, 10);
/** Days from one calendar day to another: 0 on the same day. */
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);

const optionalText = (max: number) => z.string().trim().max(max, `Use ${max} characters or fewer`).transform((v) => v || null).nullable().default(null);

export const challengeSchema = z
  .object({
    title: z.string().trim().min(3, 'Give it a name').max(60, 'Use 60 characters or fewer'),
    details: optionalText(400),
    prize: optionalText(120),
    goalDays: z.coerce.number('Enter a number of days').int('Use a whole number').min(1, 'At least 1 day').max(MAX_CHALLENGE_GOAL, `Up to ${MAX_CHALLENGE_GOAL} days`),
    startsOn: z.iso.date('Choose a start date'),
    endsOn: z.iso.date('Choose an end date'),
  })
  .superRefine((c, ctx) => {
    const length = daysBetween(c.startsOn, c.endsOn) + 1;
    if (length < 1) ctx.addIssue({ code: 'custom', path: ['endsOn'], message: 'The end date is before the start date' });
    else if (length > MAX_CHALLENGE_DAYS) ctx.addIssue({ code: 'custom', path: ['endsOn'], message: `A challenge can last up to ${MAX_CHALLENGE_DAYS} days` });
    else if (c.goalDays > length) ctx.addIssue({ code: 'custom', path: ['goalDays'], message: `There are only ${length} ${length === 1 ? 'day' : 'days'} between those dates` });
  });
export type ChallengeInput = z.output<typeof challengeSchema>;

export type ChallengePhase = 'upcoming' | 'live' | 'ended';

export interface ChallengeCard {
  id: string;
  gym: PostGym;
  title: string;
  details: string | null;
  prize: string | null;
  goalDays: number;
  startsOn: string;
  endsOn: string;
  phase: ChallengePhase;
  /** How many people are in it. */
  people: number;
  joined: boolean;
  /** Days you've trained since it started (0 until you join). */
  myDays: number;
}
/** Whether you've trained today: a guided workout, a gym check-in, or saying so yourself. */
export interface TrainedToday {
  trained: boolean;
  /** You said so yourself and nothing else shows it, so you can take it back. */
  canUndo: boolean;
}
export interface ChallengeList {
  today: TrainedToday;
  challenges: ChallengeCard[];
}
export interface ChallengeLeader {
  /** People with the same number of days share a place. */
  place: number;
  days: number;
  person: PersonListItem;
}
export interface ChallengeDetail {
  today: TrainedToday;
  challenge: ChallengeCard;
  /** The first people, best first. */
  leaders: ChallengeLeader[];
  /** Your own place, if you're in it. */
  me: ChallengeLeader | null;
}

export interface StaffChallenge {
  id: string;
  title: string;
  details: string | null;
  prize: string | null;
  goalDays: number;
  startsOn: string;
  endsOn: string;
  phase: ChallengePhase;
  people: number;
  /** How many reached the goal. */
  finished: number;
}
export interface StaffChallengePerson {
  id: string;
  name: string;
  place: number;
  days: number;
  /** Days they only said they trained, with no workout or check-in to show for it. */
  selfLogged: number;
}
