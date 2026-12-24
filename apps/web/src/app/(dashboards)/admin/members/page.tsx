import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { MagnifyingGlass } from '@phosphor-icons/react/ssr';
import { ADMIN_PEOPLE_PAGE, adminPeopleQuerySchema, type AdminPeople, type AdminPeopleQuery, type Role } from '@bgym/shared';
import { PageSkeleton } from '@/components/dashboard-gate';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { PageHeader } from '@/components/ui/page-header';
import { Tabs } from '@/components/ui/tabs';
import { api } from '@/lib/api.server';
import { sectionTitle } from '@/lib/dashboards';
import { formatDate } from '@/lib/format';

export const metadata: Metadata = { title: sectionTitle('admin', 'members') };

const filters: Array<{ id: AdminPeopleQuery['filter']; label: string }> = [
  { id: 'all', label: 'Everyone' },
  { id: 'joined', label: 'In a gym' },
  { id: 'none', label: 'No gym yet' },
  { id: 'work', label: 'Works with BGYM' },
];
const job: Partial<Record<Role, string>> = { admin: 'BGYM team', gym_staff: 'Gym staff', trainer: 'Trainer', partner: 'Store partner' };

export default function Page({ searchParams }: PageProps<'/admin/members'>) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Members searchParams={searchParams} />
    </Suspense>
  );
}

async function Members({ searchParams }: Pick<PageProps<'/admin/members'>, 'searchParams'>) {
  const sp = await searchParams;
  const parsed = adminPeopleQuerySchema.safeParse({ filter: sp.filter, page: sp.page, q: typeof sp.q === 'string' && sp.q.trim() ? sp.q : undefined });
  const query: AdminPeopleQuery = parsed.success ? parsed.data : { filter: 'all', page: 1 };
  const params = (over: Partial<AdminPeopleQuery>) => {
    const { filter, page, q } = { ...query, ...over };
    return new URLSearchParams({ filter, ...(page > 1 && { page: String(page) }), ...(q && { q }) });
  };
  const href = (over: Partial<AdminPeopleQuery>) => `/admin/members?${params(over)}`;
  const { total, people } = await api<AdminPeople>(`/v1/admin/members?${params({})}`);
  const pages = Math.max(1, Math.ceil(total / ADMIN_PEOPLE_PAGE));

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="Members" subtitle={`${total.toLocaleString('en-GB')} ${total === 1 ? 'person' : 'people'}, newest first`} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs label="Filter people" items={filters.map((f) => ({ href: href({ filter: f.id, page: 1 }), label: f.label }))} current={href({ page: 1 })} />
        <form role="search" action="/admin/members" className="relative w-full sm:w-72">
          <input type="hidden" name="filter" value={query.filter} />
          <label htmlFor="people-search" className="sr-only">Search people</label>
          <MagnifyingGlass size={18} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-mute" aria-hidden />
          <input id="people-search" name="q" type="search" defaultValue={query.q ?? ''} maxLength={80} placeholder="Search name or email" className="h-11 w-full rounded-control border border-transparent bg-soft pr-3 pl-10 text-sm outline-none focus:border-flare" />
        </form>
      </div>

      {people.length === 0 ? (
        <div className="flex flex-col items-start border-t border-line py-10">
          <p className="font-display text-2xl">{query.q ? `Nobody matches “${query.q}”` : 'Nobody here'}</p>
          {query.q && <p className="mt-1 text-mute">Check the spelling or try their email.</p>}
        </div>
      ) : (
        <div className="relative overflow-x-auto border-t border-line">
          <table className="w-full min-w-[820px] text-left text-sm">
            <thead className="text-mute">
              <tr className="border-b border-line">
                {['Person', 'Gym membership', 'Role', 'Joined BGYM', 'Last signed in'].map((h) => <th key={h} scope="col" className="px-5 py-3 font-semibold">{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {people.map((p) => {
                const jobs = p.roles.flatMap((r) => job[r] ?? []);
                return (
                  <tr key={p.id} className="border-b border-line last:border-0">
                    <td className="px-5 py-3">
                      <span className="flex items-center gap-3">
                        <Avatar name={p.name} fallback={p.email} className="size-9" />
                        <span className="min-w-0">
                          <span className="flex items-center gap-2 font-bold">{p.name ?? 'No name yet'}{p.status === 'suspended' && <Badge tone="danger">Suspended</Badge>}</span>
                          <span className="block text-mute">{p.email}</span>
                        </span>
                      </span>
                    </td>
                    <td className="px-5 py-3">
                      {p.memberships.length === 0 ? <span className="text-mute">None</span> : p.memberships.map((m) => (
                        <span key={`${m.gymId}${m.endsAt}`} className="block"><Link href={`/admin/gyms/${m.gymId}`} className="font-semibold hover:underline">{m.gym}</Link><span className="block text-mute">{m.plan}, ends {formatDate(m.endsAt)}</span></span>
                      ))}
                    </td>
                    <td className="px-5 py-3">{jobs.length ? jobs.join(', ') : 'Member'}</td>
                    <td className="px-5 py-3 whitespace-nowrap text-mute tabular-nums">{formatDate(p.createdAt)}</td>
                    <td className="px-5 py-3 whitespace-nowrap text-mute tabular-nums">{p.lastLoginAt ? formatDate(p.lastLoginAt) : 'Not yet'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {pages > 1 && (
        <nav aria-label="Pages" className="flex items-center justify-between text-sm">
          {query.page > 1 ? <Link href={href({ page: query.page - 1 })} className="font-bold text-flare-text hover:underline">Newer</Link> : <span />}
          <span className="text-mute">Page {query.page} of {pages}</span>
          {query.page < pages ? <Link href={href({ page: query.page + 1 })} className="font-bold text-flare-text hover:underline">Older</Link> : <span />}
        </nav>
      )}
    </div>
  );
}
