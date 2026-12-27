import type { HTMLAttributes } from 'react';
import { cn } from '@/utils/cn';

export type BadgeVariant = 'electric' | 'gold' | 'live' | 'success' | 'neutral';

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
  pulse?: boolean;
}

const variantStyles: Record<BadgeVariant, string> = {
  electric: 'bg-[#e9dfc7]/14 text-[#f1ead6] border-[#e9dfc7]/35',
  gold: 'bg-[#e8bd7a]/14 text-[#fde68a] border-[#e8bd7a]/35',
  live: 'bg-[#d7372f]/16 text-[#fda4af] border-[#d7372f]/45',
  success: 'bg-[#ffc933]/14 text-[#ffe08a] border-[#ffc933]/35',
  neutral: 'bg-slate-400/10 text-[#c2c6b4] border-slate-400/20',
};

export function Badge({
  variant = 'electric',
  pulse = false,
  className,
  children,
  ...props
}: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.08em]',
        variantStyles[variant],
        className,
      )}
      {...props}
    >
      {pulse && (
        <span
          aria-hidden="true"
          className={cn(
            'kb-live-dot h-1.5 w-1.5 rounded-full',
            variant === 'live' && 'bg-[#d7372f]',
            variant === 'success' && 'bg-[#ffc933]',
            variant === 'gold' && 'bg-[#f0cb8c]',
            variant === 'electric' && 'bg-[#e9dfc7]',
            variant === 'neutral' && 'bg-[#c2c6b4]',
          )}
        />
      )}
      {children}
    </span>
  );
}
