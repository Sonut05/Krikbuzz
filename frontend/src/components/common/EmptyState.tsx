import type { ReactNode } from 'react';
import { Card } from '@/components/ui';

interface EmptyStateProps {
  icon: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
}

export function EmptyState({ icon, title, description, action }: EmptyStateProps) {
  return (
    <Card
      variant="subtle"
      className="flex flex-col items-center justify-center px-6 py-12 text-center"
    >
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-[#ffd75e]/30 bg-[#ffc933]/12 text-[#e9dfc7]">
        {icon}
      </div>
      <h3 className="text-lg font-semibold text-white">{title}</h3>
      <p className="mt-1.5 max-w-md text-sm text-[#d9d5c3]">{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </Card>
  );
}
