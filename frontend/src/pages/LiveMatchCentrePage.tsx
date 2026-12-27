import { useCallback, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Activity,
  Bot,
  ClipboardList,
  FileText,
  LayoutGrid,
  MapPin,
  MessageSquare,
  MessageSquareText,
  Play,
  Radio,
  RefreshCw,
  Sparkles,
  TrendingUp,
  WifiOff,
} from 'lucide-react';
import { MatchChatPanel } from '@/components/chat/MatchChatPanel';
import { TeamCrest } from '@/components/common/TeamCrest';
import { LiveCommentaryFeed } from '@/components/match/LiveCommentaryFeed';
import { MatchScorecardView } from '@/components/match/MatchScorecardView';
import { Badge, Button, Card, Skeleton } from '@/components/ui';
import { useMatchInsights, useMatchSummary } from '@/hooks/useAi';
import { useAuth } from '@/hooks/useAuth';
import { useLiveMatchSocket } from '@/hooks/useLiveMatchSocket';
import { useMatchDetail, useSimulateBall } from '@/hooks/useMatches';
import type {
  AICommentaryItem,
  MatchInsightsResponse,
  MatchSummaryResponse,
} from '@/types/ai';
import type { BallEvent, LiveScoreSnapshot, WsConnectionStatus } from '@/types/match';
import { cn } from '@/utils/cn';

type MatchTab = 'overview' | 'scorecard' | 'commentary' | 'chat' | 'insights';

const MATCH_TABS: Array<{ key: MatchTab; label: string; icon: typeof LayoutGrid }> = [
  { key: 'overview', label: 'Overview', icon: LayoutGrid },
  { key: 'scorecard', label: 'Scorecard', icon: ClipboardList },
  { key: 'commentary', label: 'Commentary', icon: MessageSquareText },
  { key: 'chat', label: 'Fan Chat', icon: MessageSquare },
  { key: 'insights', label: 'AI Insights', icon: Sparkles },
];

function ballBadgeLabel(ball: BallEvent): string {
  if (ball.wicket) return 'W';
  if (ball.extraType === 'wide') return `${ball.totalRuns}Wd`;
  if (ball.extraType === 'no_ball') return `${ball.totalRuns}Nb`;
  if (ball.extraType === 'bye') return `${ball.extras}B`;
  if (ball.extraType === 'leg_bye') return `${ball.extras}Lb`;
  return String(ball.runs);
}

function ballToneClasses(ball: BallEvent): string {
  if (ball.wicket) return 'border-[#d7372f]/60 bg-[#d7372f]/20 text-[#fecdd3]';
  if (ball.runs === 6) return 'border-[#e8bd7a]/70 bg-[#e8bd7a]/20 text-[#fde68a]';
  if (ball.runs === 4) return 'border-[#e9dfc7]/70 bg-[#e9dfc7]/20 text-[#f1ead6]';
  if (!ball.isLegal) return 'border-[#a855f7]/55 bg-[#a855f7]/15 text-[#e9d5ff]';
  return 'border-slate-400/20 bg-[#10241b] text-[#d9d5c3]';
}

function describeBall(ball: BallEvent): string {
  if (ball.wicket) {
    return `${ball.bowler} to ${ball.batter} — WICKET (${ball.dismissalType ?? 'out'})`;
  }
  if (ball.extraType === 'wide') {
    return `${ball.bowler} to ${ball.batter} — Wide (${ball.totalRuns} extra)`;
  }
  if (ball.extraType === 'no_ball') {
    return `${ball.bowler} to ${ball.batter} — No-ball! ${ball.totalRuns} total run(s)`;
  }
  if (ball.extraType === 'bye' || ball.extraType === 'leg_bye') {
    const label = ball.extraType === 'bye' ? 'Bye' : 'Leg-bye';
    return `${ball.bowler} to ${ball.batter} — ${label}, ${ball.extras} run(s)`;
  }
  if (ball.runs === 6) return `${ball.bowler} to ${ball.batter} — SIX! Massive hit.`;
  if (ball.runs === 4) return `${ball.bowler} to ${ball.batter} — FOUR! Pierces the gap.`;
  if (ball.runs === 0) return `${ball.bowler} to ${ball.batter} — Dot ball.`;
  return `${ball.bowler} to ${ball.batter} — ${ball.runs} run${ball.runs === 1 ? '' : 's'}.`;
}

function statusBadgeMeta(status: WsConnectionStatus): {
  label: string;
  variant: 'success' | 'gold' | 'live' | 'neutral';
  pulse: boolean;
} {
  switch (status) {
    case 'live':
      return { label: 'Live', variant: 'success', pulse: true };
    case 'reconnecting':
      return { label: 'Reconnecting', variant: 'gold', pulse: true };
    case 'connecting':
      return { label: 'Connecting', variant: 'neutral', pulse: true };
    case 'disconnected':
    default:
      return { label: 'Disconnected', variant: 'live', pulse: false };
  }
}

export function LiveMatchCentrePage() {
  const [searchParams] = useSearchParams();
  const matchId = searchParams.get('matchId') || 'demo';
  const [activeTab, setActiveTab] = useState<MatchTab>('overview');
  const [liveCommentary, setLiveCommentary] = useState<AICommentaryItem[]>([]);
  const [liveInsights, setLiveInsights] = useState<MatchInsightsResponse | null>(null);
  const [liveSummary, setLiveSummary] = useState<MatchSummaryResponse | null>(null);
  const [summaryMode, setSummaryMode] = useState<'short' | 'detailed'>('short');

  const { hasRole } = useAuth();
  const isAdmin = hasRole('admin');

  const detailQuery = useMatchDetail(matchId, false);
  const simulateMutation = useSimulateBall(matchId);
  const match = detailQuery.data;

  const insightsQuery = useMatchInsights(matchId, Boolean(match));
  const summaryQuery = useMatchSummary(matchId, summaryMode, Boolean(match));

  const handleAICommentary = useCallback((item: AICommentaryItem) => {
    setLiveCommentary((prev) => {
      if (prev.some((c) => c.ball_sequence === item.ball_sequence)) return prev;
      return [...prev.slice(-79), item];
    });
  }, []);

  const handleMatchInsights = useCallback((ins: MatchInsightsResponse) => {
    setLiveInsights(ins);
  }, []);

  const handleMatchSummary = useCallback((sum: MatchSummaryResponse) => {
    setLiveSummary(sum);
  }, []);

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

  const ws = useLiveMatchSocket({
    matchId,
    initialSeq: 0,
    initialSnapshot,
    enabled: Boolean(match),
    onAICommentary: handleAICommentary,
    onMatchInsights: handleMatchInsights,
    onMatchSummary: handleMatchSummary,
  });

  const liveScore = ws.snapshot ?? initialSnapshot;
  const recentBalls = useMemo(() => [...ws.balls].reverse(), [ws.balls]);
  const lastSixBalls = useMemo(() => ws.balls.slice(-6), [ws.balls]);
  const connMeta = statusBadgeMeta(ws.status);

  const insights = liveInsights ?? insightsQuery.data ?? null;
  const summary =
    liveSummary && liveSummary.mode === summaryMode
      ? liveSummary
      : (summaryQuery.data ?? null);

  const activeBattingTeamId =
    liveScore?.batting_team ?? match?.current_innings_summary?.batting_team;
  const activeBattingTeam =
    activeBattingTeamId === match?.team_b.id ? match?.team_b : match?.team_a;
  const activeBowlingTeam =
    activeBattingTeam?.id === match?.team_a.id ? match?.team_b : match?.team_a;

  const requiredRunRate = useMemo(() => {
    if (!match?.target || !liveScore) return null;
    const totalBalls = match.overs_limit * 6;
    const remainingBalls = Math.max(0, totalBalls - liveScore.legal_balls);
    const needed = Math.max(0, match.target - liveScore.score);
    if (remainingBalls <= 0) return null;
    return Number((needed / (remainingBalls / 6)).toFixed(2));
  }, [match, liveScore]);

  return (
    <div className="space-y-5">
      {/* Error / Loading / Ready Header */}
      {detailQuery.isError ? (
        <Card className="flex flex-col items-center gap-4 border-[#e9dfc7]/35 bg-[#1d3a2c]/20 py-12 text-center">
          <Radio className="h-8 w-8 text-[#e9dfc7]" />
          <div className="max-w-md space-y-1.5">
            <h1 className="text-lg font-semibold text-[#f6f1e1]">No Local Live Match Selected</h1>
            <p className="text-sm text-[#c2c6b4]">
              The demo simulator match has been removed. Browse today&apos;s real cricket matches on
              the Matches page (or import a match from Admin to track it here).
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <Link to="/matches">
              <Button variant="primary" size="sm">
                Browse Real Matches
              </Button>
            </Link>
            <Button variant="secondary" size="sm" onClick={() => void detailQuery.refetch()}>
              Retry
            </Button>
          </div>
        </Card>
      ) : detailQuery.isLoading || !match || !liveScore ? (
        <Card variant="accent" className="space-y-6 p-6 sm:p-8">
          <Skeleton className="h-6 w-44" rounded="full" />
          <Skeleton className="h-14 w-64" rounded="md" />
          <Skeleton className="h-20 w-full" rounded="md" />
        </Card>
      ) : (
        <>
          {/* Premium Match Header & Scoreboard */}
          <Card variant="accent" className="space-y-5 p-5 sm:p-7">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={connMeta.variant} pulse={connMeta.pulse} data-testid="ws-status-badge">
                  {connMeta.label}
                </Badge>
                <Badge variant="gold">Innings {liveScore.current_innings}</Badge>
                <Badge variant="electric">Seq #{ws.lastSeq || liveScore.last_seq}</Badge>
                <span className="hidden items-center gap-1.5 text-xs font-medium text-[#c2c6b4] sm:inline-flex">
                  {ws.status === 'disconnected' ? (
                    <WifiOff className="h-3.5 w-3.5 text-[#fda4af]" />
                  ) : (
                    <Radio className="h-3.5 w-3.5 text-[#ffc933]" />
                  )}
                  {ws.status === 'reconnecting'
                    ? `Reconnecting (#${ws.reconnectAttempts})`
                    : 'Live Stream'}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Link to={`/ask-match?matchId=${encodeURIComponent(matchId)}`}>
                  <Button variant="gold" size="sm" leftIcon={<Bot className="h-3.5 w-3.5" />}>
                    Ask the Match
                  </Button>
                </Link>
                {isAdmin && (
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={simulateMutation.isPending}
                    onClick={() => simulateMutation.mutate()}
                    leftIcon={<Play className="h-3.5 w-3.5" />}
                  >
                    {simulateMutation.isPending ? 'Simulating...' : 'Simulate'}
                  </Button>
                )}
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label="Reconnect live stream"
                  onClick={() => {
                    void detailQuery.refetch();
                    ws.reconnect();
                  }}
                >
                  <RefreshCw
                    className={`h-4 w-4 ${ws.status === 'reconnecting' ? 'animate-spin' : ''}`}
                  />
                </Button>
              </div>
            </div>

            <div className="grid gap-5 md:grid-cols-12 md:items-center">
              <div className="space-y-2 md:col-span-6">
                <div className="flex items-center gap-3">
                  <TeamCrest
                    name={activeBattingTeam?.name ?? match.team_a.name}
                    shortName={activeBattingTeam?.short_name ?? match.team_a.short_name}
                    logoUrl={activeBattingTeam?.logo_url}
                    size="lg"
                    tone="sky"
                  />
                  <div className="min-w-0">
                    <h1 className="truncate text-lg font-bold text-[#f6f1e1] sm:text-xl">
                      {activeBattingTeam?.name}
                    </h1>
                    <p className="text-xs text-[#c2c6b4]">
                      vs {activeBowlingTeam?.name} • {match.name}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-baseline gap-3 pt-1">
                  <span
                    key={`${liveScore.score}-${liveScore.wickets}`}
                    data-testid="live-score"
                    className="kb-tabular kb-score-pop font-[family-name:var(--font-display)] text-5xl font-bold text-[#f6f1e1] sm:text-6xl"
                  >
                    {liveScore.score}/{liveScore.wickets}
                  </span>
                  <span
                    data-testid="live-overs"
                    className="kb-tabular text-xl font-semibold text-[#ffc933]"
                  >
                    ({liveScore.overs} ov)
                  </span>
                </div>
                <p className="inline-flex items-center gap-1.5 text-xs text-[#c2c6b4]">
                  <MapPin className="h-3.5 w-3.5 shrink-0 text-[#e9dfc7]" />
                  <span className="truncate">{match.venue}</span>
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 md:col-span-6 md:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-2xl border border-slate-400/14 bg-[#10241b]/85 p-3 text-center">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-[#849687]">
                    CRR
                  </p>
                  <p
                    data-testid="live-run-rate"
                    className="kb-tabular mt-1 font-[family-name:var(--font-display)] text-xl font-bold text-[#e9dfc7]"
                  >
                    {liveScore.run_rate.toFixed(2)}
                  </p>
                </div>
                <div className="rounded-2xl border border-slate-400/14 bg-[#10241b]/85 p-3 text-center">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-[#849687]">
                    Extras
                  </p>
                  <p className="kb-tabular mt-1 font-[family-name:var(--font-display)] text-xl font-bold text-[#fde68a]">
                    {liveScore.extras}
                  </p>
                </div>
                <div className="rounded-2xl border border-slate-400/14 bg-[#10241b]/85 p-3 text-center">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-[#849687]">
                    {match.target ? 'Target' : 'Bowling'}
                  </p>
                  <p className="kb-tabular mt-1 font-[family-name:var(--font-display)] text-xl font-bold text-[#f6f1e1]">
                    {match.target ?? activeBowlingTeam?.short_name}
                  </p>
                </div>
                <div className="rounded-2xl border border-slate-400/14 bg-[#10241b]/85 p-3 text-center">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-[#849687]">
                    {requiredRunRate !== null ? 'RRR' : 'Format'}
                  </p>
                  <p className="kb-tabular mt-1 font-[family-name:var(--font-display)] text-xl font-bold text-[#ffc933]">
                    {requiredRunRate !== null ? requiredRunRate.toFixed(2) : `${match.overs_limit}ov`}
                  </p>
                </div>
              </div>
            </div>

            {/* Last 6 Deliveries Pill Strip */}
            <div className="flex flex-wrap items-center gap-2 border-t border-slate-400/14 pt-4">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#c2c6b4]">
                <Activity className="h-3.5 w-3.5 text-[#ffc933]" />
                Last 6 Balls:
              </span>
              {lastSixBalls.length === 0 ? (
                <span className="text-xs text-[#849687]">Waiting for live deliveries...</span>
              ) : (
                lastSixBalls.map((ball) => (
                  <span
                    key={ball.seq}
                    title={`Seq #${ball.seq} — Over ${ball.over}.${ball.ball}`}
                    className={cn(
                      'kb-tabular inline-flex h-8 min-w-[34px] items-center justify-center rounded-full border px-2 text-xs font-bold',
                      ballToneClasses(ball),
                    )}
                  >
                    {ballBadgeLabel(ball)}
                  </span>
                ))
              )}
            </div>
          </Card>

          {/* Scrollable Match Tabs */}
          <div
            role="tablist"
            aria-label="Live match sections"
            className="kb-no-scrollbar flex gap-2 overflow-x-auto pb-1"
          >
            {MATCH_TABS.map(({ key, label, icon: Icon }) => {
              const active = activeTab === key;
              return (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveTab(key)}
                  className={cn(
                    'inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-full border px-4 py-2 text-xs font-semibold transition-all',
                    active
                      ? 'border-[#ffc933]/60 bg-[#ffc933] text-[#1c1503] shadow-[0_0_16px_rgba(34,197,94,0.3)]'
                      : 'border-slate-400/18 bg-[#173125] text-[#c2c6b4] hover:border-[#e9dfc7]/40 hover:text-[#f6f1e1]',
                  )}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>

          {/* Tab Panels */}
          <div className="kb-fade-in">
            {activeTab === 'overview' && (
              <div className="grid gap-5 lg:grid-cols-12">
                <div className="space-y-5 lg:col-span-8">
                  <LiveCommentaryFeed matchId={matchId} liveItems={liveCommentary} />

                  <Card className="space-y-4">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 text-sm font-semibold text-[#f6f1e1]">
                        <MessageSquareText className="h-4.5 w-4.5 text-[#e9dfc7]" />
                        <span>Ball-by-Ball Stream</span>
                      </div>
                      <span className="text-xs text-[#c2c6b4]">
                        {recentBalls.length} deliver{recentBalls.length === 1 ? 'y' : 'ies'} received
                      </span>
                    </div>

                    {recentBalls.length === 0 ? (
                      <p className="rounded-xl border border-slate-400/14 bg-[#10241b]/75 p-4 text-sm text-[#c2c6b4]">
                        Waiting for the next delivery over WebSocket...
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {recentBalls.slice(0, 10).map((ball) => (
                          <div
                            key={ball.seq}
                            className="flex items-center gap-3 rounded-xl border border-slate-400/12 bg-[#10241b]/80 px-3.5 py-2.5"
                          >
                            <span
                              className={cn(
                                'kb-tabular flex h-8 min-w-[40px] shrink-0 items-center justify-center rounded-full border px-1.5 text-xs font-bold',
                                ballToneClasses(ball),
                              )}
                            >
                              {ballBadgeLabel(ball)}
                            </span>
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-medium text-[#f6f1e1]">
                                {describeBall(ball)}
                              </p>
                              <p className="kb-tabular text-[11px] text-[#c2c6b4]">
                                Inn {ball.innings} • Ov {ball.over}.{ball.ball} • Seq #{ball.seq}
                              </p>
                            </div>
                            <span className="kb-tabular text-xs font-bold text-[#ffc933]">
                              +{ball.totalRuns}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </Card>
                </div>

                <div className="space-y-5 lg:col-span-4">
                  {insights && (
                    <Card className="space-y-3" data-testid="ai-insights-card">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-sm font-semibold text-[#f6f1e1]">
                          <TrendingUp className="h-4.5 w-4.5 text-[#e9dfc7]" />
                          <span>AI Match Insights</span>
                        </div>
                        <Badge variant="gold">Estimate</Badge>
                      </div>
                      <div className="space-y-1.5 rounded-xl border border-slate-400/14 bg-[#10241b]/85 p-3">
                        <div className="flex items-center justify-between text-xs font-semibold">
                          <span className="text-[#e9dfc7]">
                            {insights.estimated_win_probability.batting_team}{' '}
                            {insights.estimated_win_probability.batting_pct}%
                          </span>
                          <span className="text-[#ffe08a]">
                            {insights.estimated_win_probability.bowling_team}{' '}
                            {insights.estimated_win_probability.bowling_pct}%
                          </span>
                        </div>
                        <div className="flex h-2 overflow-hidden rounded-full bg-[#264635]">
                          <div
                            className="bg-[#e9dfc7] transition-all duration-500"
                            style={{ width: `${insights.estimated_win_probability.batting_pct}%` }}
                          />
                          <div
                            className="bg-[#ffc933] transition-all duration-500"
                            style={{ width: `${insights.estimated_win_probability.bowling_pct}%` }}
                          />
                        </div>
                        <p className="text-[10px] text-[#849687]">{insights.disclaimer}</p>
                      </div>
                      <div className="space-y-1 text-xs text-[#c2c6b4]">
                        <p>
                          <strong className="text-[#f6f1e1]">Momentum:</strong> {insights.batting_momentum}
                        </p>
                        <p>
                          <strong className="text-[#f6f1e1]">Pressure:</strong> {insights.bowling_pressure}
                        </p>
                      </div>
                    </Card>
                  )}

                  {summary && (
                    <Card className="space-y-3" data-testid="ai-summary-card">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-sm font-semibold text-[#f6f1e1]">
                          <FileText className="h-4.5 w-4.5 text-[#f0cb8c]" />
                          <span>Match Summary</span>
                        </div>
                        <div className="flex gap-1">
                          {(['short', 'detailed'] as const).map((m) => (
                            <button
                              key={m}
                              type="button"
                              onClick={() => setSummaryMode(m)}
                              className={cn(
                                'cursor-pointer rounded-full border px-2 py-0.5 text-[10px] font-semibold capitalize transition',
                                summaryMode === m
                                  ? 'border-[#e8bd7a]/60 bg-[#e8bd7a]/20 text-[#fde68a]'
                                  : 'border-slate-400/18 text-[#c2c6b4] hover:text-white',
                              )}
                            >
                              {m}
                            </button>
                          ))}
                        </div>
                      </div>
                      <p className="text-xs leading-relaxed text-[#d9d5c3]">{summary.summary}</p>
                    </Card>
                  )}

                  <Card className="space-y-3">
                    <h2 className="text-sm font-semibold text-[#f6f1e1]">Innings History</h2>
                    <div className="space-y-2">
                      {match.innings.map((inn) => {
                        const isCurrent = inn.innings_number === liveScore.current_innings;
                        return (
                          <div
                            key={inn.innings_number}
                            className="flex items-center justify-between rounded-xl border border-slate-400/12 bg-[#10241b]/80 px-3.5 py-2.5 text-xs"
                          >
                            <span className="font-semibold text-[#d9d5c3]">
                              Inn {inn.innings_number} ({inn.batting_team.toUpperCase()})
                            </span>
                            <span className="kb-tabular font-bold text-[#f6f1e1]">
                              {isCurrent ? liveScore.score : inn.runs}/
                              {isCurrent ? liveScore.wickets : inn.wickets}{' '}
                              <span className="font-normal text-[#c2c6b4]">
                                ({isCurrent ? liveScore.overs : inn.overs})
                              </span>
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </Card>

                  <MatchChatPanel matchId={matchId} title="Match Chat" compact />
                </div>
              </div>
            )}

            {activeTab === 'scorecard' && <MatchScorecardView matchId={matchId} />}

            {activeTab === 'commentary' && (
              <LiveCommentaryFeed matchId={matchId} liveItems={liveCommentary} />
            )}

            {activeTab === 'chat' && (
              <MatchChatPanel matchId={matchId} title={`${match.team_a.short_name} vs ${match.team_b.short_name} — Live Lounge`} />
            )}

            {activeTab === 'insights' && (
              <div className="grid gap-5 lg:grid-cols-2">
                {insights ? (
                  <Card className="space-y-4">
                    <div className="flex items-center justify-between">
                      <h2 className="text-lg font-bold text-[#f6f1e1]">Live Match Insights</h2>
                      <Badge variant="gold">Estimate</Badge>
                    </div>
                    <div className="space-y-2 rounded-xl border border-slate-400/14 bg-[#10241b] p-4">
                      <div className="flex justify-between text-sm font-bold">
                        <span className="text-[#e9dfc7]">
                          {insights.estimated_win_probability.batting_team}{' '}
                          {insights.estimated_win_probability.batting_pct}%
                        </span>
                        <span className="text-[#ffc933]">
                          {insights.estimated_win_probability.bowling_team}{' '}
                          {insights.estimated_win_probability.bowling_pct}%
                        </span>
                      </div>
                      <div className="flex h-3 overflow-hidden rounded-full bg-[#264635]">
                        <div
                          className="bg-[#e9dfc7] transition-all"
                          style={{ width: `${insights.estimated_win_probability.batting_pct}%` }}
                        />
                        <div
                          className="bg-[#ffc933] transition-all"
                          style={{ width: `${insights.estimated_win_probability.bowling_pct}%` }}
                        />
                      </div>
                      <p className="text-xs text-[#849687]">{insights.disclaimer}</p>
                    </div>
                    <div className="space-y-2 text-sm text-[#d9d5c3]">
                      <p><strong className="text-[#f6f1e1]">Momentum:</strong> {insights.batting_momentum}</p>
                      <p><strong className="text-[#f6f1e1]">Pressure:</strong> {insights.bowling_pressure}</p>
                      <p><strong className="text-[#f6f1e1]">Run Rate:</strong> {insights.required_rate_analysis}</p>
                      <p><strong className="text-[#f6f1e1]">Partnership:</strong> {insights.partnership_impact}</p>
                      <p><strong className="text-[#f6f1e1]">Trend:</strong> {insights.recent_trend}</p>
                    </div>
                  </Card>
                ) : (
                  <Skeleton className="h-64 w-full" rounded="md" />
                )}

                {summary ? (
                  <Card className="space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="text-lg font-bold text-[#f6f1e1]">{summary.title}</h2>
                      <div className="flex gap-1.5">
                        {(['short', 'detailed'] as const).map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => setSummaryMode(m)}
                            className={cn(
                              'cursor-pointer rounded-full border px-3 py-1 text-xs font-semibold capitalize transition',
                              summaryMode === m
                                ? 'border-[#ffc933]/60 bg-[#ffc933]/20 text-[#ffe08a]'
                                : 'border-slate-400/18 text-[#c2c6b4] hover:text-white',
                            )}
                          >
                            {m}
                          </button>
                        ))}
                      </div>
                    </div>
                    <p className="text-sm leading-relaxed text-[#d9d5c3]">{summary.summary}</p>
                    {summary.turning_points.length > 0 && (
                      <div className="space-y-1.5 border-t border-slate-400/14 pt-3">
                        <p className="text-xs font-bold uppercase tracking-wider text-[#c2c6b4]">
                          Key Turning Points
                        </p>
                        <ul className="space-y-1 text-xs text-[#d9d5c3]">
                          {summary.turning_points.slice(-4).map((tp, idx) => (
                            <li key={idx}>• {tp}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                    <Link to={`/ask-match?matchId=${encodeURIComponent(matchId)}`}>
                      <Button variant="gold" size="sm" leftIcon={<Bot className="h-4 w-4" />}>
                        Ask a Follow-Up Question
                      </Button>
                    </Link>
                  </Card>
                ) : (
                  <Skeleton className="h-64 w-full" rounded="md" />
                )}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
