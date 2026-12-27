import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Pause, Play, Radio, Square, Zap } from 'lucide-react';
import { ConfirmDialog } from '@/components/admin/ConfirmDialog';
import { Badge, Button, Card, Skeleton } from '@/components/ui';
import {
  useAdminMatchDetail,
  useAdminMatches,
  useControlAdminSimulator,
} from '@/hooks/useAdmin';
import { useSimulateBall } from '@/hooks/useMatches';

export function AdminLiveControlPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const listQuery = useAdminMatches({ include_archived: false });
  const matches = listQuery.data?.matches ?? [];

  const initialId = searchParams.get('matchId') || 'demo';
  const [selectedId, setSelectedId] = useState(initialId);
  const [confirmStop, setConfirmStop] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (matches.length > 0 && !matches.some((m) => m.id === selectedId)) {
      setSelectedId(matches[0].id);
    }
  }, [matches, selectedId]);

  const detailQuery = useAdminMatchDetail(selectedId, 3_000);
  const controlMutation = useControlAdminSimulator();
  const stepMutation = useSimulateBall(selectedId);

  const match = detailQuery.data;

  const runAction = async (action: 'start' | 'pause' | 'resume' | 'stop') => {
    setFeedback(null);
    try {
      const res = await controlMutation.mutateAsync({ matchId: selectedId, action });
      setFeedback(res.message);
    } catch (err: unknown) {
      setFeedback(err instanceof Error ? err.message : 'Simulator action failed.');
    } finally {
      setConfirmStop(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Badge variant="live" pulse>
            Live Operations
          </Badge>
          <h1 className="mt-2 text-2xl font-bold text-white sm:text-3xl">Live Match Control</h1>
          <p className="mt-1 text-sm text-[#d9d5c3]">
            Control the existing cricket simulator engine without duplicating scoring or WebSocket logic.
          </p>
        </div>

        <select
          aria-label="Select match to control"
          value={selectedId}
          onChange={(e) => {
            setSelectedId(e.target.value);
            setSearchParams({ matchId: e.target.value });
          }}
          className="h-10 rounded-xl border border-[#e9dfc7]/22 bg-[#10241b] px-3 text-sm font-semibold text-white"
        >
          {matches.map((m) => (
            <option key={m.id} value={m.id}>
              {m.team_a.short_name} vs {m.team_b.short_name} ({m.id})
            </option>
          ))}
        </select>
      </div>

      {feedback && (
        <div
          role="status"
          className="rounded-xl border border-[#ffd75e]/35 bg-[#ffc933]/12 px-4 py-2.5 text-xs font-medium text-[#f6f1e1]"
        >
          {feedback}
        </div>
      )}

      {detailQuery.isLoading || !match ? (
        <Card className="space-y-4">
          <Skeleton className="h-12 w-60" rounded="md" />
          <Skeleton className="h-24 w-full" rounded="md" />
        </Card>
      ) : (
        <>
          <Card variant="accent" className="space-y-6 p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant={match.status === 'live' ? 'live' : 'gold'}>
                    Match: {match.status}
                  </Badge>
                  <Badge
                    variant={
                      match.simulator_state === 'running'
                        ? 'success'
                        : match.simulator_state === 'paused'
                          ? 'gold'
                          : 'neutral'
                    }
                    pulse={match.simulator_state === 'running'}
                  >
                    Simulator: {match.simulator_state}
                  </Badge>
                </div>
                <h2 className="pt-1 text-xl font-bold text-white">{match.name}</h2>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  disabled={controlMutation.isPending || match.simulator_state === 'running'}
                  onClick={() => void runAction('start')}
                  leftIcon={<Play className="h-3.5 w-3.5" />}
                >
                  Start
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={controlMutation.isPending || match.simulator_state !== 'running'}
                  onClick={() => void runAction('pause')}
                  leftIcon={<Pause className="h-3.5 w-3.5" />}
                >
                  Pause
                </Button>
                <Button
                  variant="gold"
                  size="sm"
                  disabled={controlMutation.isPending || match.simulator_state !== 'paused'}
                  onClick={() => void runAction('resume')}
                  leftIcon={<Radio className="h-3.5 w-3.5" />}
                >
                  Resume
                </Button>
                <Button
                  variant="danger"
                  size="sm"
                  disabled={controlMutation.isPending || match.simulator_state === 'stopped'}
                  onClick={() => setConfirmStop(true)}
                  leftIcon={<Square className="h-3.5 w-3.5" />}
                >
                  Stop
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={stepMutation.isPending}
                  onClick={() => {
                    stepMutation.mutate(undefined, {
                      onSuccess: () => void detailQuery.refetch(),
                    });
                  }}
                  leftIcon={<Zap className="h-3.5 w-3.5 text-[#e2b779]" />}
                >
                  Step 1 Ball
                </Button>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-4">
              {[
                { label: 'Innings', value: match.current_innings },
                { label: 'Score', value: `${match.score}/${match.wickets}` },
                { label: 'Overs', value: match.overs },
                { label: 'Last Seq', value: `#${match.last_seq}` },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="rounded-xl border border-[#e9dfc7]/16 bg-[#10241b]/80 p-4 text-center"
                >
                  <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#93a596]">
                    {stat.label}
                  </p>
                  <p className="kb-tabular mt-1 font-[family-name:var(--font-display)] text-2xl font-bold text-white">
                    {stat.value}
                  </p>
                </div>
              ))}
            </div>
          </Card>

          <Card className="space-y-3">
            <h3 className="text-base font-bold text-white">Recent Ball-by-Ball Events</h3>
            {match.recent_balls.length === 0 ? (
              <p className="py-6 text-center text-sm text-[#93a596]">No deliveries bowled yet.</p>
            ) : (
              <div className="space-y-2">
                {match.recent_balls.map((ball) => (
                  <div
                    key={ball.seq}
                    className="flex items-center justify-between gap-3 rounded-xl border border-[#e9dfc7]/10 bg-[#10241b]/70 px-4 py-2.5 text-xs"
                  >
                    <div className="space-y-0.5">
                      <p className="font-semibold text-white">
                        Seq #{ball.seq} • Over {ball.over_number}.{ball.ball_number} — {ball.bowler}{' '}
                        to {ball.batter}
                      </p>
                      <p className="text-[#d9d5c3]">
                        Batter: {ball.runs_batter} • Extras: {ball.extras}
                        {ball.extra_type ? ` (${ball.extra_type})` : ''}
                        {ball.wicket ? ` • WICKET (${ball.dismissal_type ?? 'out'})` : ''}
                      </p>
                    </div>
                    <Badge variant={ball.wicket ? 'live' : ball.is_legal ? 'electric' : 'gold'}>
                      +{ball.total_runs}
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </>
      )}

      <ConfirmDialog
        open={confirmStop}
        title="Stop Match Simulation"
        description={`Stop the simulator loop for "${match?.id}"? All persisted deliveries, sequence numbers, and scored predictions stay intact.`}
        confirmLabel="Stop Simulation"
        isLoading={controlMutation.isPending}
        onCancel={() => setConfirmStop(false)}
        onConfirm={() => void runAction('stop')}
      />
    </div>
  );
}
