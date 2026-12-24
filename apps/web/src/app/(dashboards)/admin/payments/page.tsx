import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { CaretLeft, CaretRight } from '@phosphor-icons/react/ssr';
import { formatGhs, formatPercent, pesewas, type AdminPaymentsMonth, type FeeSettings } from '@bgym/shared';
import { PageSkeleton } from '@/components/dashboard-gate';
import { PageHeader } from '@/components/ui/page-header';
import { StatCard } from '@/components/ui/stat-card';
import { api } from '@/lib/api.server';
import { sectionTitle } from '@/lib/dashboards';

export const metadata: Metadata = { title: sectionTitle('admin', 'payments') };

const monthName = (key: string) => new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${key}-01T00:00:00Z`));
const shift = (key: string, by: number) => {
  const [y, m] = key.split('-').map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
};
const ghs = (p: number) => formatGhs(pesewas(p));

export default function Page({ searchParams }: PageProps<'/admin/payments'>) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Payments searchParams={searchParams} />
    </Suspense>
  );
}

async function Payments({ searchParams }: Pick<PageProps<'/admin/payments'>, 'searchParams'>) {
  const { month } = await searchParams;
  const valid = typeof month === 'string' && /^20\d{2}-(0[1-9]|1[0-2])$/.test(month);
  const [data, fees] = await Promise.all([api<AdminPaymentsMonth>(`/v1/admin/payments${valid ? `?month=${month}` : ''}`), api<FeeSettings>('/v1/admin/fees')]);
  const isLatest = data.month >= (data.months[0] ?? data.month);

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="Payments" subtitle={`Membership payments through BGYM, current fee ${formatPercent(fees.membershipBps)}`} />
      <nav aria-label="Month" className="flex items-center gap-2">
        <Link href={`/admin/payments?month=${shift(data.month, -1)}`} aria-label="Previous month" className="grid size-10 place-items-center rounded-control border border-line bg-surface hover:bg-soft"><CaretLeft size={18} weight="bold" aria-hidden /></Link>
        <h2 className="min-w-44 text-center text-2xl font-display" aria-live="polite">{monthName(data.month)}</h2>
        {isLatest ? (
          <span aria-hidden className="grid size-10 place-items-center rounded-control border border-line bg-surface opacity-40"><CaretRight size={18} weight="bold" /></span>
        ) : (
          <Link href={`/admin/payments?month=${shift(data.month, 1)}`} aria-label="Next month" className="grid size-10 place-items-center rounded-control border border-line bg-surface hover:bg-soft"><CaretRight size={18} weight="bold" aria-hidden /></Link>
        )}
      </nav>

      <section aria-label="Totals" className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard label="BGYM earned" value={ghs(data.totals.feePesewas)} note="Fees, paid into BGYM’s Paystack account" />
        <StatCard label="Members paid" value={ghs(data.totals.grossPesewas)} note={`${data.totals.payments} payments`} />
        <StatCard label="Paid to gyms" value={ghs(data.totals.gymsPesewas)} note="Before Paystack’s fee" />
        <StatCard label="Gyms with sales" value={String(data.byGym.length)} note={monthName(data.month)} />
      </section>

      {data.byGym.length === 0 ? (
        <div className="flex flex-col items-start border-t border-line py-10">
          <p className="font-display text-2xl">No payments in {monthName(data.month)}</p>
        </div>
      ) : (
        <section aria-labelledby="by-gym" className="relative overflow-x-auto border-t border-line">
          <h2 id="by-gym" className="pt-5 font-display text-2xl">By gym</h2>
          <table className="mt-2 w-full min-w-[720px] text-left text-sm">
            <thead className="text-mute">
              <tr className="border-b border-line">
                {['Gym', 'Fee rate', 'Payments', 'Members paid', 'BGYM earned', 'Gym receives'].map((h, i) => (
                  <th key={h} scope="col" className={`px-5 py-3 font-semibold whitespace-nowrap ${i >= 2 ? 'text-right' : ''}`}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.byGym.map((g) => (
                <tr key={g.gymId} className="border-b border-line last:border-0">
                  <td className="px-5 py-3 font-semibold"><Link href={`/admin/gyms/${g.gymId}?tab=revenue&month=${data.month}`} className="hover:underline">{g.gym}</Link></td>
                  <td className="px-5 py-3 whitespace-nowrap">{formatPercent(g.feeBps ?? fees.membershipBps)}{g.feeBps !== null && <span className="text-mute">, special</span>}</td>
                  <td className="px-5 py-3 text-right tabular-nums">{g.payments}</td>
                  <td className="px-5 py-3 text-right tabular-nums">{ghs(g.grossPesewas)}</td>
                  <td className="px-5 py-3 text-right font-bold text-flare-text tabular-nums">{ghs(g.feePesewas)}</td>
                  <td className="px-5 py-3 text-right tabular-nums">{ghs(g.grossPesewas - g.feePesewas)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      <p className="text-sm text-mute">Fee rate shows today’s rate; each payment keeps the fee it was charged when it was made.</p>
    </div>
  );
}
