import { useCallback, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Flame,
  Lock,
  Sparkles,
  Trophy,
} from 'lucide-react';
import { EmptyState } from '@/components/common/EmptyState';
import { PageHeader } from '@/components/common/PageHeader';
import { Badge, Button, Card, Skeleton } from '@/components/ui';
import { useAuth } from '@/hooks/useAuth';
import { useLiveMatchSocket } from '@/hooks/useLiveMatchSocket';
import { useMatchDetail } from '@/hooks/useMatches';
import { useMyPredictions, useSubmitPrediction } from '@/hooks/usePredictions';
import type { LiveScoreSnapshot } from '@/types/match';
import type { PredictionBucket, PredictionStatus } from '@/types/prediction';
import { cn } from '@/utils/cn';

const BUCKETS: Array<{ value: PredictionBucket; label: string; hint: string }> = [
  { value: '0-5', label: '0–5 Runs', hint: 'Tight bowling over' },
  { value: '6-10', label: '6–10 Runs', hint: 'Balanced scoring over' },
  { value: '11+', label: '11+ Runs', hint: 'Big hitting over' },
];

function statusVariant(status: PredictionStatus): 'success' | 'gold' | 'electric' {
  if (status === 'scored') return 'success';
  if (status === 'locked') return 'gold';
  return 'electric';
}

export function PredictionsPage() {
  const matchId = 'demo';
  const { isAuthenticated } = useAuth();
  const queryClient = useQueryClient();

  const detailQuery = useMatchDetail(matchId, false);
  const myPredsQuery = useMyPredictions(matchId, isAuthenticated);
  const submitMutation = useSubmitPrediction(matchId);

  const [selectedBucket, setSelectedBucket] = useState<PredictionBucket | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; message: string } | null>(
    null,
  );

  const match = detailQuery.data;
  const initialSnapshot = useMemo<LiveScoreSnapshot | null>(() => {
    if (!match) return null;
    return {
      score: match.score,
      wickets: match.wickets,
      legal_balls: match.legal_balls,
      extras: match.extras,
      overs: match.overs,
      run_rate: match.run_rate,
      current_innings: match.current_innings,
      last_seq: match.last_seq,
      batting_team: match.current_innings_summary?.batting_team,
      bowling_team: match.current_innings_summary?.bowling_team,
    };
  }, [match]);

  const handlePredictionScored = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ['matches', matchId, 'predictions', 'me'] });
    void queryClient.invalidateQueries({ queryKey: ['matches', matchId, 'leaderboard'] });
    void queryClient.invalidateQueries({ queryKey: ['matches', matchId] });
  }, [queryClient, matchId]);

  const ws = useLiveMatchSocket({
    matchId,
    initialSeq: 0,
    initialSnapshot,
    enabled: Boolean(match),
    onPredictionScored: handlePredictionScored,
  });

  const liveScore = ws.snapshot ?? initialSnapshot;

  // Determine the upcoming unlocked over from server-backed state + live balls.
  const { targetInnings, targetOver, overAlreadyStarted } = useMemo(() => {
    if (!match || !liveScore) {
      return { targetInnings: 1, targetOver: 1, overAlreadyStarted: false };
    }
    const inn = liveScore.current_innings;
    const currentOverFromLegal = Math.floor(liveScore.legal_balls / 6);
    const highestBallOverInCurrentInnings = ws.balls
      .filter((b) => b.innings === inn)
      .reduce((max, b) => Math.max(max, b.over), -1);

    const activeOver = Math.max(currentOverFromLegal, highestBallOverInCurrentInnings);
    const nextOver =
      liveScore.legal_balls === 0 && highestBallOverInCurrentInnings < 0 ? 0 : activeOver + 1;

    if (nextOver >= match.overs_limit) {
      return { targetInnings: inn + 1, targetOver: 0, overAlreadyStarted: false };
    }

    const started = ws.balls.some((b) => b.innings === inn && b.over === nextOver);
    return { targetInnings: inn, targetOver: nextOver, overAlreadyStarted: started };
  }, [match, liveScore, ws.balls]);

  const predictions = myPredsQuery.data?.predictions ?? [];
  const existingForTarget = useMemo(
    () =>
      predictions.find(
        (p) => p.innings_number === targetInnings && p.over_number === targetOver,
      ) ?? null,
    [predictions, targetInnings, targetOver],
  );

  const totalPoints = useMemo(
    () => predictions.reduce((sum, p) => sum + p.points, 0),
    [predictions],
  );
  const scoredCount = useMemo(
    () => predictions.filter((p) => p.status === 'scored').length,
    [predictions],
  );
  const exactCount = useMemo(
    () => predictions.filter((p) => p.status === 'scored' && p.points === 10).length,
    [predictions],
  );

  const isLocked = overAlreadyStarted || Boolean(existingForTarget);

  const handleSubmit = async () => {
    setFeedback(null);
    if (!selectedBucket) {
      setFeedback({ kind: 'error', message: 'Select a run bucket before submitting.' });
      return;
    }

    try {
      const created = await submitMutation.mutateAsync({
        innings: targetInnings,
        over: targetOver,
        bucket: selectedBucket,
      });
      setFeedback({
        kind: 'success',
        message: `Locked in ${created.predicted_bucket} runs for Innings ${created.innings_number}, Over ${created.over_number + 1}!`,
      });
      setSelectedBucket(null);
    } catch (err: unknown) {
      setFeedback({
        kind: 'error',
        message: err instanceof Error ? err.message : 'Unable to submit prediction.',
      });
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Interactive Contests"
        eyebrowVariant="gold"
        title="Predictions"
        description="Predict total runs (including extras) for the upcoming over. 10 pts exact • 3 pts adjacent • 0 pts otherwise."
        actions={
          <Link to="/leaderboard">
            <Button variant="secondary" size="sm" leftIcon={<Trophy className="h-4 w-4 text-[#e2b779]" />}>
              Leaderboard
            </Button>
          </Link>
        }
      />

      {/* Stats Row */}
      <div className="grid gap-4 sm:grid-cols-3">
        {[
          { label: 'Total Points', value: isAuthenticated ? String(totalPoints) : '--', icon: Trophy },
          { label: 'Exact Calls', value: isAuthenticated ? String(exactCount) : '--', icon: Sparkles },
          { label: 'Overs Scored', value: isAuthenticated ? String(scoredCount) : '--', icon: Flame },
        ].map(({ label, value, icon: Icon }) => (
          <Card key={label} className="flex items-center justify-between">
            <div className="space-y-1">
              <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[#93a596]">
                {label}
              </p>
              <p className="kb-tabular font-[family-name:var(--font-display)] text-3xl font-bold text-white">
                {value}
              </p>
            </div>
            <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#e8bd7a]/30 bg-[#e8bd7a]/12 text-[#e2b779]">
              <Icon className="h-5 w-5" />
            </span>
          </Card>
        ))}
      </div>

      {/* Live Match & Prediction Submission Card */}
      {detailQuery.isLoading ? (
        <Card variant="accent" className="space-y-4">
          <Skeleton className="h-6 w-48" rounded="full" />
          <Skeleton className="h-12 w-full" rounded="md" />
          <Skeleton className="h-24 w-full" rounded="md" />
        </Card>
      ) : detailQuery.isError || !match || !liveScore ? (
        <Card className="flex flex-col items-center gap-3 border-[#d7372f]/35 bg-[#d7372f]/8 py-10 text-center">
          <AlertCircle className="h-7 w-7 text-[#f47d80]" />
          <p className="text-sm text-[#f9a8aa]">Unable to load live match data for predictions.</p>
          <Button variant="secondary" size="sm" onClick={() => void detailQuery.refetch()}>
            Retry
          </Button>
        </Card>
      ) : (
        <Card variant="accent" className="space-y-6 p-6 sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e9dfc7]/14 pb-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="live" pulse>
                  {match.team_a.short_name} vs {match.team_b.short_name}
                </Badge>
                <Badge variant="electric">
                  Score {liveScore.score}/{liveScore.wickets} ({liveScore.overs} ov)
                </Badge>
              </div>
              <h2 className="pt-1 text-xl font-bold text-white sm:text-2xl">
                Predict Innings {targetInnings}, Over {targetOver + 1}
              </h2>
            </div>

            <Badge
              variant={isLocked ? 'gold' : 'success'}
              pulse={!isLocked}
              data-testid="prediction-lock-badge"
            >
              {isLocked ? (
                <span className="inline-flex items-center gap-1">
                  <Lock className="h-3 w-3" />
                  {existingForTarget ? 'Submitted' : 'Locked'}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3 w-3" />
                  Open
                </span>
              )}
            </Badge>
          </div>

          {!isAuthenticated ? (
            <div className="flex flex-col items-start justify-between gap-4 rounded-2xl border border-[#ffd75e]/28 bg-[#10241b]/80 p-5 sm:flex-row sm:items-center">
              <div className="space-y-1">
                <p className="text-sm font-semibold text-white">Sign in to lock in your pick</p>
                <p className="text-xs text-[#d9d5c3]">
                  Only authenticated fans can submit predictions and earn leaderboard points.
                </p>
              </div>
              <Link to="/login">
                <Button variant="gold" size="sm">
                  Login to Predict
                </Button>
              </Link>
            </div>
          ) : (
            <div className="space-y-4">
              <div
                role="radiogroup"
                aria-label="Predicted runs bucket"
                className="grid gap-3 sm:grid-cols-3"
              >
                {BUCKETS.map((bucket) => {
                  const isSelected =
                    (existingForTarget?.predicted_bucket ?? selectedBucket) === bucket.value;
                  return (
                    <button
                      key={bucket.value}
                      type="button"
                      role="radio"
                      aria-checked={isSelected}
                      disabled={isLocked || submitMutation.isPending}
                      onClick={() => {
                        setSelectedBucket(bucket.value);
                        setFeedback(null);
                      }}
                      className={cn(
                        'cursor-pointer rounded-2xl border p-4 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffd75e] disabled:cursor-not-allowed disabled:opacity-65',
                        isSelected
                          ? 'border-[#e2b779] bg-gradient-to-br from-[#e8bd7a]/22 to-[#ffc933]/18 shadow-[0_0_24px_rgba(232,189,122,0.22)]'
                          : 'border-[#e9dfc7]/20 bg-[#10241b]/80 hover:border-[#ffd75e]/50 hover:bg-[#1c392b]',
                      )}
                    >
                      <p className="font-[family-name:var(--font-display)] text-2xl font-bold text-white">
                        {bucket.label}
                      </p>
                      <p className="mt-1 text-xs text-[#d9d5c3]">{bucket.hint}</p>
                    </button>
                  );
                })}
              </div>

              {feedback && (
                <div
                  role={feedback.kind === 'error' ? 'alert' : 'status'}
                  className={cn(
                    'flex items-center gap-2 rounded-xl border px-4 py-3 text-xs font-medium',
                    feedback.kind === 'error'
                      ? 'border-[#d7372f]/40 bg-[#d7372f]/12 text-[#f9a8aa]'
                      : 'border-[#ffc933]/35 bg-[#ffc933]/12 text-[#ffecb3]',
                  )}
                >
                  {feedback.kind === 'error' ? (
                    <AlertCircle className="h-4 w-4 shrink-0" />
                  ) : (
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                  )}
                  <span>{feedback.message}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-[#93a596]">
                  Locking is enforced server-side when the first ball (including wides/no-balls) is
                  committed.
                </p>
                <Button
                  variant="gold"
                  disabled={isLocked || submitMutation.isPending}
                  onClick={() => void handleSubmit()}
                >
                  {submitMutation.isPending
                    ? 'Submitting...'
                    : existingForTarget
                      ? `Predicted: ${existingForTarget.predicted_bucket}`
                      : overAlreadyStarted
                        ? 'Over Locked'
                        : 'Submit Prediction'}
                </Button>
              </div>
            </div>
          )}
        </Card>
      )}

      {/* Previous Predictions */}
      {isAuthenticated && (
        <div className="space-y-4">
          <h2 className="text-xl font-bold text-white">Your Predictions</h2>
          {myPredsQuery.isLoading ? (
            <Card className="space-y-3">
              {[1, 2, 3].map((row) => (
                <Skeleton key={row} className="h-12 w-full" rounded="md" />
              ))}
            </Card>
          ) : myPredsQuery.isError ? (
            <Card className="border-[#d7372f]/35 bg-[#d7372f]/8 p-5 text-sm text-[#f9a8aa]">
              Unable to load your previous predictions.
            </Card>
          ) : predictions.length === 0 ? (
            <EmptyState
              icon={<Trophy className="h-6 w-6" />}
              title="No Predictions Yet"
              description="Submit your first over prediction above to start earning points."
            />
          ) : (
            <Card className="space-y-2.5">
              {predictions.map((pred) => (
                <div
                  key={pred.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#e9dfc7]/12 bg-[#10241b]/75 px-4 py-3"
                >
                  <div className="space-y-0.5">
                    <p className="text-sm font-semibold text-white">
                      Innings {pred.innings_number} • Over {pred.over_number + 1}
                    </p>
                    <p className="text-xs text-[#d9d5c3]">
                      Picked <strong className="text-[#e9dfc7]">{pred.predicted_bucket}</strong>
                      {pred.actual_runs !== null
                        ? ` • Actual: ${pred.actual_runs} run${pred.actual_runs === 1 ? '' : 's'}`
                        : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <Badge variant={statusVariant(pred.status)}>{pred.status}</Badge>
                    <span className="kb-tabular min-w-[54px] text-right font-[family-name:var(--font-display)] text-lg font-bold text-[#e2b779]">
                      +{pred.points}
                    </span>
                  </div>
                </div>
              ))}
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
