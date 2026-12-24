import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { CaretRight } from '@phosphor-icons/react/ssr';
import { formatGhs, pesewas, type AdminOverview, type AdminPaymentType } from '@bgym/shared';
import { PageSkeleton } from '@/components/dashboard-gate';
import { PageHeader } from '@/components/ui/page-header';
import { StatCard } from '@/components/ui/stat-card';
import { api } from '@/lib/api.server';
import { sectionTitle } from '@/lib/dashboards';
import { formatDateTime, greeting, requestTime, weekday } from '@/lib/format';
import { getMe } from '@/lib/session.server';

export const metadata: Metadata = { title: sectionTitle('admin', '') };

const ghs = (p: number) => formatGhs(pesewas(p));
const paidFor: Record<AdminPaymentType, string> = { membership: 'Membership', trainer_session: 'Trainer session', trainer_package: 'Trainer package', store_order: 'Store order' };

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Overview />
    </Suspense>
  );
}

async function Overview() {
  const [me, data] = await Promise.all([getMe(), api<AdminOverview>('/v1/admin/overview')]);
  const { waiting, people, money } = data;
  const firstName = me.name?.split(' ')[0];
  const todo = [
    { href: '/admin/approvals', count: waiting.gyms, one: 'gym to approve', many: 'gyms to approve' },
    { href: '/admin/store', count: waiting.products, one: 'store product to check', many: 'store products to check' },
    { href: '/admin/reports', count: waiting.reports, one: 'report from a member', many: 'reports from members' },
    { href: '/admin/store/orders', count: waiting.orders, one: 'BGYM Store order to send', many: 'BGYM Store orders to send' },
  ].filter((t) => t.count > 0);
  const areas = [
    { label: 'Memberships', ...money.memberships },
    { label: 'Trainers', ...money.trainers },
    { label: 'Store', ...money.store },
  ];
  const paid = areas.reduce((t, a) => t + a.paidPesewas, 0);
  const share = areas.reduce((t, a) => t + a.bgymPesewas, 0);
  const payments = areas.reduce((t, a) => t + a.payments, 0);
  const peak = Math.max(1, ...data.checkInsByDay.map((c) => c.count));
  const weekTotal = data.checkInsByDay.reduce((t, c) => t + c.count, 0);

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title={`${greeting(new Date(requestTime()))}${firstName ? `, ${firstName}` : ''}`} subtitle="Every gym, trainer and store on BGYM" />

      <section aria-labelledby="todo-title" className="border-t border-line pt-5">
        <h2 id="todo-title" className="font-display text-2xl">Waiting for you</h2>
        {todo.length === 0 ? (
          <p className="mt-1 text-mute">Nothing right now. New gyms, products and reports show up here.</p>
        ) : (
          <ul className="mt-2 divide-y divide-line">
            {todo.map((t) => (
              <li key={t.href}>
                <Link href={t.href} className="group flex items-center gap-4 py-3">
                  <span className="min-w-10 font-display text-4xl text-flare-text tabular-nums">{t.count}</span>
                  <span className="flex-1 font-semibold group-hover:underline">{t.count === 1 ? t.one : t.many}</span>
                  <CaretRight size={18} weight="bold" className="text-mute" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-label="Key figures" className="grid grid-cols-2 gap-x-3 gap-y-6 sm:gap-x-4 xl:grid-cols-4">
        <StatCard label="People" value={people.total.toLocaleString('en-GB')} note={`${people.withMembership} in a gym now, ${people.newThisMonth} new this month`} />
        <StatCard label="Gyms live" value={String(data.gymsLive)} note={`${data.trainersLive} ${data.trainersLive === 1 ? 'trainer' : 'trainers'} taking bookings`} />
        <StatCard label="Paid this month" value={ghs(paid)} note={`${payments} ${payments === 1 ? 'payment' : 'payments'} through BGYM`} />
        <StatCard label="BGYM’s share" value={ghs(share)} note="This month, before Paystack’s fee" />
      </section>

      <div className="grid gap-x-12 gap-y-8 *:min-w-0 xl:grid-cols-[1.6fr_1fr]">
        <section aria-labelledby="checkins-title" className="border-t border-line pt-5">
          <div className="flex items-baseline justify-between">
            <h2 id="checkins-title" className="font-display text-2xl">Check-ins, last 7 days</h2>
            <span className="text-sm text-mute tabular-nums">{weekTotal} total</span>
          </div>
          <div className="mt-5 flex h-56 items-end gap-3 border-b border-line sm:gap-5" role="img" aria-label={`Daily check-ins: ${data.checkInsByDay.map((c) => `${weekday(c.date)} ${c.count}`).join(', ')}`}>
            {data.checkInsByDay.map((c) => (
              <div key={c.date} className="flex flex-1 flex-col items-center justify-end gap-1.5">
                <span className="font-display text-xl">{c.count}</span>
                <span className={c.count === peak && c.count > 0 ? 'w-full rounded-t-[4px] bg-flare' : 'w-full rounded-t-[4px] bg-ink/15'} style={{ height: `${Math.max(4, (c.count / peak) * 180)}px` }} />
              </div>
            ))}
          </div>
          <div className="mt-2 flex gap-3 text-xs text-mute sm:gap-5" aria-hidden>
            {data.checkInsByDay.map((c) => <span key={c.date} className="flex-1 text-center">{weekday(c.date)}</span>)}
          </div>
        </section>

        <section aria-labelledby="money-title" className="border-t border-line pt-5">
          <h2 id="money-title" className="font-display text-2xl">Where the money came from</h2>
          <ul className="mt-2 divide-y divide-line">
            {areas.map((a) => (
              <li key={a.label} className="flex items-baseline justify-between gap-4 py-3">
                <span>
                  <span className="block font-bold">{a.label}</span>
                  <span className="block text-sm text-mute">{a.payments} {a.payments === 1 ? 'payment' : 'payments'}</span>
                </span>
                <span className="text-right tabular-nums">
                  <span className="block font-bold">{ghs(a.paidPesewas)}</span>
                  <span className="block text-sm text-mute">{ghs(a.bgymPesewas)} for BGYM</span>
                </span>
              </li>
            ))}
          </ul>
          <Link href="/admin/payments" className="mt-3 inline-block text-sm font-bold text-flare-text hover:underline">Memberships by gym</Link>
        </section>
      </div>

      <section aria-labelledby="payments-title" className="border-t border-line">
        <h2 id="payments-title" className="pt-5 font-display text-2xl">Latest payments</h2>
        {data.recentPayments.length === 0 ? (
          <p className="pt-2 pb-6 text-mute">Payments appear here as soon as someone pays in the BGYM app.</p>
        ) : (
          <div className="relative overflow-x-auto">
            <table className="mt-2 w-full min-w-[640px] text-left text-sm">
              <thead className="text-mute">
                <tr className="border-b border-line">
                  {['Who', 'Paid for', 'Amount', 'Date'].map((h) => <th key={h} scope="col" className="px-5 py-3 font-semibold">{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {data.recentPayments.map((p) => (
                  <tr key={p.id} className="border-b border-line last:border-0">
                    <td className="px-5 py-3.5 font-semibold">{p.payer}</td>
                    <td className="px-5 py-3.5">{paidFor[p.type]}{p.detail && <span className="text-mute">, {p.detail}</span>}</td>
                    <td className="px-5 py-3.5 font-bold tabular-nums">{ghs(p.amountPesewas)}</td>
                    <td className="px-5 py-3.5 text-mute">{formatDateTime(p.paidAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
