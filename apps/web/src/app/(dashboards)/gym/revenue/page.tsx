import type { Metadata } from 'next';
import { Suspense } from 'react';
import { PageSkeleton } from '@/components/dashboard-gate';
import { GymRevenue } from '@/components/gym/gym-revenue';
import { PageHeader } from '@/components/ui/page-header';
import { sectionTitle } from '@/lib/dashboards';
import { canManagePlans, getCurrentGym } from '@/lib/session.server';

export const metadata: Metadata = { title: sectionTitle('gym', 'revenue') };

export default function Page({ searchParams }: PageProps<'/gym/revenue'>) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Revenue searchParams={searchParams} />
    </Suspense>
  );
}

async function Revenue({ searchParams }: Pick<PageProps<'/gym/revenue'>, 'searchParams'>) {
  const gym = await getCurrentGym();
  if (!gym) return null;
  if (!canManagePlans(gym)) {
    return (
      <div className="flex flex-col gap-5">
        <PageHeader title="Revenue" subtitle={gym.name} />
        <div className="flex flex-col items-start border-t border-line py-10">
          <p className="font-display text-2xl">Only owners and managers can see revenue</p>
        </div>
      </div>
    );
  }

  return <GymRevenue gym={gym} searchParams={await searchParams} />;
}
