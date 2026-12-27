import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  Archive,
  CheckCircle2,
  Edit3,
  Plus,
  Radio,
  Search,
} from 'lucide-react';
import { ConfirmDialog } from '@/components/admin/ConfirmDialog';
import { MatchFormModal } from '@/components/admin/MatchFormModal';
import { Badge, Button, Card, Input, Skeleton } from '@/components/ui';
import {
  useAdminMatches,
  useCreateAdminMatch,
  useDeleteAdminMatch,
  useUpdateAdminMatch,
} from '@/hooks/useAdmin';
import type { AdminMatchCreatePayload, AdminMatchSummary } from '@/types/admin';
import type { MatchStatus } from '@/types/match';

export function AdminMatchesPage() {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<MatchStatus | ''>('');
  const [includeArchived, setIncludeArchived] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingMatch, setEditingMatch] = useState<AdminMatchSummary | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<AdminMatchSummary | null>(null);
  const [toast, setToast] = useState<{ kind: 'success' | 'error'; msg: string } | null>(null);

  const query = useAdminMatches({
    status: statusFilter || undefined,
    search: search.trim() || undefined,
    include_archived: includeArchived,
  });
  const createMutation = useCreateAdminMatch();
  const updateMutation = useUpdateAdminMatch();
  const deleteMutation = useDeleteAdminMatch();

  const matches = query.data?.matches ?? [];

  const handleSave = async (payload: AdminMatchCreatePayload) => {
    if (editingMatch) {
      await updateMutation.mutateAsync({ matchId: editingMatch.id, payload });
      setToast({ kind: 'success', msg: `Updated match "${editingMatch.name}".` });
    } else {
      const created = await createMutation.mutateAsync(payload);
      setToast({ kind: 'success', msg: `Created match "${created.name}".` });
    }
    setModalOpen(false);
    setEditingMatch(null);
  };

  const handleArchive = async () => {
    if (!archiveTarget) return;
    try {
      await deleteMutation.mutateAsync({ matchId: archiveTarget.id, permanent: false });
      setToast({ kind: 'success', msg: `Archived match "${archiveTarget.name}".` });
    } catch (err: unknown) {
      setToast({
        kind: 'error',
        msg: err instanceof Error ? err.message : 'Unable to archive match.',
      });
    } finally {
      setArchiveTarget(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Badge variant="electric">CRUD & Lifecycle</Badge>
          <h1 className="mt-2 text-2xl font-bold text-white sm:text-3xl">Match Management</h1>
          <p className="mt-1 text-sm text-[#d9d5c3]">
            Create, edit, filter, and safely archive matches across T20, ODI, and Test formats.
          </p>
        </div>
        <Button
          variant="gold"
          size="sm"
          leftIcon={<Plus className="h-4 w-4" />}
          onClick={() => {
            setEditingMatch(null);
            setModalOpen(true);
          }}
        >
          New Match
        </Button>
      </div>

      {toast && (
        <div
          role={toast.kind === 'error' ? 'alert' : 'status'}
          className={`flex items-center justify-between gap-2 rounded-xl border px-4 py-3 text-xs font-medium ${
            toast.kind === 'error'
              ? 'border-[#d7372f]/40 bg-[#d7372f]/12 text-[#f9a8aa]'
              : 'border-[#ffc933]/35 bg-[#ffc933]/12 text-[#ffecb3]'
          }`}
        >
          <span className="inline-flex items-center gap-2">
            {toast.kind === 'error' ? (
              <AlertCircle className="h-4 w-4" />
            ) : (
              <CheckCircle2 className="h-4 w-4" />
            )}
            {toast.msg}
          </span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="text-xs underline opacity-80 hover:opacity-100"
          >
            Dismiss
          </button>
        </div>
      )}

      <Card className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-1 flex-wrap items-center gap-3">
          <div className="w-full sm:w-64">
            <Input
              id="admin-match-search"
              placeholder="Search team, venue, ID..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              leftIcon={<Search className="h-4 w-4" />}
            />
          </div>
          <select
            aria-label="Filter matches by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as MatchStatus | '')}
            className="h-11 rounded-xl border border-[#e9dfc7]/18 bg-[#10241b]/90 px-3 text-xs font-semibold text-white focus:border-[#ffd75e] focus:outline-none"
          >
            <option value="">All Statuses</option>
            <option value="upcoming">Upcoming</option>
            <option value="live">Live</option>
            <option value="completed">Completed</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </div>
        <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[#d9d5c3]">
          <input
            type="checkbox"
            checked={includeArchived}
            onChange={(e) => setIncludeArchived(e.target.checked)}
            className="h-4 w-4 rounded accent-[#ffc933]"
          />
          Show archived
        </label>
      </Card>

      {query.isLoading ? (
        <Card className="space-y-3">
          {[1, 2, 3].map((k) => (
            <Skeleton key={k} className="h-14 w-full" rounded="md" />
          ))}
        </Card>
      ) : query.isError ? (
        <Card className="border-[#d7372f]/35 bg-[#d7372f]/8 p-6 text-center text-sm text-[#f9a8aa]">
          Unable to load matches.
        </Card>
      ) : matches.length === 0 ? (
        <Card className="py-12 text-center text-sm text-[#d9d5c3]">
          No matches found. Create a match to get started.
        </Card>
      ) : (
        <Card className="overflow-x-auto p-0">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-[#e9dfc7]/14 text-[11px] font-semibold uppercase tracking-[0.08em] text-[#93a596]">
              <tr>
                <th className="px-4 py-3">Match</th>
                <th className="px-4 py-3">Format</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Score</th>
                <th className="px-4 py-3">Simulator</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#e9dfc7]/10">
              {matches.map((match) => (
                <tr key={match.id} className="hover:bg-white/[0.02]">
                  <td className="px-4 py-3.5">
                    <p className="font-semibold text-white">
                      {match.team_a.short_name} vs {match.team_b.short_name}
                      {match.is_archived && (
                        <Badge variant="neutral" className="ml-2 px-1.5 py-0 text-[9px]">
                          Archived
                        </Badge>
                      )}
                    </p>
                    <p className="text-xs text-[#93a596]">
                      {match.venue} • ID: {match.id}
                    </p>
                  </td>
                  <td className="px-4 py-3.5 text-xs font-semibold text-[#e2decd]">
                    {match.match_format}
                  </td>
                  <td className="px-4 py-3.5">
                    <Badge
                      variant={
                        match.status === 'live'
                          ? 'live'
                          : match.status === 'upcoming'
                            ? 'gold'
                            : match.status === 'completed'
                              ? 'success'
                              : 'neutral'
                      }
                      pulse={match.status === 'live'}
                    >
                      {match.status}
                    </Badge>
                  </td>
                  <td className="kb-tabular px-4 py-3.5 text-xs font-semibold text-white">
                    {match.score}/{match.wickets}{' '}
                    <span className="font-normal text-[#93a596]">({match.overs})</span>
                  </td>
                  <td className="px-4 py-3.5">
                    <Badge
                      variant={
                        match.simulator_state === 'running'
                          ? 'success'
                          : match.simulator_state === 'paused'
                            ? 'gold'
                            : 'neutral'
                      }
                    >
                      {match.simulator_state}
                    </Badge>
                  </td>
                  <td className="px-4 py-3.5 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <Link to={`/admin/live?matchId=${encodeURIComponent(match.id)}`}>
                        <Button variant="ghost" size="sm" aria-label={`Control ${match.id}`}>
                          <Radio className="h-4 w-4 text-[#e9dfc7]" />
                        </Button>
                      </Link>
                      <Button
                        variant="ghost"
                        size="sm"
                        aria-label={`Edit ${match.id}`}
                        onClick={() => {
                          setEditingMatch(match);
                          setModalOpen(true);
                        }}
                      >
                        <Edit3 className="h-4 w-4 text-[#e2b779]" />
                      </Button>
                      {!match.is_archived && (
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-label={`Archive ${match.id}`}
                          onClick={() => setArchiveTarget(match)}
                        >
                          <Archive className="h-4 w-4 text-[#f47d80]" />
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      <MatchFormModal
        open={modalOpen}
        editingMatch={editingMatch}
        isSubmitting={createMutation.isPending || updateMutation.isPending}
        onClose={() => {
          setModalOpen(false);
          setEditingMatch(null);
        }}
        onSubmit={handleSave}
      />

      <ConfirmDialog
        open={Boolean(archiveTarget)}
        title="Archive Match"
        description={`Archive "${archiveTarget?.name}"? Its simulator will stop safely, and historical balls and predictions will remain preserved.`}
        confirmLabel="Archive"
        isLoading={deleteMutation.isPending}
        onCancel={() => setArchiveTarget(null)}
        onConfirm={() => void handleArchive()}
      />
    </div>
  );
}
