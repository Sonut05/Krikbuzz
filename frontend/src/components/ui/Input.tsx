import type { InputHTMLAttributes, ReactNode } from 'react';
import { cn } from '@/utils/cn';

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  hint?: string;
  leftIcon?: ReactNode;
  rightElement?: ReactNode;
}

export function Input({
  label,
  error,
  hint,
  leftIcon,
  rightElement,
  id,
  className,
  ...props
}: InputProps) {
  return (
    <div className="space-y-1.5">
      {label && (
        <label
          htmlFor={id}
          className="block text-xs font-semibold uppercase tracking-[0.08em] text-[#c2c6b4]"
        >
          {label}
        </label>
      )}
      <div className="relative">
        {leftIcon && (
          <span className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-[#849687]">
            {leftIcon}
          </span>
        )}
        <input
          id={id}
          aria-invalid={Boolean(error) || undefined}
          className={cn(
            'h-11 w-full rounded-xl border border-slate-400/20 bg-[#10241b] px-3.5 text-sm text-[#f6f1e1] placeholder:text-[#849687] transition-all duration-200 focus:border-[#e9dfc7] focus:outline-none focus:ring-2 focus:ring-[#e9dfc7]/25',
            Boolean(leftIcon) && 'pl-10',
            Boolean(rightElement) && 'pr-11',
            error && 'border-[#d7372f]/60 focus:border-[#d7372f] focus:ring-[#d7372f]/25',
            className,
          )}
          {...props}
        />
        {rightElement && (
          <span className="absolute inset-y-0 right-2 flex items-center">
            {rightElement}
          </span>
        )}
      </div>
      {error ? (
        <p role="alert" className="text-xs text-[#fda4af]">
          {error}
        </p>
      ) : hint ? (
        <p className="text-xs text-[#849687]">{hint}</p>
      ) : null}
    </div>
  );
}
