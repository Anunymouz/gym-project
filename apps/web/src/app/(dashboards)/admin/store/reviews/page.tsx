import type { Metadata } from 'next';
import { Suspense } from 'react';
import type { ReceivedReviews } from '@bgym/shared';
import { StoreTabs } from '@/components/admin/store-tabs';
import { PageSkeleton } from '@/components/dashboard-gate';
import { ReviewsInbox } from '@/components/reviews/reviews-inbox';
import { PageHeader } from '@/components/ui/page-header';
import { api } from '@/lib/api.server';

export const metadata: Metadata = { title: 'Store reviews · Admin' };

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Reviews />
    </Suspense>
  );
}

async function Reviews() {
  const data = await api<ReceivedReviews>('/v1/admin/store/own/reviews');
  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="Store & partners" subtitle="What buyers say about BGYM’s own products. Partners answer theirs." />
      <StoreTabs current="/admin/store/reviews" />
      <ReviewsInbox source={{ kind: 'own' }} initial={data} canReply />
    </div>
  );
}
