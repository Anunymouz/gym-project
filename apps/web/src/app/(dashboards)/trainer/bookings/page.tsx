import type { Metadata } from 'next';
import { Suspense } from 'react';
import type { TrainerBooking } from '@bgym/shared';
import { PageSkeleton } from '@/components/dashboard-gate';
import { BookingRow } from '@/components/trainer/booking-row';
import { Tabs } from '@/components/ui/tabs';
import { PageHeader } from '@/components/ui/page-header';
import { api } from '@/lib/api.server';
import { sectionTitle } from '@/lib/dashboards';
import { requestTime } from '@/lib/format';

export const metadata: Metadata = { title: sectionTitle('trainer', 'bookings') };

export default function Page({ searchParams }: PageProps<'/trainer/bookings'>) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Bookings searchParams={searchParams} />
    </Suspense>
  );
}

async function Bookings({ searchParams }: Pick<PageProps<'/trainer/bookings'>, 'searchParams'>) {
  const scope = (await searchParams).scope === 'past' ? 'past' : 'upcoming';
  const bookings = await api<TrainerBooking[]>(`/v1/trainer/bookings?scope=${scope}`);
  const now = requestTime();
  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="Bookings" subtitle="Mark sessions completed or as no-shows once they’ve started. Cancelling refunds your client." />
      <Tabs label="Bookings" items={[{ href: '/trainer/bookings', label: 'Upcoming' }, { href: '/trainer/bookings?scope=past', label: 'Past & cancelled' }]} current={scope === 'past' ? '/trainer/bookings?scope=past' : '/trainer/bookings'} />
      {bookings.length === 0 ? (
        <p className="py-2 text-mute">{scope === 'upcoming' ? 'No upcoming sessions.' : 'Nothing here yet.'}</p>
      ) : (
        <ul className="flex flex-col gap-4">{bookings.map((b) => <BookingRow key={b.id} booking={b} showDay now={now} />)}</ul>
      )}
    </div>
  );
}
