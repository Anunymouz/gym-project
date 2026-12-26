import { accraToday, type ChallengeCard, daysBetween } from '@bgym/shared';

const date = (day: string) => new Date(day).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
export const challengeDates = (c: ChallengeCard) => `${date(c.startsOn)} to ${date(c.endsOn)}`;

/** "12 days left", "Starts 4 Jan", "Ended 31 Jan". */
export function challengeTime(c: ChallengeCard): string {
  if (c.phase === 'upcoming') return `Starts ${date(c.startsOn)}`;
  if (c.phase === 'ended') return `Ended ${date(c.endsOn)}`;
  const left = daysBetween(accraToday(), c.endsOn) + 1; // today counts
  return left === 1 ? 'Last day' : `${left} days left`;
}
export const goalText = (c: ChallengeCard) => `Train ${c.goalDays} ${c.goalDays === 1 ? 'day' : 'days'}`;
export const peopleText = (n: number) => (n === 0 ? 'Be the first to join' : `${n} ${n === 1 ? 'person' : 'people'} in`);
