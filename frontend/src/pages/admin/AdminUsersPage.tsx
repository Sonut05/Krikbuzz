import { useState } from 'react';
import { Eye, Search, Shield, UserCheck, UserX } from 'lucide-react';
import { ConfirmDialog } from '@/components/admin/ConfirmDialog';
import { Badge, Button, Card, Input, Skeleton } from '@/components/ui';
import {
  useAdminUserDetail,
  useAdminUsers,
  useUpdateAdminUserRole,
  useUpdateAdminUserStatus,
} from '@/hooks/useAdmin';
import { useAuth } from '@/hooks/useAuth';
import type { AdminUserSummary } from '@/types/admin';
import type { UserRole } from '@/types/auth';

export function AdminUsersPage() {
  const { user: currentAdmin } = useAuth();
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<UserRole | ''>('');
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [statusTarget, setStatusTarget] = useState<AdminUserSummary | null>(null);
  const [roleTarget, setRoleTarget] = useState<{ user: AdminUserSummary; nextRole: UserRole } | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const usersQuery = useAdminUsers({
    search: search.trim() || undefined,
    role: roleFilter || undefined,
    limit: 50,
    offset: 0,
  });
  const detailQuery = useAdminUserDetail(selectedUserId);
  const statusMutation = useUpdateAdminUserStatus();
  const roleMutation = useUpdateAdminUserRole();

  const users = usersQuery.data?.users ?? [];

  const handleConfirmStatus = async () => {
    if (!statusTarget) return;
    try {
      await statusMutation.mutateAsync({
        userId: statusTarget.id,
        is_active: !statusTarget.is_active,
      });
      setFeedback(
        `${statusTarget.name} is now ${!statusTarget.is_active ? 'active' : 'deactivated'}.`,
      );
    } catch (err: unknown) {
      setFeedback(err instanceof Error ? err.message : 'Unable to update status.');
    } finally {
      setStatusTarget(null);
    }
  };

  const handleConfirmRole = async () => {
    if (!roleTarget) return;
    try {
      await roleMutation.mutateAsync({
        userId: roleTarget.user.id,
        role: roleTarget.nextRole,
      });
      setFeedback(`Updated ${roleTarget.user.name} role to ${roleTarget.nextRole}.`);
    } catch (err: unknown) {
      setFeedback(err instanceof Error ? err.message : 'Unable to update role.');
    } finally {
      setRoleTarget(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <Badge variant="electric">RBAC Directory</Badge>
        <h1 className="mt-2 text-2xl font-bold text-white sm:text-3xl">User Management</h1>
        <p className="mt-1 text-sm text-[#d9d5c3]">
          Search users, inspect prediction records, manage account status, and administer RBAC roles.
        </p>
      </div>

      {feedback && (
        <div
          role="status"
          className="rounded-xl border border-[#ffd75e]/35 bg-[#ffc933]/12 px-4 py-2.5 text-xs font-medium text-[#f6f1e1]"
        >
          {feedback}
        </div>
      )}

      <Card className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="flex-1">
          <Input
            id="admin-user-search"
            placeholder="Search by name or email..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            leftIcon={<Search className="h-4 w-4" />}
          />
        </div>
        <select
          aria-label="Filter users by role"
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value as UserRole | '')}
          className="h-11 rounded-xl border border-[#e9dfc7]/18 bg-[#10241b]/90 px-3 text-xs font-semibold text-white"
        >
          <option value="">All Roles</option>
          <option value="fan">Fan</option>
          <option value="admin">Admin</option>
        </select>
      </Card>

      {usersQuery.isLoading ? (
        <Card className="space-y-3">
          {[1, 2, 3].map((k) => (
            <Skeleton key={k} className="h-14 w-full" rounded="md" />
          ))}
        </Card>
      ) : (
        <Card className="overflow-x-auto p-0">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-[#e9dfc7]/14 text-[11px] font-semibold uppercase tracking-[0.08em] text-[#93a596]">
              <tr>
                <th className="px-4 py-3">User</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Predictions</th>
                <th className="px-4 py-3 text-right">Points</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#e9dfc7]/10">
              {users.map((u) => {
                const isSelf = currentAdmin?.id === u.id;
                return (
                  <tr key={u.id} className="hover:bg-white/[0.02]">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-white">
                        {u.name}
                        {isSelf && (
                          <span className="ml-1.5 text-[11px] text-[#e9dfc7]">(You)</span>
                        )}
                      </p>
                      <p className="text-xs text-[#93a596]">{u.email}</p>
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={u.role === 'admin' ? 'gold' : 'electric'}>{u.role}</Badge>
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant={u.is_active ? 'success' : 'live'}>
                        {u.is_active ? 'Active' : 'Inactive'}
                      </Badge>
                    </td>
                    <td className="kb-tabular px-4 py-3 text-right text-xs text-[#e2decd]">
                      {u.correct_predictions}/{u.total_predictions}
                    </td>
                    <td className="kb-tabular px-4 py-3 text-right font-[family-name:var(--font-display)] text-base font-bold text-[#e2b779]">
                      {u.total_points}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label={`View ${u.name}`}
                          onClick={() => setSelectedUserId(u.id)}
                        >
                          <Eye className="h-4 w-4 text-[#e9dfc7]" />
                        </Button>
                        {!isSelf && (
                          <>
                            <Button
                              variant="ghost"
                              size="sm"
                              aria-label={`Toggle role for ${u.name}`}
                              onClick={() =>
                                setRoleTarget({
                                  user: u,
                                  nextRole: u.role === 'admin' ? 'fan' : 'admin',
                                })
                              }
                            >
                              <Shield className="h-4 w-4 text-[#e2b779]" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              aria-label={u.is_active ? `Deactivate ${u.name}` : `Activate ${u.name}`}
                              onClick={() => setStatusTarget(u)}
                            >
                              {u.is_active ? (
                                <UserX className="h-4 w-4 text-[#f47d80]" />
                              ) : (
                                <UserCheck className="h-4 w-4 text-[#ffc933]" />
                              )}
                            </Button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}

      {/* User Detail Panel */}
      {selectedUserId && detailQuery.data && (
        <Card variant="accent" className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-bold text-white">{detailQuery.data.name}</h2>
              <p className="text-xs text-[#d9d5c3]">{detailQuery.data.email}</p>
            </div>
            <Button variant="secondary" size="sm" onClick={() => setSelectedUserId(null)}>
              Close
            </Button>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-[#e9dfc7]/12 bg-[#10241b]/70 p-3 text-center">
              <p className="text-[11px] uppercase text-[#93a596]">Predictions</p>
              <p className="kb-tabular text-xl font-bold text-white">
                {detailQuery.data.total_predictions}
              </p>
            </div>
            <div className="rounded-xl border border-[#e9dfc7]/12 bg-[#10241b]/70 p-3 text-center">
              <p className="text-[11px] uppercase text-[#93a596]">Exact</p>
              <p className="kb-tabular text-xl font-bold text-[#e9dfc7]">
                {detailQuery.data.correct_predictions}
              </p>
            </div>
            <div className="rounded-xl border border-[#e9dfc7]/12 bg-[#10241b]/70 p-3 text-center">
              <p className="text-[11px] uppercase text-[#93a596]">Points</p>
              <p className="kb-tabular text-xl font-bold text-[#e2b779]">
                {detailQuery.data.total_points}
              </p>
            </div>
          </div>
        </Card>
      )}

      <ConfirmDialog
        open={Boolean(statusTarget)}
        title={statusTarget?.is_active ? 'Deactivate Account' : 'Activate Account'}
        description={`Are you sure you want to ${statusTarget?.is_active ? 'deactivate' : 'reactivate'} ${statusTarget?.name}?`}
        confirmLabel={statusTarget?.is_active ? 'Deactivate' : 'Activate'}
        danger={Boolean(statusTarget?.is_active)}
        isLoading={statusMutation.isPending}
        onCancel={() => setStatusTarget(null)}
        onConfirm={() => void handleConfirmStatus()}
      />

      <ConfirmDialog
        open={Boolean(roleTarget)}
        title="Change User Role"
        description={`Change ${roleTarget?.user.name}'s role to "${roleTarget?.nextRole}"?`}
        confirmLabel="Update Role"
        danger={false}
        isLoading={roleMutation.isPending}
        onCancel={() => setRoleTarget(null)}
        onConfirm={() => void handleConfirmRole()}
      />
    </div>
  );
}
