import { Avatar } from '@/components/ui/avatar';
import { MagnifyingGlass } from '@phosphor-icons/react/ssr';
import { membersQuerySchema, type GymMember, type MembersQuery, type StaffGym } from '@bgym/shared';
import { Badge, type BadgeTone } from '@/components/ui/badge';
import { Tabs } from '@/components/ui/tabs';
import { PageHeader } from '@/components/ui/page-header';
import { api } from '@/lib/api.server';
import { formatDate, formatDateTime, remindedLabel, requestTime } from '@/lib/format';
import { RemindButton } from './remind-button';

const filters: Array<{ id: MembersQuery['filter']; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'active', label: 'Active' },
  { id: 'expiring', label: 'Expiring soon' },
  { id: 'expired', label: 'Expired' },
];
const status: Record<GymMember['status'], { label: string; tone: BadgeTone }> = {
  active: { label: 'Active', tone: 'success' },
  expiring: { label: 'Expiring', tone: 'warning' },
  expired: { label: 'Expired', tone: 'danger' },
};

/** `admin`: the BGYM team looking at a gym; no reminders go out from there. */
export async function GymMembers({ gym, searchParams, admin = false }: { gym: Pick<StaffGym, 'id' | 'name'>; searchParams: Record<string, string | string[] | undefined>; admin?: boolean }) {
  const parsed = membersQuerySchema.safeParse({ filter: searchParams.filter, q: typeof searchParams.q === 'string' && searchParams.q.trim() ? searchParams.q : undefined });
  const query: MembersQuery = parsed.success ? parsed.data : { filter: 'all' };
  const params = new URLSearchParams({ filter: query.filter, ...(query.q && { q: query.q }) });
  const members = await api<GymMember[]>(`/v1/staff/gyms/${gym.id}/members?${params}`);
  const now = requestTime();

  const path = admin ? `/admin/gyms/${gym.id}` : '/gym/members';
  const hrefFor = (filter: string) => `${path}?${new URLSearchParams({ ...(admin && { tab: 'members' }), filter, ...(query.q && { q: query.q }) })}`;

  return (
    <div className="flex flex-col gap-5">
      {!admin && <PageHeader title="Members" subtitle={`${gym.name}, ${members.length} ${members.length === 1 ? 'person' : 'people'}`} />}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs label="Filter members" items={filters.map((f) => ({ href: hrefFor(f.id), label: f.label }))} current={hrefFor(query.filter)} />
        <form role="search" action={path} className="relative w-full sm:w-72">
          {admin && <input type="hidden" name="tab" value="members" />}
          <input type="hidden" name="filter" value={query.filter} />
          <label htmlFor="member-search" className="sr-only">Search members</label>
          <MagnifyingGlass size={18} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-mute" aria-hidden />
          <input id="member-search" name="q" type="search" defaultValue={query.q ?? ''} maxLength={80} placeholder="Search name or email"
            className="h-11 w-full rounded-control border border-transparent bg-soft pr-3 pl-10 text-sm outline-none focus:border-flare" />
        </form>
      </div>

      {members.length === 0 ? (
        <div className="flex flex-col items-start border-t border-line py-10">
          <p className="font-display text-2xl">{query.q ? `No members match “${query.q}”` : 'No members here yet'}</p>
          <p className="mt-1 text-mute">{query.q ? 'Check the spelling or try their email.' : 'Members appear as soon as they pay in the BGYM app.'}</p>
        </div>
      ) : (
        <div className="relative overflow-x-auto border-t border-line">
          <table className="w-full min-w-[820px] text-left text-sm">
            <thead className="text-mute">
              <tr className="border-b border-line">
                {['Member', 'Plan', 'Status', 'Ends', 'Last visit', 'Renewal'].map((h) => <th key={h} scope="col" className="px-5 py-3 font-semibold">{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {members.map((m) => (
                <tr key={m.userId} className="border-b border-line last:border-0">
                  <td className="px-5 py-3">
                    <span className="flex items-center gap-3">
                      <Avatar name={m.name} fallback={m.email} className="size-9" />
                      <span className="min-w-0">
                        <span className="block font-bold">{m.name ?? 'No name yet'}</span>
                        <span className="block text-mute">{m.email}</span>
                      </span>
                    </span>
                  </td>
                  <td className="px-5 py-3">{m.plan}</td>
                  <td className="px-5 py-3"><Badge tone={status[m.status].tone}>{status[m.status].label}</Badge></td>
                  <td className="px-5 py-3 tabular-nums">{formatDate(m.endsAt)}</td>
                  <td className="px-5 py-3 text-mute">{m.lastCheckInAt ? formatDateTime(m.lastCheckInAt) : 'Not yet'}</td>
                  <td className="px-5 py-3">
                    {m.status === 'active' ? (
                      <span className="text-xs text-mute">—</span>
                    ) : admin ? (
                      <span className="text-xs text-mute">{remindedLabel(m.lastRemindedAt, now) ?? 'Not reminded today'}</span>
                    ) : (
                      <RemindButton membershipId={m.membershipId} memberName={m.name ?? m.email} remindedLabel={remindedLabel(m.lastRemindedAt, now)} />
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
