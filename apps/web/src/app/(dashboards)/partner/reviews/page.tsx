import type { Metadata } from 'next';
import { Suspense } from 'react';
import type { ReceivedReviews } from '@bgym/shared';
import { PageSkeleton } from '@/components/dashboard-gate';
import { ReviewsInbox } from '@/components/reviews/reviews-inbox';
import { PageHeader } from '@/components/ui/page-header';
import { api } from '@/lib/api.server';
import { sectionTitle } from '@/lib/dashboards';

export const metadata: Metadata = { title: sectionTitle('partner', 'reviews') };

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Reviews />
    </Suspense>
  );
}

async function Reviews() {
  const data = await api<ReceivedReviews>('/v1/partner/reviews');
  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="Reviews" subtitle={data.unanswered ? `${data.unanswered} without a reply yet` : 'What buyers say about your products.'} />
      <ReviewsInbox source={{ kind: 'partner' }} initial={data} canReply />
    </div>
  );
}
