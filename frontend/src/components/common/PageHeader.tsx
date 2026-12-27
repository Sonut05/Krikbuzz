import type { ReactNode } from 'react';
import { Badge, type BadgeVariant } from '@/components/ui';

interface PageHeaderProps {
  eyebrow?: string;
  eyebrowVariant?: BadgeVariant;
  eyebrowPulse?: boolean;
  title: string;
  description: string;
  actions?: ReactNode;
}

export function PageHeader({
  eyebrow,
  eyebrowVariant = 'electric',
  eyebrowPulse = false,
  title,
  description,
  actions,
}: PageHeaderProps) {
  return (
    <div className="mb-6 flex flex-col gap-4 border-b border-[#e9dfc7]/12 pb-6 sm:mb-8 sm:flex-row sm:items-end sm:justify-between">
      <div className="max-w-2xl space-y-2.5">
        {eyebrow && (
          <Badge variant={eyebrowVariant} pulse={eyebrowPulse}>
            {eyebrow}
          </Badge>
        )}
        <h1 className="text-3xl font-bold tracking-tight text-white sm:text-4xl">
          {title}
        </h1>
        <p className="text-sm leading-relaxed text-[#d9d5c3] sm:text-base">
          {description}
        </p>
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-3">{actions}</div>}
    </div>
  );
}
