import type { Metadata } from 'next';
import { Suspense } from 'react';
import type { ReceivedReviews } from '@bgym/shared';
import { PageSkeleton } from '@/components/dashboard-gate';
import { ReviewsInbox } from '@/components/reviews/reviews-inbox';
import { PageHeader } from '@/components/ui/page-header';
import { api } from '@/lib/api.server';
import { sectionTitle } from '@/lib/dashboards';
import { canManagePlans, getCurrentGym } from '@/lib/session.server';

export const metadata: Metadata = { title: sectionTitle('gym', 'reviews') };

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Reviews />
    </Suspense>
  );
}

async function Reviews() {
  const gym = await getCurrentGym();
  if (!gym) return null;
  const data = await api<ReceivedReviews>(`/v1/staff/gyms/${gym.id}/reviews`);
  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="Reviews" subtitle={data.unanswered ? `${data.unanswered} without a reply yet` : `What members say about ${gym.name}.`} />
      <ReviewsInbox key={gym.id} source={{ kind: 'gym', gymId: gym.id }} initial={data} canReply={canManagePlans(gym)} />
    </div>
  );
}
