import { useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { Badge, Card, Skeleton } from '@/components/ui';
import { fetchAdminStatus, type AdminStatusResponse } from '@/services/authService';

export function AdminSettingsPage() {
  const [statusData, setStatusData] = useState<AdminStatusResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetchAdminStatus()
      .then((res) => {
        if (active) setStatusData(res);
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to verify RBAC.');
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <Badge variant="gold">System</Badge>
        <h1 className="mt-2 text-2xl font-bold text-white sm:text-3xl">Settings</h1>
        <p className="mt-1 text-sm text-[#d9d5c3]">
          Security verification and read-only operational settings overview.
        </p>
      </div>

      <Card variant="accent" className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#e8bd7a]/35 bg-[#e8bd7a]/14 text-[#e2b779]">
              <ShieldCheck className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-base font-bold text-white">Backend RBAC Verification</h2>
              <p className="text-xs text-[#d9d5c3]">GET /api/admin/status</p>
            </div>
          </div>
          <Badge variant={error ? 'live' : statusData ? 'success' : 'neutral'}>
            {error ? 'Denied' : statusData ? 'Verified' : 'Checking'}
          </Badge>
        </div>

        {error ? (
          <p className="rounded-xl border border-[#d7372f]/35 bg-[#d7372f]/12 px-4 py-3 text-xs text-[#f9a8aa]">
            {error}
          </p>
        ) : statusData ? (
          <div className="rounded-xl border border-[#ffc933]/30 bg-[#ffc933]/10 px-4 py-3 text-xs text-[#ffecb3]">
            {statusData.message} (Role: <strong className="uppercase">{statusData.role}</strong>)
          </div>
        ) : (
          <Skeleton className="h-10 w-full" rounded="md" />
        )}
      </Card>

      <Card className="space-y-3 text-sm text-[#e2decd]">
        <h2 className="text-base font-bold text-white">Operational Policies</h2>
        <ul className="list-disc space-y-1.5 pl-5 text-xs text-[#d9d5c3]">
          <li>Public signup enforces the <strong>fan</strong> role; admin promotion requires backend RBAC or CLI.</li>
          <li>Prediction scoring is strictly automatic and idempotent (10 exact / 3 adjacent / 0 miss).</li>
          <li>Permanent deletion of the primary <strong>demo</strong> match is blocked; archive instead.</li>
          <li>Secrets (JWT secret, database credentials, API keys) are never exposed via HTTP APIs.</li>
        </ul>
      </Card>
    </div>
  );
}
