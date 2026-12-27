import { useCallback, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { AlertCircle, Award, ChevronLeft, ChevronRight, RefreshCw, Trophy } from 'lucide-react';
import { EmptyState } from '@/components/common/EmptyState';
import { PageHeader } from '@/components/common/PageHeader';
import { Badge, Button, Card, Skeleton } from '@/components/ui';
import { useAuth } from '@/hooks/useAuth';
import { useLiveMatchSocket } from '@/hooks/useLiveMatchSocket';
import { useLeaderboard } from '@/hooks/usePredictions';
import { cn } from '@/utils/cn';

const PAGE_SIZE = 20;

export function LeaderboardPage() {
  const matchId = 'demo';
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [page, setPage] = useState(0);

  const offset = page * PAGE_SIZE;
  const leaderboardQuery = useLeaderboard(matchId, PAGE_SIZE, offset);

  const handlePredictionScored = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ['matches', matchId, 'leaderboard'] });
  }, [queryClient, matchId]);

  useLiveMatchSocket({
    matchId,
    enabled: true,
    onPredictionScored: handlePredictionScored,
  });

  const entries = leaderboardQuery.data?.entries ?? [];
  const total = leaderboardQuery.data?.total ?? 0;
  const topThree = page === 0 ? entries.slice(0, 3) : [];
  const hasNext = offset + PAGE_SIZE < total;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Global Standings"
        eyebrowVariant="gold"
        title="Leaderboard"
        description="Ranked by total points, exact predictions, and display name. Refreshes automatically when overs are scored."
        actions={
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void leaderboardQuery.refetch()}
            leftIcon={
              <RefreshCw
                className={`h-4 w-4 ${leaderboardQuery.isFetching ? 'animate-spin' : ''}`}
              />
            }
          >
            Refresh
          </Button>
        }
      />

      {leaderboardQuery.isLoading ? (
        <Card className="space-y-3">
          {[1, 2, 3, 4, 5].map((row) => (
            <Skeleton key={row} className="h-12 w-full" rounded="md" />
          ))}
        </Card>
      ) : leaderboardQuery.isError ? (
        <Card className="flex flex-col items-center gap-3 border-[#d7372f]/35 bg-[#d7372f]/8 py-10 text-center">
          <AlertCircle className="h-7 w-7 text-[#f47d80]" />
          <p className="text-sm text-[#f9a8aa]">Unable to load leaderboard standings.</p>
          <Button variant="secondary" size="sm" onClick={() => void leaderboardQuery.refetch()}>
            Try Again
          </Button>
        </Card>
      ) : entries.length === 0 ? (
        <EmptyState
          icon={<Trophy className="h-6 w-6" />}
          title="No Scored Predictions Yet"
          description="Submit predictions before an over begins. Rankings appear here as soon as the first over is scored."
        />
      ) : (
        <>
          {/* Top 3 Podium Highlight */}
          {topThree.length > 0 && (
            <div className="grid gap-4 sm:grid-cols-3">
              {topThree.map((entry) => {
                const isFirst = entry.rank === 1;
                const isSecond = entry.rank === 2;
                const isMe = user?.id === entry.user_id;
                return (
                  <Card
                    key={entry.user_id}
                    variant={isFirst ? 'accent' : 'default'}
                    className={cn(
                      'flex flex-col items-center gap-2.5 py-7 text-center',
                      isMe && 'ring-2 ring-[#ffd75e]',
                    )}
                  >
                    <Badge variant={isFirst ? 'gold' : isSecond ? 'electric' : 'neutral'}>
                      #{entry.rank} Rank
                    </Badge>
                    <p className="text-lg font-bold text-white">
                      {entry.display_name}
                      {isMe && (
                        <span className="ml-1.5 text-xs font-semibold text-[#e9dfc7]">(You)</span>
                      )}
                    </p>
                    <p className="kb-tabular font-[family-name:var(--font-display)] text-3xl font-bold text-[#e2b779]">
                      {entry.total_points} pts
                    </p>
                    <p className="text-xs text-[#d9d5c3]">
                      {entry.correct_predictions}/{entry.total_predictions} exact
                    </p>
                  </Card>
                );
              })}
            </div>
          )}

          {/* Full Standings Table */}
          <Card className="space-y-3">
            <div className="mb-2 flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <Award className="h-4.5 w-4.5 text-[#e2b779]" />
                <span>Match Standings</span>
              </div>
              <span className="text-xs text-[#93a596]">{total} ranked fan(s)</span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-[#e9dfc7]/14 text-[11px] font-semibold uppercase tracking-[0.08em] text-[#93a596]">
                  <tr>
                    <th className="py-2.5 pr-3">Rank</th>
                    <th className="py-2.5 pr-3">Player</th>
                    <th className="py-2.5 pr-3 text-right">Exact</th>
                    <th className="py-2.5 pr-3 text-right">Total</th>
                    <th className="py-2.5 text-right">Points</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e9dfc7]/10">
                  {entries.map((entry) => {
                    const isMe = user?.id === entry.user_id;
                    return (
                      <tr
                        key={entry.user_id}
                        data-testid={isMe ? 'leaderboard-current-user' : undefined}
                        className={cn(
                          'transition-colors',
                          isMe
                            ? 'bg-[#ffc933]/18 text-white'
                            : 'hover:bg-white/[0.03] text-[#d6e2f7]',
                        )}
                      >
                        <td className="kb-tabular py-3 pr-3 font-bold">
                          <span
                            className={cn(
                              entry.rank === 1 && 'text-[#e2b779]',
                              entry.rank === 2 && 'text-[#e9dfc7]',
                              entry.rank === 3 && 'text-[#e2decd]',
                            )}
                          >
                            #{entry.rank}
                          </span>
                        </td>
                        <td className="py-3 pr-3 font-semibold text-white">
                          {entry.display_name}
                          {isMe && (
                            <Badge variant="electric" className="ml-2 px-2 py-0.5 text-[10px]">
                              You
                            </Badge>
                          )}
                        </td>
                        <td className="kb-tabular py-3 pr-3 text-right">
                          {entry.correct_predictions}
                        </td>
                        <td className="kb-tabular py-3 pr-3 text-right">
                          {entry.total_predictions}
                        </td>
                        <td className="kb-tabular py-3 text-right font-[family-name:var(--font-display)] text-lg font-bold text-[#e2b779]">
                          {entry.total_points}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {total > PAGE_SIZE && (
              <div className="flex items-center justify-between border-t border-[#e9dfc7]/12 pt-4">
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={page === 0}
                  onClick={() => setPage((p) => Math.max(0, p - 1))}
                  leftIcon={<ChevronLeft className="h-4 w-4" />}
                >
                  Previous
                </Button>
                <span className="kb-tabular text-xs text-[#d9d5c3]">
                  Page {page + 1} of {Math.max(1, Math.ceil(total / PAGE_SIZE))}
                </span>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={!hasNext}
                  onClick={() => setPage((p) => p + 1)}
                  rightIcon={<ChevronRight className="h-4 w-4" />}
                >
                  Next
                </Button>
              </div>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
