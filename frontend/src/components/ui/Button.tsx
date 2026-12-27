import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cn } from '@/utils/cn';

export type ButtonVariant = 'primary' | 'gold' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
}

const variantClasses: Record<ButtonVariant, string> = {
  primary:
    'bg-[#ffc933] text-[#1c1503] border border-transparent hover:bg-[#ffd75e]',
  gold:
    'bg-[#0d0f12] text-white border border-white/10 hover:bg-[#1f242b]',
  secondary:
    'bg-white/8 text-[#f6f1e1] border border-white/20 hover:bg-white/14 hover:border-white/40',
  ghost:
    'bg-transparent text-[#c2c6b4] border border-transparent hover:text-[#f6f1e1] hover:bg-white/6',
  danger:
    'bg-[#d7372f]/15 text-[#fecdd3] border border-[#d7372f]/35 hover:bg-[#d7372f]/25',
};

const sizeClasses: Record<ButtonSize, string> = {
  sm: 'h-9 px-3.5 text-xs gap-1.5 rounded-md',
  md: 'h-11 px-5 text-sm gap-2 rounded-md',
  lg: 'h-12 px-6 text-sm sm:text-base gap-2.5 rounded-md',
};

export function Button({
  variant = 'primary',
  size = 'md',
  fullWidth = false,
  leftIcon,
  rightIcon,
  className,
  children,
  type = 'button',
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cn(
        'inline-flex cursor-pointer items-center justify-center font-semibold tracking-tight transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e9dfc7] focus-visible:ring-offset-2 focus-visible:ring-offset-[#10241b] disabled:cursor-not-allowed disabled:opacity-50',
        variantClasses[variant],
        sizeClasses[size],
        fullWidth && 'w-full',
        className,
      )}
      {...props}
    >
      {leftIcon}
      <span>{children}</span>
      {rightIcon}
    </button>
  );
}
