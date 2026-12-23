import clsx from 'clsx';
import { initials } from '@/lib/format';

/** Competition weight-plate colours, as in the member app. */
const plates = ['bg-[#c8102e] text-white', 'bg-[#1f5fbf] text-white', 'bg-[#f2b705] text-[#121212]', 'bg-[#1e7f4f] text-white'];

/** Someone's initials on a weight plate; always the same colour for the same name. */
export function Avatar({ name, fallback, className }: { name: string | null; fallback: string; className?: string }) {
  const n = [...(name ?? fallback)].reduce((sum, ch) => (sum * 31 + ch.charCodeAt(0)) >>> 0, 7);
  return (
    <span aria-hidden className={clsx('grid shrink-0 place-items-center rounded-full text-sm font-bold', plates[n % plates.length], className)}>
      {initials(name, fallback)}
    </span>
  );
}
