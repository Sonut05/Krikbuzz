import { useState } from 'react';
import { Activity, AlertCircle, Trophy } from 'lucide-react';
import { Badge, Card, Input, Skeleton } from '@/components/ui';
import { useAdminMatches, useAdminPredictions } from '@/hooks/useAdmin';
import type { PredictionStatus } from '@/types/prediction';

export function AdminPredictionsPage() {
  const [matchId, setMatchId] = useState('');
  const [userId, setUserId] = useState('');
  const [statusFilter, setStatusFilter] = useState<PredictionStatus | ''>('');

  const matchesQuery = useAdminMatches({ include_archived: true });
  const predsQuery = useAdminPredictions({
    match_id: matchId || undefined,
    user_id: userId.trim() || undefined,
    status: statusFilter || undefined,
    limit: 50,
    offset: 0,
  });

  const summary = predsQuery.data?.summary;
  const predictions = predsQuery.data?.predictions ?? [];

  return (
    <div className="space-y-6">
      <div>
        <Badge variant="gold">Read-Only Audit</Badge>
        <h1 className="mt-2 text-2xl font-bold text-white sm:text-3xl">Prediction Monitoring</h1>
        <p className="mt-1 text-sm text-[#d9d5c3]">
          Inspect prediction lifecycle and automatic over scoring. Manual point editing is disabled
          to preserve audit integrity.
        </p>
      </div>

      {summary && (
        <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {[
            { label: 'Total', value: summary.total, tone: 'text-white' },
            { label: 'Pending', value: summary.pending, tone: 'text-[#e9dfc7]' },
            { label: 'Locked', value: summary.locked, tone: 'text-[#e2b779]' },
            { label: 'Scored', value: summary.scored, tone: 'text-[#ffc933]' },
            { label: 'Exact', value: summary.correct, tone: 'text-[#ffd75e]' },
            { label: 'Points', value: summary.total_points_awarded, tone: 'text-[#e2b779]' },
          ].map((stat) => (
            <Card key={stat.label} className="p-3.5 text-center">
              <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[#93a596]">
                {stat.label}
              </p>
              <p className={`kb-tabular mt-1 font-[family-name:var(--font-display)] text-2xl font-bold ${stat.tone}`}>
                {stat.value}
              </p>
            </Card>
          ))}
        </div>
      )}

      <Card className="grid gap-3 sm:grid-cols-3">
        <select
          aria-label="Filter by match"
          value={matchId}
          onChange={(e) => setMatchId(e.target.value)}
          className="h-11 rounded-xl border border-[#e9dfc7]/18 bg-[#10241b]/90 px-3 text-xs font-semibold text-white"
        >
          <option value="">All Matches</option>
          {(matchesQuery.data?.matches ?? []).map((m) => (
            <option key={m.id} value={m.id}>
              {m.team_a.short_name} vs {m.team_b.short_name} ({m.id})
            </option>
          ))}
        </select>

        <Input
          id="admin-pred-user-filter"
          placeholder="Filter by User UUID..."
          value={userId}
          onChange={(e) => setUserId(e.target.value)}
        />

        <select
          aria-label="Filter by prediction status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as PredictionStatus | '')}
          className="h-11 rounded-xl border border-[#e9dfc7]/18 bg-[#10241b]/90 px-3 text-xs font-semibold text-white"
        >
          <option value="">All Statuses</option>
          <option value="pending">Pending</option>
          <option value="locked">Locked</option>
          <option value="scored">Scored</option>
        </select>
      </Card>

      {predsQuery.isLoading ? (
        <Card className="space-y-3">
          {[1, 2, 3].map((k) => (
            <Skeleton key={k} className="h-12 w-full" rounded="md" />
          ))}
        </Card>
      ) : predsQuery.isError ? (
        <Card className="flex items-center justify-center gap-2 border-[#d7372f]/35 bg-[#d7372f]/8 py-8 text-sm text-[#f9a8aa]">
          <AlertCircle className="h-4 w-4" />
          Unable to load predictions (check UUID filter format).
        </Card>
      ) : predictions.length === 0 ? (
        <Card className="py-12 text-center text-sm text-[#d9d5c3]">
          <Activity className="mx-auto mb-2 h-6 w-6 text-[#e9dfc7]" />
          No predictions match the active filters.
        </Card>
      ) : (
        <Card className="overflow-x-auto p-0">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-[#e9dfc7]/14 text-[11px] font-semibold uppercase tracking-[0.08em] text-[#93a596]">
              <tr>
                <th className="px-4 py-3">User</th>
                <th className="px-4 py-3">Match</th>
                <th className="px-4 py-3">Over</th>
                <th className="px-4 py-3">Bucket</th>
                <th className="px-4 py-3 text-right">Actual</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Points</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#e9dfc7]/10">
              {predictions.map((p) => (
                <tr key={p.id} className="hover:bg-white/[0.02]">
                  <td className="px-4 py-3">
                    <p className="font-semibold text-white">{p.user_name}</p>
                    <p className="text-[11px] text-[#93a596]">{p.user_email}</p>
                  </td>
                  <td className="px-4 py-3 text-xs text-[#e2decd]">{p.match_id}</td>
                  <td className="kb-tabular px-4 py-3 text-xs text-white">
                    Inn {p.innings_number} • Ov {p.over_number + 1}
                  </td>
                  <td className="px-4 py-3">
                    <Badge variant="electric">{p.predicted_bucket}</Badge>
                  </td>
                  <td className="kb-tabular px-4 py-3 text-right text-xs text-[#e2decd]">
                    {p.actual_runs !== null ? p.actual_runs : '—'}
                  </td>
                  <td className="px-4 py-3">
                    <Badge
                      variant={
                        p.status === 'scored'
                          ? 'success'
                          : p.status === 'locked'
                            ? 'gold'
                            : 'neutral'
                      }
                    >
                      {p.status}
                    </Badge>
                  </td>
                  <td className="kb-tabular px-4 py-3 text-right font-[family-name:var(--font-display)] font-bold text-[#e2b779]">
                    <span className="inline-flex items-center gap-1">
                      <Trophy className="h-3.5 w-3.5" />
                      {p.points}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}
