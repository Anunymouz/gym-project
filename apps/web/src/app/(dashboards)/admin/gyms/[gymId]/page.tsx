import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { ArrowLeft } from '@phosphor-icons/react/ssr';
import { formatGhs, pesewas, type AdminGym, type FeeSettings, type GymOverview, type GymTeam, type GymTrainers, type ReceivedReviews } from '@bgym/shared';
import { AdminGymDecision, AdminGymDetails, gymStatus } from '@/components/admin/admin-gym-card';
import { PageSkeleton } from '@/components/dashboard-gate';
import { GymMembers } from '@/components/gym/gym-members';
import { GymPlans } from '@/components/gym/gym-plans';
import { GymRevenue } from '@/components/gym/gym-revenue';
import { TeamManager } from '@/components/gym/team-manager';
import { TrainersManager } from '@/components/gym/trainers-manager';
import { ReviewsInbox } from '@/components/reviews/reviews-inbox';
import { Badge } from '@/components/ui/badge';
import { CheckInsChart } from '@/components/ui/check-ins-chart';
import { StatCard } from '@/components/ui/stat-card';
import { Tabs } from '@/components/ui/tabs';
import { api, ApiError } from '@/lib/api.server';

export const metadata: Metadata = { title: 'Gym, BGYM admin' };

const tabs = [
  { id: 'overview', label: 'Overview' },
  { id: 'members', label: 'Members' },
  { id: 'plans', label: 'Plans' },
  { id: 'trainers', label: 'Trainers' },
  { id: 'revenue', label: 'Revenue' },
  { id: 'reviews', label: 'Reviews' },
  { id: 'staff', label: 'Staff' },
] as const;
type Tab = (typeof tabs)[number]['id'];
type Search = Record<string, string | string[] | undefined>;

/** One gym, as its owner sees it, for the BGYM team: everything to read, only the team's own decisions to make. */
export default function Page({ params, searchParams }: PageProps<'/admin/gyms/[gymId]'>) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Gym params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Gym({ params, searchParams }: PageProps<'/admin/gyms/[gymId]'>) {
  const [{ gymId }, search] = await Promise.all([params, searchParams]);
  const back = <Link href="/admin/gyms" className="inline-flex items-center gap-1.5 self-start text-sm font-bold text-mute hover:text-flare-text"><ArrowLeft size={16} aria-hidden /> Gyms</Link>;

  const gym = await api<AdminGym>(`/v1/admin/gyms/${encodeURIComponent(gymId)}`).catch((err: unknown) => {
    if (err instanceof ApiError && (err.status === 404 || err.status === 400)) return null;
    throw err;
  });
  if (!gym) {
    return (
      <div className="flex flex-col gap-5">
        {back}
        <h1 className="font-display text-4xl">We can’t find that gym</h1>
      </div>
    );
  }

  const tab: Tab = tabs.find((t) => t.id === search.tab)?.id ?? 'overview';
  const href = (id: Tab) => (id === 'overview' ? `/admin/gyms/${gym.id}` : `/admin/gyms/${gym.id}?tab=${id}`);

  return (
    <div className="flex flex-col gap-5">
      {back}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="font-display text-4xl text-balance sm:text-5xl">{gym.name}</h1>
          <p className="mt-1.5 flex flex-wrap items-center gap-2 text-mute">{gym.addressText} <Badge tone={gymStatus[gym.status].tone}>{gymStatus[gym.status].label}</Badge></p>
        </div>
        <AdminGymDecision gym={gym} />
      </div>
      <Tabs label="About this gym" items={tabs.map((t) => ({ href: href(t.id), label: t.label }))} current={href(tab)} />
      <Suspense key={JSON.stringify(search)} fallback={<PageSkeleton />}>
        <Section tab={tab} gym={gym} search={search} />
      </Suspense>
    </div>
  );
}

async function Section({ tab, gym, search }: { tab: Tab; gym: AdminGym; search: Search }) {
  const path = `/v1/staff/gyms/${gym.id}`;
  switch (tab) {
    case 'overview':
      return <Overview gym={gym} />;
    case 'members':
      return <GymMembers admin gym={gym} searchParams={search} />;
    case 'plans':
      return <GymPlans gym={{ id: gym.id, name: gym.name, role: null }} />;
    case 'revenue':
      return <GymRevenue admin gym={gym} searchParams={search} />;
    case 'trainers':
      return <TrainersManager initial={await api<GymTrainers>(`${path}/trainers`)} canManage={false} />;
    case 'reviews':
      return <ReviewsInbox source={{ kind: 'gym', gymId: gym.id }} initial={await api<ReceivedReviews>(`${path}/reviews`)} canReply={false} replyLabel="The gym’s reply" />;
    case 'staff':
      return <TeamManager initial={await api<GymTeam>(`${path}/team`)} myRole={null} />;
  }
}

async function Overview({ gym }: { gym: AdminGym }) {
  const [data, fees] = await Promise.all([api<GymOverview>(`/v1/staff/gyms/${gym.id}/overview`), api<FeeSettings>('/v1/admin/fees')]);
  return (
    <div className="flex flex-col gap-8">
      <section aria-label="Key figures" className="grid grid-cols-2 gap-x-3 gap-y-6 pt-2 sm:gap-x-4 xl:grid-cols-4">
        <StatCard label="Active members" value={String(data.activeMembers)} note="Paid and current" />
        <StatCard label="New this month" value={String(data.newThisMonth)} note="First membership here" />
        <StatCard label="Expiring in 7 days" value={String(data.expiringIn7Days)} note="Not renewed yet" />
        <StatCard label="Gym’s share" value={formatGhs(pesewas(data.revenueThisMonthPesewas ?? 0))} note="This month, after BGYM’s fee" />
      </section>
      <CheckInsChart days={data.checkInsByDay} />
      <section aria-labelledby="details-title" className="border-t border-line pt-5">
        <h2 id="details-title" className="font-display text-2xl">Details</h2>
        <AdminGymDetails gym={gym} defaultFeeBps={fees.membershipBps} />
      </section>
    </div>
  );
}
