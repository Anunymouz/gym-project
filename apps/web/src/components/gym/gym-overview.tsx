import Link from 'next/link';
import { Avatar } from '@/components/ui/avatar';
import { formatGhs, formatPercent, pesewas, type GymOverview as Overview, type StaffGym } from '@bgym/shared';
import { Scan } from '@phosphor-icons/react/ssr';
import { PageHeader } from '@/components/ui/page-header';
import { StatCard } from '@/components/ui/stat-card';
import { api } from '@/lib/api.server';
import { channelLabel, daysUntil, formatDateTime, greeting, remindedLabel, requestTime, weekday } from '@/lib/format';
import { RemindButton } from './remind-button';
import { getGymFee, getMe } from '@/lib/session.server';

export async function GymOverview({ gym }: { gym: StaffGym }) {
  const [me, data, fee] = await Promise.all([getMe(), api<Overview>(`/v1/staff/gyms/${gym.id}/overview`), getGymFee(gym.id)]);
  const now = requestTime();
  const peak = Math.max(1, ...data.checkInsByDay.map((c) => c.count));
  const weekTotal = data.checkInsByDay.reduce((sum, c) => sum + c.count, 0);
  const firstName = me.name?.split(' ')[0];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={`${greeting(new Date(now))}${firstName ? `, ${firstName}` : ''}`}
        subtitle={`${gym.name}, ${gym.addressText}`}
        actions={
          <Link href="/gym/check-in" className="inline-flex h-11 items-center gap-2 rounded-control bg-flare px-4 text-sm font-bold text-on-flare hover:bg-flare-hover">
            <Scan size={20} weight="bold" aria-hidden /> Scan check-in
          </Link>
        }
      />

      <section aria-label="Key figures" className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard label="Active members" value={String(data.activeMembers)} note="Paid and current" />
        <StatCard label="New this month" value={String(data.newThisMonth)} note="First membership here" />
        <StatCard label="Expiring in 7 days" value={String(data.expiringIn7Days)} note={data.expiringIn7Days ? 'Remind them to renew' : 'All good'} />
        {data.revenueThisMonthPesewas === null ? (
          <StatCard label="Check-ins today" value={String(data.checkInsByDay.at(-1)?.count ?? 0)} note="Members let in so far" />
        ) : (
          <StatCard label="Revenue this month" value={formatGhs(pesewas(data.revenueThisMonthPesewas))} note={`After BGYM’s ${formatPercent(fee.bps)} fee`} />
        )}
      </section>

      <div className="grid gap-x-12 gap-y-6 *:min-w-0 xl:grid-cols-[1.6fr_1fr]">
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

        <section aria-labelledby="expiring-title" className="border-t border-line pt-5">
          <div className="flex items-center justify-between">
            <h2 id="expiring-title" className="font-display text-2xl">Expiring soon</h2>
            <Link href="/gym/members?filter=expiring" className="text-sm font-bold text-flare-text hover:underline">See all</Link>
          </div>
          {data.expiringSoon.length === 0 ? (
            <p className="mt-6 text-mute">No memberships end in the next 7 days.</p>
          ) : (
            <ul className="mt-2 divide-y divide-line">
              {data.expiringSoon.map((m) => {
                const days = daysUntil(m.endsAt, now);
                return (
                  <li key={m.membershipId} className="flex items-center gap-3 py-3">
                    <Avatar name={m.memberName} fallback={'?'} className="size-9" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-bold">{m.memberName ?? 'Member'}</span>
                      <span className="block text-sm text-mute">{m.plan}, {days === 0 ? 'ends today' : `${days} day${days === 1 ? '' : 's'} left`}</span>
                    </span>
                    <RemindButton membershipId={m.membershipId} memberName={m.memberName ?? 'this member'} remindedLabel={remindedLabel(m.lastRemindedAt, now)} />
                  </li>
                );
              })}
            </ul>
          )}
          <p className="mt-3 border-t border-line pt-3 text-xs text-mute">Members also get automatic emails 7, 3 and 1 days before their membership ends, and on the day it ends.</p>
        </section>
      </div>

      {data.revenueThisMonthPesewas !== null && <section aria-labelledby="payments-title" className="border-t border-line">
        <h2 id="payments-title" className="pt-5 font-display text-2xl">Recent payments</h2>
        {data.recentPayments.length === 0 ? (
          <p className="px-5 pt-4 pb-6 text-mute">Payments appear here as soon as members pay in the BGYM app.</p>
        ) : (
          <div className="relative overflow-x-auto">
            <table className="mt-2 w-full min-w-[640px] text-left text-sm">
              <thead className="text-mute">
                <tr className="border-b border-line">
                  {['Member', 'Plan', 'Paid via', 'Amount', 'Date'].map((h) => <th key={h} scope="col" className="px-5 py-3 font-semibold">{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {data.recentPayments.map((p) => (
                  <tr key={p.id} className="border-b border-line last:border-0">
                    <td className="px-5 py-3.5 font-semibold">{p.memberName ?? 'Member'}</td>
                    <td className="px-5 py-3.5">{p.plan}</td>
                    <td className="px-5 py-3.5">{channelLabel(p.channel)}</td>
                    <td className="px-5 py-3.5 font-bold tabular-nums">{formatGhs(pesewas(p.amountPesewas))}</td>
                    <td className="px-5 py-3.5 text-mute">{formatDateTime(p.paidAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>}
    </div>
  );
}
