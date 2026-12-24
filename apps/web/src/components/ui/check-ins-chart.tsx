import { weekday } from '@/lib/format';

/** Successful check-ins for the last 7 days, oldest first; the busiest day stands out. */
export function CheckInsChart({ days }: { days: Array<{ date: string; count: number }> }) {
  const peak = Math.max(1, ...days.map((c) => c.count));
  const weekTotal = days.reduce((sum, c) => sum + c.count, 0);
  return (
    <section aria-labelledby="checkins-title" className="border-t border-line pt-5">
      <div className="flex items-baseline justify-between">
        <h2 id="checkins-title" className="font-display text-2xl">Check-ins, last 7 days</h2>
        <span className="text-sm text-mute tabular-nums">{weekTotal} total</span>
      </div>
      <div className="mt-5 flex h-56 items-end gap-3 border-b border-line sm:gap-5" role="img" aria-label={`Daily check-ins: ${days.map((c) => `${weekday(c.date)} ${c.count}`).join(', ')}`}>
        {days.map((c) => (
          <div key={c.date} className="flex flex-1 flex-col items-center justify-end gap-1.5">
            <span className="font-display text-xl">{c.count}</span>
            <span className={c.count === peak && c.count > 0 ? 'w-full rounded-t-[4px] bg-flare' : 'w-full rounded-t-[4px] bg-ink/15'} style={{ height: `${Math.max(4, (c.count / peak) * 180)}px` }} />
          </div>
        ))}
      </div>
      <div className="mt-2 flex gap-3 text-xs text-mute sm:gap-5" aria-hidden>
        {days.map((c) => <span key={c.date} className="flex-1 text-center">{weekday(c.date)}</span>)}
      </div>
    </section>
  );
}
