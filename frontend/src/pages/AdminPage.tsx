import { useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { PageHeader } from '@/components/common/PageHeader';
import { Badge, Card, Skeleton } from '@/components/ui';
import { fetchAdminStatus, type AdminStatusResponse } from '@/services/authService';

export function AdminPage() {
  const [statusData, setStatusData] = useState<AdminStatusResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetchAdminStatus()
      .then((data) => {
        if (active) setStatusData(data);
      })
      .catch((err: unknown) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to verify admin access.');
        }
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Admin Operations"
        eyebrowVariant="gold"
        title="Admin Control Shell"
        description="Protected administrator workspace verified on both the frontend route guard and backend RBAC endpoint."
      />

      <Card variant="accent" className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#e8bd7a]/35 bg-[#e8bd7a]/14 text-[#e2b779]">
              <ShieldCheck className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-lg font-semibold text-white">Backend RBAC Check</h2>
              <p className="text-xs text-[#d9d5c3]">GET /api/admin/status</p>
            </div>
          </div>
          <Badge variant={error ? 'live' : statusData ? 'success' : 'neutral'}>
            {error ? 'Denied' : statusData ? 'Verified' : 'Checking'}
          </Badge>
        </div>

        {error ? (
          <p className="rounded-xl border border-[#d7372f]/35 bg-[#d7372f]/12 px-4 py-3 text-sm text-[#f9a8aa]">
            {error}
          </p>
        ) : statusData ? (
          <div className="rounded-xl border border-[#ffc933]/30 bg-[#ffc933]/10 px-4 py-3 text-sm text-[#ffecb3]">
            {statusData.message} (Role: <strong className="uppercase">{statusData.role}</strong>)
          </div>
        ) : (
          <Skeleton className="h-12 w-full" rounded="md" />
        )}
      </Card>
    </div>
  );
}
