'use client';

import {
  Suspense,
  use,
  useEffect,
  useId,
  useState,
  useSyncExternalStore,
  type ComponentType,
  type ReactNode,
} from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useSelectedLayoutSegment } from 'next/navigation';
import {
  Bank,
  Barbell,
  CalendarDots,
  ChartBar,
  ClipboardText,
  Clock,
  Flag,
  Gear,
  IdentificationBadge,
  List,
  MapPinArea,
  Newspaper,
  Package,
  Percent,
  PersonSimpleRun,
  QrCode,
  Receipt,
  ShieldCheck,
  SidebarSimple,
  Star,
  Storefront,
  Tag,
  Trophy,
  UsersThree,
  Wallet,
  X,
  type IconProps,
} from '@phosphor-icons/react';
import clsx from 'clsx';
import { dashboards, type DashboardId } from '@/lib/dashboards';
import { isSidebarCollapsed, setSidebarCollapsed, SIDEBAR_EVENT } from '@/lib/sidebar';

const icons: Record<string, ComponentType<IconProps>> = {
  overview: ChartBar,
  members: UsersThree,
  scan: QrCode,
  plans: Tag,
  feed: Newspaper,
  trainers: Barbell,
  revenue: Wallet,
  settings: Gear,
  staff: IdentificationBadge,
  calendar: CalendarDots,
  bookings: ClipboardText,
  packages: Package,
  clock: Clock,
  orders: Receipt,
  store: Storefront,
  bank: Bank,
  shield: ShieldCheck,
  gyms: MapPinArea,
  flag: Flag,
  percent: Percent,
  star: Star,
  workouts: PersonSimpleRun,
  trophy: Trophy,
};

function subscribe(onChange: () => void) {
  window.addEventListener(SIDEBAR_EVENT, onChange);
  return () => window.removeEventListener(SIDEBAR_EVENT, onChange);
}

const isTyping = (el: EventTarget | null) =>
  el instanceof HTMLElement &&
  (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName));

/** `hidden`: sections this person's role can't use (known only once the session is read). */
export function DashboardShell({ dashboard, account, hidden, children }: { dashboard: DashboardId; account: ReactNode; hidden?: Promise<string[]> | undefined; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const collapsed = useSyncExternalStore(subscribe, isSidebarCollapsed, () => false);
  const navId = useId();

  // Close the mobile menu on Escape (links close it on click).
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  // Ctrl+B / Cmd+B collapses or expands the desktop sidebar (not while typing).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        e.key.toLowerCase() !== 'b' ||
        !(e.ctrlKey || e.metaKey) ||
        e.altKey ||
        e.shiftKey ||
        isTyping(e.target)
      )
        return;
      e.preventDefault();
      setSidebarCollapsed(!isSidebarCollapsed());
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const config = dashboards[dashboard];
  const base = `/${config.id}`;

  return (
    <div className="min-h-dvh lg:flex">
      {/* Mobile top bar */}
      <header className="sticky top-0 z-30 flex items-center justify-between bg-block px-4 py-3 lg:hidden">
        <span className="flex min-w-0 items-center gap-3">
          <Image src="/brand/bgym-lockup-on-dark.svg" alt="BGYM" width={106} height={30} priority />
          <span className="truncate border-l border-white/25 pl-3 text-sm font-semibold text-white">{config.name}</span>
        </span>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-controls={navId}
          aria-label={open ? 'Close menu' : 'Open menu'}
          className="grid size-10 place-items-center rounded-control text-white hover:bg-white/10"
        >
          {open ? <X size={24} /> : <List size={24} />}
        </button>
      </header>

      {open && (
        <div
          className="fixed inset-0 z-30 bg-black/60 lg:hidden"
          aria-hidden="true"
          onClick={() => setOpen(false)}
        />
      )}

      <aside
        id={navId}
        className={clsx(
          'fixed inset-y-0 left-0 z-40 flex w-60 flex-col bg-block px-5 py-6 text-white/75 scheme-dark transition-[translate,width] duration-200 ease-out',
          'lg:sticky lg:top-0 lg:h-dvh lg:translate-x-0 lg:collapsed:w-[76px] lg:collapsed:px-3',
          open ? 'translate-x-0' : '-translate-x-full',
        )}
      >
        <div className="mb-6 flex items-center justify-between gap-2 lg:collapsed:flex-col lg:collapsed:gap-4 lg:collapsed:px-0">
          <Link href={base} className="shrink-0">
            <Image
              src="/brand/bgym-lockup-on-dark.svg"
              alt="BGYM"
              width={120}
              height={34}
              priority
              className="lg:collapsed:hidden"
            />
            <Image
              src="/brand/bgym-mark-on-dark.svg"
              alt="BGYM"
              width={40}
              height={34}
              loading="eager"
              className="hidden lg:collapsed:block"
            />
            <span className="sr-only">{config.name} home</span>
          </Link>
          <button
            type="button"
            onClick={() => setSidebarCollapsed(!collapsed)}
            aria-controls={navId}
            aria-expanded={!collapsed}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={`${collapsed ? 'Expand' : 'Collapse'} sidebar (Ctrl+B)`}
            className="hidden size-9 shrink-0 place-items-center rounded-control text-white/60 transition-colors hover:bg-white/10 hover:text-white lg:grid"
          >
            <SidebarSimple size={20} aria-hidden />
          </button>
        </div>

        <p className="-mt-3 mb-5 text-sm font-semibold text-white lg:collapsed:hidden" aria-hidden>{config.name}</p>

        <nav
          aria-label={config.name}
          className="-mx-5 flex flex-1 flex-col overflow-x-hidden overflow-y-auto px-5 lg:collapsed:mx-0 lg:collapsed:overflow-visible lg:collapsed:px-0"
        >
          {/* The highlighted section comes from the URL, which dynamic pages only know at request time. */}
          <Suspense fallback={<NavLinks dashboard={dashboard} section={undefined} onNavigate={() => setOpen(false)} />}>
            <ActiveNavLinks dashboard={dashboard} hidden={hidden} onNavigate={() => setOpen(false)} />
          </Suspense>
        </nav>

        {account}
      </aside>

      <main className="min-w-0 flex-1 px-4 py-6 sm:px-8 lg:px-12 lg:py-10"><div className="mx-auto max-w-6xl">{children}</div></main>
    </div>
  );
}

/** Sidebar links; `section` is the open section (undefined while the URL isn't known yet). */
function NavLinks({ dashboard, section, hidden = [], onNavigate }: { dashboard: DashboardId; section: string | null | undefined; hidden?: string[] | undefined; onNavigate: () => void }) {
  const config = dashboards[dashboard];
  const base = `/${dashboard}`;
  return (
    <>
      {config.nav.filter((item) => !hidden.includes(item.slug)).map((item) => {
            const href = item.slug ? `${base}/${item.slug}` : base;
            const active = item.slug ? section === item.slug : section === null;
            const Icon = icons[item.icon] ?? ChartBar;
            return (
              <Link
                key={item.slug || 'home'}
                href={href}
                aria-current={active ? 'page' : undefined}
                onClick={onNavigate}
                className={clsx(
                  'group/nav relative -mx-5 flex items-center gap-3 border-l-4 px-4 py-2.5 -outline-offset-2 transition-colors lg:collapsed:-mx-3 lg:collapsed:justify-center lg:collapsed:pr-4',
                  active ? 'border-flare font-bold text-white' : 'border-transparent hover:text-white',
                )}
              >
                <Icon
                  size={22}
                  weight={active ? 'fill' : 'regular'}
                  className="shrink-0"
                />
                <span className="truncate lg:collapsed:sr-only">{item.label}</span>
                {/* Hover/focus label while collapsed (the sr-only text above is what screen readers use). */}
                <span
                  aria-hidden
                  className="pointer-events-none absolute top-1/2 left-full z-50 ml-3 hidden -translate-y-1/2 rounded-control bg-black px-2.5 py-1.5 text-sm whitespace-nowrap text-white opacity-0 shadow-lg transition-opacity group-hover/nav:opacity-100 group-focus-visible/nav:opacity-100 lg:collapsed:block"
                >
                  {item.label}
                </span>
              </Link>
            );
          })}
    </>
  );
}

function ActiveNavLinks({ dashboard, hidden, onNavigate }: { dashboard: DashboardId; hidden: Promise<string[]> | undefined; onNavigate: () => void }) {
  return <NavLinks dashboard={dashboard} section={useSelectedLayoutSegment()} hidden={hidden && use(hidden)} onNavigate={onNavigate} />;
}
