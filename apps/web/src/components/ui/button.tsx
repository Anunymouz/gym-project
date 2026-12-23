import clsx from 'clsx';
import type { ButtonHTMLAttributes } from 'react';

type Variant = 'primary' | 'secondary' | 'dark';

const styles: Record<Variant, string> = {
  primary: 'bg-flare text-on-flare hover:bg-flare-hover',
  secondary: 'border-[1.5px] border-outline bg-surface text-ink hover:bg-soft',
  dark: 'bg-ink text-on-ink hover:opacity-85',
};

export function Button({ variant = 'primary', className, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      type="button"
      {...props}
      className={clsx(
        'inline-flex h-11 items-center justify-center gap-2 rounded-control px-4 text-sm font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-60',
        styles[variant],
        className,
      )}
    />
  );
}
