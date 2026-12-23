import Link from 'next/link';
import clsx from 'clsx';

/** Sections or filters as a row of words, the open one underlined. */
export function Tabs({ label, items, current }: { label: string; items: ReadonlyArray<{ href: string; label: string }>; current: string }) {
  return (
    <nav aria-label={label} className="flex gap-6 relative overflow-x-auto border-b border-line">
      {items.map((t) => (
        <Link
          key={t.href}
          href={t.href}
          aria-current={current === t.href ? 'page' : undefined}
          className={clsx('-mb-px border-b-[3px] py-2.5 whitespace-nowrap -outline-offset-2', current === t.href ? 'border-ink font-bold' : 'border-transparent text-mute hover:text-ink')}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
