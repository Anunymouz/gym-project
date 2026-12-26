import type { Metadata } from 'next';
import { Suspense } from 'react';
import { accraToday, type StaffChallenge } from '@bgym/shared';
import { PageSkeleton } from '@/components/dashboard-gate';
import { ChallengeEditor } from '@/components/gym/challenge-editor';
import { ChallengesManager } from '@/components/gym/challenges-manager';
import { PageHeader } from '@/components/ui/page-header';
import { api } from '@/lib/api.server';
import { sectionTitle } from '@/lib/dashboards';
import { requestTime } from '@/lib/format';
import { canManagePlans, getCurrentGym } from '@/lib/session.server';

export const metadata: Metadata = { title: sectionTitle('gym', 'challenges') };

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Challenges />
    </Suspense>
  );
}

async function Challenges() {
  const gym = await getCurrentGym();
  if (!gym) return null;
  const challenges = await api<StaffChallenge[]>(`/v1/staff/gyms/${gym.id}/challenges`);
  const manage = canManagePlans(gym);
  const today = accraToday(requestTime());
  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Challenges"
        subtitle="Get people training for a goal, with a leaderboard in the app. Anyone on BGYM can join, even without a membership."
        actions={manage ? <ChallengeEditor today={today} /> : undefined}
      />
      <ChallengesManager challenges={challenges} manage={manage} today={today} />
    </div>
  );
}
