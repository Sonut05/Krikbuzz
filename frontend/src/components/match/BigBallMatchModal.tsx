import { useQuery } from '@tanstack/react-query';
import { Activity, CalendarDays, Clock, MapPin, Trophy } from 'lucide-react';
import { TeamCrest } from '@/components/common/TeamCrest';
import { Badge, Modal, Skeleton } from '@/components/ui';
import { fetchBigBallScorecard, fetchBigBallState } from '@/services/bigballService';
import type { BigBallMatchItem } from '@/types/bigball';

interface BigBallMatchModalProps {
  match: BigBallMatchItem | null;
  onClose: () => void;
}

interface BigBallStatePayload {
  data?: {
    state?: {
      innings_number?: number;
      batting_team?: { name?: string };
      overs_bowled?: number;
      runs_scored?: number;
      wickets_fallen?: number;
      current_run_rate?: number;
      target?: number | null;
      required_run_rate?: number | null;
      recorded_at?: string;
    } | null;
  };
  meta?: { note?: string; available?: boolean; live?: boolean };
}

export function BigBallMatchModal({ match, onClose }: BigBallMatchModalProps) {
  const stateQuery = useQuery({
    queryKey: ['bigball', 'state', match?.id],
    queryFn: () => fetchBigBallState(match!.id),
    enabled: Boolean(match?.id),
  });
  const scorecardQuery = useQuery({
    queryKey: ['bigball', 'scorecard', match?.id],
    queryFn: () => fetchBigBallScorecard(match!.id),
    enabled: Boolean(match?.id),
  });

  const stData = stateQuery.data as BigBallStatePayload | undefined;
  const st = stData?.data?.state ?? null;

  const scData = scorecardQuery.data as
    | { data?: { innings?: Array<Record<string, unknown>> }; meta?: { note?: string } }
    | undefined;
  const innings = scData?.data?.innings ?? [];

  const kickoffLabel = match?.date
    ? new Date(match.date).toLocaleString(undefined, {
        dateStyle: 'medium',
        timeStyle: 'short',
      })
    : 'Time TBD';

  return (
    <Modal
      open={Boolean(match)}
      onClose={onClose}
      size="lg"
      title={match ? match.name : 'Match Details'}
      description={match?.series ?? 'BigBall Real Cricket Data'}
    >
      {match && (
        <div className="space-y-5">
          {/* Real Head-to-Head Scoreboard */}
          <div className="space-y-3 rounded-2xl border border-slate-400/16 bg-[#10241b] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Badge
                  variant={
                    match.status === 'live'
                      ? 'live'
                      : match.status === 'completed'
                        ? 'success'
                        : 'gold'
                  }
                  pulse={match.status === 'live'}
                >
                  {match.status}
                </Badge>
                <Badge variant="electric">{match.format}</Badge>
              </div>
              {match.result && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#ffc933]">
                  <Trophy className="h-3.5 w-3.5" />
                  {match.result}
                </span>
              )}
            </div>

            <div className="grid gap-3 pt-1 sm:grid-cols-2">
              <div className="flex items-center justify-between rounded-xl border border-slate-400/12 bg-[#173125] px-3.5 py-2.5">
                <div className="flex min-w-0 items-center gap-2.5">
                  <TeamCrest
                    name={match.team_a.name}
                    shortName={match.team_a.short_name}
                    logoUrl={match.team_a.logo_url}
                    size="sm"
                    tone="sky"
                  />
                  <span className="truncate text-sm font-bold text-[#f6f1e1]">
                    {match.team_a.name}
                  </span>
                </div>
                <span className="kb-tabular font-[family-name:var(--font-display)] text-xl font-bold text-[#f6f1e1]">
                  {match.home_score !== null ? match.home_score : '—'}
                </span>
              </div>

              <div className="flex items-center justify-between rounded-xl border border-slate-400/12 bg-[#173125] px-3.5 py-2.5">
                <div className="flex min-w-0 items-center gap-2.5">
                  <TeamCrest
                    name={match.team_b.name}
                    shortName={match.team_b.short_name}
                    logoUrl={match.team_b.logo_url}
                    size="sm"
                    tone="pitch"
                  />
                  <span className="truncate text-sm font-bold text-[#f6f1e1]">
                    {match.team_b.name}
                  </span>
                </div>
                <span className="kb-tabular font-[family-name:var(--font-display)] text-xl font-bold text-[#f6f1e1]">
                  {match.away_score !== null ? match.away_score : '—'}
                </span>
              </div>
            </div>
          </div>

          <div className="grid gap-3 text-xs text-[#d9d5c3] sm:grid-cols-2">
            <div className="flex items-center gap-2 rounded-xl border border-slate-400/14 bg-[#173125] px-3.5 py-2.5">
              <CalendarDays className="h-4 w-4 text-[#e9dfc7]" />
              <span>{kickoffLabel}</span>
            </div>
            <div className="flex items-center gap-2 rounded-xl border border-slate-400/14 bg-[#173125] px-3.5 py-2.5">
              <MapPin className="h-4 w-4 text-[#ffc933]" />
              <span className="truncate">{match.venue}</span>
            </div>
          </div>

          {/* Real Match State (from /v1/cricket/matches/{id}/state) */}
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-sm font-bold text-[#f6f1e1]">
              <Activity className="h-4 w-4 text-[#ffc933]" />
              <span>Match State</span>
            </div>
            {stateQuery.isLoading ? (
              <Skeleton className="h-16 w-full" rounded="md" />
            ) : st ? (
              <div className="space-y-2 rounded-xl border border-slate-400/14 bg-[#173125] p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-[#f6f1e1]">
                    Inn {st.innings_number}: {st.batting_team?.name ?? 'Batting'} —{' '}
                    <span className="kb-tabular text-[#ffc933]">
                      {st.runs_scored}/{st.wickets_fallen} ({st.overs_bowled} ov)
                    </span>
                  </span>
                  <span className="kb-tabular text-[#e9dfc7]">
                    CRR {st.current_run_rate ?? '—'}
                    {st.target ? ` • Target ${st.target}` : ''}
                    {st.required_run_rate ? ` • RRR ${st.required_run_rate}` : ''}
                  </span>
                </div>
                {stData?.meta?.note && (
                  <p className="text-[11px] text-[#c2c6b4]">{stData.meta.note}</p>
                )}
              </div>
            ) : (
              <p className="rounded-xl border border-slate-400/14 bg-[#173125] p-3 text-xs text-[#c2c6b4]">
                {stData?.meta?.note ?? 'Live state is not available yet for this match.'}
              </p>
            )}
          </div>

          {/* Detailed Innings Scorecard (when BigBall provides one) */}
          <div className="space-y-2">
            <h3 className="text-sm font-bold text-[#f6f1e1]">Innings Scorecard</h3>
            {scorecardQuery.isLoading ? (
              <Skeleton className="h-20 w-full" rounded="md" />
            ) : innings.length > 0 ? (
              <div className="space-y-2">
                {innings.map((inn, idx) => (
                  <div
                    key={idx}
                    className="rounded-xl border border-slate-400/14 bg-[#173125] p-3 text-xs text-[#d9d5c3]"
                  >
                    <pre className="whitespace-pre-wrap break-words font-sans text-xs">
                      {JSON.stringify(inn, null, 2)}
                    </pre>
                  </div>
                ))}
              </div>
            ) : (
              <div className="flex items-start gap-2.5 rounded-xl border border-slate-400/14 bg-[#173125] p-3.5 text-xs text-[#c2c6b4]">
                <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[#f0cb8c]" />
                <span>
                  {scData?.meta?.note ??
                    'Detailed player-by-player scorecard is not stored on BigBall for this fixture.'}
                </span>
              </div>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}
