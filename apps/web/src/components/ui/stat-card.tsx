/** One key figure: a big number under a rule. */
export function StatCard({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div className="min-w-0 border-t-[3px] border-ink pt-3">
      <p className="font-semibold">{label}</p>
      <p className="mt-1 truncate font-display text-4xl sm:text-[56px]">{value}</p>
      <p className="mt-1 text-sm text-mute">{note}</p>
    </div>
  );
}
