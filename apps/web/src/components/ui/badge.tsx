import clsx from 'clsx';
import type { ReactNode } from 'react';

const tones = {
  success: 'bg-success-soft text-success',
  warning: 'bg-flare-soft text-flare-text',
  info: 'bg-link-soft text-link',
  danger: 'bg-danger-soft text-danger',
  neutral: 'bg-soft text-mute',
} as const;

export type BadgeTone = keyof typeof tones;

export function Badge({ tone, children }: { tone: BadgeTone; children: ReactNode }) {
  return (
    <span className={clsx('inline-flex items-center rounded-[4px] px-2.5 py-0.5 font-sans text-xs font-bold whitespace-nowrap', tones[tone])}>
      {children}
    </span>
  );
}
