import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  Globe,
  MapPin,
  MessageSquare,
  Radio,
  Sparkles,
  TrendingUp,
  Trophy,
  Users,
} from 'lucide-react';
import { EmptyState } from '@/components/common/EmptyState';
import { OverStrip } from '@/components/common/OverStrip';
import { TeamCrest } from '@/components/common/TeamCrest';
import { BigBallMatchModal } from '@/components/match/BigBallMatchModal';
import { Badge, Button, Card, Skeleton } from '@/components/ui';
import { useMatchInsights } from '@/hooks/useAi';
import { useBigBallMatches, useBigBallStatus } from '@/hooks/useBigBall';
import { useMatches } from '@/hooks/useMatches';
import type { BigBallMatchItem } from '@/types/bigball';
import type { MatchSummary } from '@/types/match';
import { MATCH_CATEGORIES } from '@/utils/matchCategory';

const featureModules = [
  {
    to: '/matches',
    title: 'Real Match Centre',
    description: 'Today’s real international & league fixtures, results, and match state via BigBall.',
    icon: Globe,
    badge: 'Real Data',
    badgeVariant: 'electric' as const,
  },
  {
    to: '/predictions',
    title: 'Over Predictions',
    description: 'Call upcoming over run buckets before lock time and earn leaderboard points.',
    icon: Trophy,
    badge: 'Points',
    badgeVariant: 'gold' as const,
  },
  {
    to: '/chat',
    title: 'Fan Chat Rooms',
    description: 'Match-day lounges with emoji reactions, replies, typing indicators, and AI moderation.',
    icon: MessageSquare,
    badge: 'Community',
    badgeVariant: 'success' as const,
  },
  {
    to: '/ask-match',
    title: 'Ask the Match',
    description: 'AI cricket analyst powered by Gemini answering questions from verified match data.',
    icon: Sparkles,
    badge: 'Gemini AI',
    badgeVariant: 'electric' as const,
  },
];

function localIsoDateOffset(daysOffset = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function MatchFixtureCard({
  match,
  onSelectReal,
}: {
  match: MatchSummary | BigBallMatchItem;
  onSelectReal?: (m: BigBallMatchItem) => void;
}) {
  const isLive = match.status === 'live';
  const isUpcoming = match.status === 'upcoming';
  const isReal = 'source' in match && match.source === 'bigball';
  const bbMatch = isReal ? (match as BigBallMatchItem) : null;

  const kickoffLabel = bbMatch?.date
    ? new Date(bbMatch.date).toLocaleString(undefined, {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : null;

  const cardInner = (
    <Card interactive className="flex h-full flex-col justify-between gap-4">
      <div className="space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Badge
              variant={isLive ? 'live' : isUpcoming ? 'gold' : 'success'}
              pulse={isLive}
            >
              {match.status}
            </Badge>
            {isReal && bbMatch?.format && <Badge variant="electric">{bbMatch.format}</Badge>}
          </div>
          <span className="kb-tabular truncate text-[11px] font-semibold text-[#c2c6b4]">
            {isReal
              ? (bbMatch?.series ?? 'BigBall')
              : isLive
                ? `Inn ${match.current_innings} • ${match.overs} ov`
                : isUpcoming
                  ? `${match.overs_limit} Overs`
                  : 'Final'}
          </span>
        </div>

        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <TeamCrest
              name={match.team_a.name}
              shortName={match.team_a.short_name}
              logoUrl={match.team_a.logo_url}
              size="sm"
              tone="sky"
            />
            <span className="truncate text-sm font-bold text-[#f6f1e1]">
              {match.team_a.short_name}
            </span>
          </div>
          <span className="text-[11px] font-bold uppercase text-[#849687]">vs</span>
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="truncate text-sm font-bold text-[#f6f1e1]">
              {match.team_b.short_name}
            </span>
            <TeamCrest
              name={match.team_b.name}
              shortName={match.team_b.short_name}
              logoUrl={match.team_b.logo_url}
              size="sm"
              tone="pitch"
            />
          </div>
        </div>

        <p className="line-clamp-1 text-xs text-[#c2c6b4]">{match.name}</p>

        {bbMatch ? (
          bbMatch.has_score ? (
            <div className="space-y-1.5 rounded-xl border border-slate-400/14 bg-[#10241b]/85 px-3.5 py-2.5 text-xs">
              <div className="flex items-center justify-between font-bold text-[#f6f1e1]">
                <span className="truncate pr-2">{bbMatch.team_a.name}</span>
                <span className="kb-tabular font-[family-name:var(--font-display)] text-base">
                  {bbMatch.home_score ?? '—'}
                </span>
              </div>
              <div className="flex items-center justify-between font-bold text-[#f6f1e1]">
                <span className="truncate pr-2">{bbMatch.team_b.name}</span>
                <span className="kb-tabular font-[family-name:var(--font-display)] text-base">
                  {bbMatch.away_score ?? '—'}
                </span>
              </div>
              {bbMatch.result && (
                <p className="border-t border-slate-400/12 pt-1 font-semibold text-[#ffc933]">
                  {bbMatch.result}
                </p>
              )}
            </div>
          ) : (
            <div className="rounded-xl border border-slate-400/14 bg-[#10241b]/85 px-3.5 py-2.5 text-xs">
              <span className="font-semibold text-[#fde68a]">{kickoffLabel ?? 'Scheduled'}</span>
            </div>
          )
        ) : (
          !isUpcoming && (
            <div className="flex items-end justify-between rounded-xl border border-slate-400/14 bg-[#10241b]/85 px-3.5 py-2.5">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-[#849687]">
                  Score
                </p>
                <p className="kb-tabular font-[family-name:var(--font-display)] text-2xl font-bold text-[#f6f1e1]">
                  {match.score}/{match.wickets}
                </p>
              </div>
              <div className="text-right">
                <p className="kb-tabular text-xs font-bold text-[#ffc933]">{match.overs} ov</p>
                <p className="kb-tabular text-[11px] text-[#c2c6b4]">
                  RR {match.run_rate.toFixed(2)}
                </p>
              </div>
            </div>
          )
        )}
      </div>

      <div className="flex items-center justify-between gap-2 border-t border-slate-400/12 pt-3 text-xs text-[#c2c6b4]">
        <span className="inline-flex min-w-0 items-center gap-1.5">
          <MapPin className="h-3.5 w-3.5 shrink-0 text-[#e9dfc7]" />
          <span className="truncate">{match.venue}</span>
        </span>
        <span className="inline-flex shrink-0 items-center gap-1 font-semibold text-[#ffc933]">
          {isReal ? 'Details' : 'View'}
          <ArrowRight className="h-3.5 w-3.5" />
        </span>
      </div>
    </Card>
  );

  if (bbMatch && onSelectReal) {
    return (
      <button
        type="button"
        onClick={() => onSelectReal(bbMatch)}
        className="block h-full w-full cursor-pointer text-left"
      >
        {cardInner}
      </button>
    );
  }

  return (
    <Link to={`/live?matchId=${encodeURIComponent(match.id)}`} className="group block h-full">
      {cardInner}
    </Link>
  );
}

export function HomePage() {
  const [selectedBbMatch, setSelectedBbMatch] = useState<BigBallMatchItem | null>(null);
  const localToday = useMemo(() => localIsoDateOffset(0), []);
  const localYesterday = useMemo(() => localIsoDateOffset(-1), []);

  const matchesQuery = useMatches();
  const bbStatus = useBigBallStatus();
  const bbActive = Boolean(bbStatus.data?.active);

  const bbTodayQuery = useBigBallMatches(bbActive, undefined, localToday);
  const bbYesterdayQuery = useBigBallMatches(bbActive, 'completed', localYesterday);

  const allLocalMatches = useMemo(() => matchesQuery.data ?? [], [matchesQuery.data]);
  const todayReal = useMemo(() => bbTodayQuery.data?.matches ?? [], [bbTodayQuery.data]);
  const yesterdayResults = useMemo(
    () => bbYesterdayQuery.data?.matches ?? [],
    [bbYesterdayQuery.data],
  );

  const liveMatches = useMemo(() => {
    const src = bbActive ? todayReal : allLocalMatches;
    return src.filter((m) => m.status === 'live');
  }, [bbActive, todayReal, allLocalMatches]);

  const upcomingMatches = useMemo(() => {
    const src = bbActive ? todayReal : allLocalMatches;
    return src.filter((m) => m.status === 'upcoming');
  }, [bbActive, todayReal, allLocalMatches]);

  const completedMatches = useMemo(() => {
    if (bbActive) {
      const todayDone = todayReal.filter((m) => m.status === 'completed');
      return [...todayDone, ...yesterdayResults];
    }
    return allLocalMatches.filter((m) => m.status === 'completed');
  }, [bbActive, todayReal, yesterdayResults, allLocalMatches]);

  const totalCount = bbActive ? todayReal.length : allLocalMatches.length;
  const countsReady = bbActive ? bbTodayQuery.isSuccess : matchesQuery.isSuccess;

  const featuredReal = bbActive ? (liveMatches[0] as BigBallMatchItem ?? todayReal[0] ?? yesterdayResults[0] ?? null) : null;
  const featuredLocal = !bbActive ? (allLocalMatches[0] ?? null) : null;
  const insightsQuery = useMatchInsights(featuredLocal?.id ?? '', Boolean(featuredLocal));
  const insights = insightsQuery.data ?? null;

  return (
    <div className="space-y-10 sm:space-y-12">
      {/* Redesigned full-bleed stadium Hero Section */}
      <div className="kb-hero relative left-1/2 -mt-5 flex w-screen -translate-x-1/2 flex-col justify-between gap-10 px-4 pb-8 pt-10 sm:-mt-7 sm:px-6 lg:-mt-9 lg:px-8">
        <section className="mx-auto w-full max-w-[76rem]">
          <div className="max-w-xl space-y-6 lg:pt-10">
            <span className="kb-glass inline-flex items-center gap-2.5 rounded-full px-4 py-2 text-sm font-medium text-[#f6f1e1]">
              <span
                aria-hidden="true"
                className={`h-2 w-2 rounded-full ${liveMatches.length > 0 ? 'kb-live-dot bg-[#d7372f]' : 'bg-[#ffc933]'}`}
              />
              {liveMatches.length > 0
                ? `${liveMatches.length} Live Match${liveMatches.length > 1 ? 'es' : ''} Now`
                : bbActive
                  ? `${todayReal.length} Real Match${todayReal.length === 1 ? '' : 'es'} Today • ${localToday}`
                  : 'Play above the ordinary'}
            </span>
            <h1 className="text-5xl font-bold leading-[1.02] tracking-tight text-white sm:text-6xl lg:text-7xl">
              Cricket like you’ve never <span className="text-[#ffc933]">imagined.</span>
            </h1>
            <p className="max-w-md text-base leading-relaxed text-[#e2decd]">
              Real international and league cricket fixtures, live scorecards, Gemini AI analysis,
              fan chat lounges, and over-by-over predictions.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <Link to="/matches">
                <Button size="lg" rightIcon={<ArrowRight className="h-4.5 w-4.5" />}>
                  Explore matches
                </Button>
              </Link>
              <Link to="/ask-match">
                <Button variant="ghost" size="lg" leftIcon={<Sparkles className="h-4.5 w-4.5" />}>
                  Ask the Match AI
                </Button>
              </Link>
            </div>
            <OverStrip />
          </div>
        </section>

        {/* Glassmorphic live match counts strip */}
        <dl className="kb-glass mx-auto grid w-full max-w-[76rem] grid-cols-2 gap-y-6 rounded-3xl p-6 lg:grid-cols-4">
          {[
            { label: 'Live now', value: liveMatches.length, icon: Radio },
            { label: 'Upcoming matches', value: upcomingMatches.length, icon: CalendarDays },
            { label: 'Completed matches', value: completedMatches.length, icon: Trophy },
            { label: bbActive ? 'Today’s real matches' : 'All matches', value: totalCount, icon: Activity },
          ].map(({ label, value, icon: Icon }) => (
            <div key={label} className="flex items-center gap-3 sm:justify-center">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-[#ffc933]/35 text-[#ffc933]">
                <Icon className="h-5 w-5" />
              </span>
              <div className="flex flex-col-reverse">
                <dt className="text-xs text-[#e2decd] sm:text-sm">{label}</dt>
                <dd className="kb-tabular text-2xl font-bold text-white">
                  {countsReady ? value : '–'}
                </dd>
              </div>
            </div>
          ))}
        </dl>
      </div>

      {/* Featured match */}
      <section className="mx-auto max-w-2xl">
        {bbActive ? (
          bbTodayQuery.isLoading ? (
            <Card className="space-y-4 bg-[#10241b]/85 p-6">
              <Skeleton className="h-5 w-32" rounded="full" />
              <Skeleton className="h-12 w-full" rounded="md" />
              <Skeleton className="h-12 w-full" rounded="md" />
            </Card>
          ) : featuredReal ? (
            <button
              type="button"
              onClick={() => setSelectedBbMatch(featuredReal)}
              className="block w-full cursor-pointer text-left"
            >
              <Card interactive className="border-[#e9dfc7]/35 bg-[#10241b]/90 p-5 sm:p-6">
                <div className="flex items-center justify-between border-b border-slate-400/14 pb-3">
                  <Badge
                    variant={
                      featuredReal.status === 'live'
                        ? 'live'
                        : featuredReal.status === 'completed'
                          ? 'success'
                          : 'gold'
                    }
                    pulse={featuredReal.status === 'live'}
                  >
                    Featured • {featuredReal.status}
                  </Badge>
                  <span className="text-xs font-semibold text-[#e9dfc7]">
                    {featuredReal.format} • {featuredReal.series ?? 'Real'}
                  </span>
                </div>

                <div className="mt-5 space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <TeamCrest
                        name={featuredReal.team_a.name}
                        shortName={featuredReal.team_a.short_name}
                        logoUrl={featuredReal.team_a.logo_url}
                        size="lg"
                        tone="sky"
                      />
                      <span className="truncate text-base font-bold text-[#f6f1e1]">
                        {featuredReal.team_a.name}
                      </span>
                    </div>
                    <span className="kb-tabular font-[family-name:var(--font-display)] text-2xl font-bold text-[#f6f1e1]">
                      {featuredReal.home_score ?? ''}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <TeamCrest
                        name={featuredReal.team_b.name}
                        shortName={featuredReal.team_b.short_name}
                        logoUrl={featuredReal.team_b.logo_url}
                        size="lg"
                        tone="pitch"
                      />
                      <span className="truncate text-base font-bold text-[#f6f1e1]">
                        {featuredReal.team_b.name}
                      </span>
                    </div>
                    <span className="kb-tabular font-[family-name:var(--font-display)] text-2xl font-bold text-[#f6f1e1]">
                      {featuredReal.away_score ?? ''}
                    </span>
                  </div>
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-slate-400/12 pt-3 text-xs text-[#c2c6b4]">
                  <span className="truncate font-semibold text-[#fde68a]">
                    {featuredReal.result ??
                      (featuredReal.date
                        ? new Date(featuredReal.date).toLocaleString(undefined, {
                            dateStyle: 'medium',
                            timeStyle: 'short',
                          })
                        : featuredReal.venue)}
                  </span>
                  <span className="inline-flex shrink-0 items-center gap-1 font-semibold text-[#ffc933]">
                    Details <ArrowRight className="h-3.5 w-3.5" />
                  </span>
                </div>
              </Card>
            </button>
          ) : (
            <EmptyState
              icon={<Globe className="h-6 w-6" />}
              title="No Matches Today"
              description="Pick another date on the Matches page to browse real fixtures and results."
            />
          )
        ) : featuredLocal ? (
          <Link to={`/live?matchId=${encodeURIComponent(featuredLocal.id)}`} className="block">
            <Card interactive className="border-[#e9dfc7]/35 bg-[#10241b]/90 p-5 sm:p-6">
              <div className="flex items-center justify-between border-b border-slate-400/14 pb-3">
                <Badge variant="live" pulse>Live</Badge>
                <span className="text-xs font-semibold text-[#e9dfc7]">
                  {featuredLocal.team_a.short_name} vs {featuredLocal.team_b.short_name}
                </span>
              </div>
              <p className="kb-tabular mt-4 font-[family-name:var(--font-display)] text-4xl font-bold text-[#f6f1e1]">
                {featuredLocal.score}/{featuredLocal.wickets}
              </p>
              <p className="mt-1 text-xs font-semibold text-[#ffc933]">
                ({featuredLocal.overs} ov) • RR {featuredLocal.run_rate.toFixed(2)}
              </p>
            </Card>
          </Link>
        ) : null}
      </section>

      {/* Today's Real Matches with Category Pills */}
      {bbActive && (
        <section className="space-y-4">
          <div className="flex items-end justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#e9dfc7]">
                BigBall Data API • {localToday}
              </p>
              <h2 className="mt-1 text-2xl font-bold text-[#f6f1e1]">Today&apos;s Real Matches</h2>
            </div>
            <Link
              to="/matches"
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#e9dfc7] hover:text-white"
            >
              Pick date / view all <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {bbTodayQuery.isLoading ? (
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {[1, 2, 3].map((i) => (
                <Card key={i} className="space-y-3">
                  <Skeleton className="h-5 w-20" rounded="full" />
                  <Skeleton className="h-10 w-full" rounded="md" />
                  <Skeleton className="h-12 w-full" rounded="md" />
                </Card>
              ))}
            </div>
          ) : todayReal.length === 0 ? (
            <Card variant="subtle" className="text-sm text-[#c2c6b4]">
              No BigBall matches scheduled for {localToday}. Use the date picker on{' '}
              <Link to="/matches" className="font-semibold text-[#e9dfc7] hover:underline">
                Matches
              </Link>{' '}
              to browse other days.
            </Card>
          ) : (
            <div className="space-y-5">
              <div className="kb-no-scrollbar flex gap-2 overflow-x-auto pb-1">
                {MATCH_CATEGORIES.map((cat) => {
                  const count = todayReal.filter((m) => (m.category ?? 'other') === cat.key).length;
                  if (count === 0) return null;
                  return (
                    <Link
                      key={cat.key}
                      to={`/matches?category=${cat.key}`}
                      className="inline-flex shrink-0 items-center gap-2 rounded-full border border-slate-400/20 bg-[#173125] px-3.5 py-1.5 text-xs font-semibold text-[#f6f1e1] transition hover:border-[#ffc933]/60 hover:text-[#ffe08a]"
                    >
                      <span>{cat.label}</span>
                      <Badge variant={cat.badgeVariant} className="px-1.5 py-0 text-[10px]">
                        {count}
                      </Badge>
                    </Link>
                  );
                })}
              </div>

              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {todayReal.slice(0, 6).map((match) => (
                  <MatchFixtureCard
                    key={match.id}
                    match={match}
                    onSelectReal={setSelectedBbMatch}
                  />
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Upcoming & Recent Results */}
      <div className="grid gap-8 lg:grid-cols-2">
        <section className="space-y-4">
          <div className="flex items-end justify-between gap-4">
            <div className="flex items-center gap-2">
              <CalendarDays className="h-5 w-5 text-[#f0cb8c]" />
              <h2 className="text-xl font-bold text-[#f6f1e1]">Upcoming Matches</h2>
            </div>
            <Link
              to="/matches?status=upcoming"
              className="text-xs font-semibold text-[#e9dfc7] hover:text-white"
            >
              See schedule →
            </Link>
          </div>
          {upcomingMatches.length === 0 ? (
            <Card variant="subtle" className="text-sm text-[#c2c6b4]">
              No upcoming fixtures scheduled for today.
            </Card>
          ) : (
            <div className="grid gap-3">
              {upcomingMatches.slice(0, 3).map((match) => (
                <MatchFixtureCard
                  key={match.id}
                  match={match}
                  onSelectReal={setSelectedBbMatch}
                />
              ))}
            </div>
          )}
        </section>

        <section className="space-y-4">
          <div className="flex items-end justify-between gap-4">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-5 w-5 text-[#ffc933]" />
              <h2 className="text-xl font-bold text-[#f6f1e1]">Recent Results</h2>
            </div>
            <Link
              to="/matches?status=completed"
              className="text-xs font-semibold text-[#e9dfc7] hover:text-white"
            >
              All results →
            </Link>
          </div>
          {completedMatches.length === 0 ? (
            <Card variant="subtle" className="text-sm text-[#c2c6b4]">
              No recent completed matches found.
            </Card>
          ) : (
            <div className="grid gap-3">
              {completedMatches.slice(0, 3).map((match) => (
                <MatchFixtureCard
                  key={match.id}
                  match={match}
                  onSelectReal={setSelectedBbMatch}
                />
              ))}
            </div>
          )}
        </section>
      </div>

      {/* AI Cricket Insights Strip (shown when local match telemetry exists) */}
      {insights && (
        <section>
          <Card variant="accent" className="space-y-4 p-6">
            <div className="flex items-center gap-2.5">
              <TrendingUp className="h-5 w-5 text-[#e9dfc7]" />
              <h2 className="text-lg font-bold text-[#f6f1e1]">AI Cricket Insights</h2>
            </div>
            <p className="text-sm font-semibold text-[#f6f1e1]">{insights.batting_momentum}</p>
          </Card>
        </section>
      )}

      {/* Platform Features */}
      <section className="space-y-4">
        <div className="flex items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#e9dfc7]">
              Matchday Workspace
            </p>
            <h2 className="mt-1 text-2xl font-bold text-[#f6f1e1]">Built for Cricket Fans</h2>
          </div>
          <Link
            to="/leaderboard"
            className="hidden items-center gap-1.5 text-xs font-semibold text-[#fde68a] transition hover:text-white sm:inline-flex"
          >
            <Users className="h-3.5 w-3.5" />
            Leaderboard
          </Link>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {featureModules.map(({ to, title, description, icon: Icon, badge, badgeVariant }) => (
            <Link key={to} to={to} className="group block h-full">
              <Card interactive className="flex h-full flex-col justify-between gap-4">
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-400/20 bg-[#10241b] text-[#e9dfc7] transition group-hover:border-[#ffc933]/50 group-hover:text-[#ffc933]">
                      <Icon className="h-5 w-5" />
                    </span>
                    <Badge variant={badgeVariant}>{badge}</Badge>
                  </div>
                  <div className="space-y-1">
                    <h3 className="text-base font-bold text-[#f6f1e1] transition group-hover:text-[#ffc933]">
                      {title}
                    </h3>
                    <p className="text-xs leading-relaxed text-[#c2c6b4]">{description}</p>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-[#e9dfc7] transition group-hover:gap-2 group-hover:text-[#ffc933]">
                  Open <ArrowRight className="h-3.5 w-3.5" />
                </span>
              </Card>
            </Link>
          ))}
        </div>
      </section>

      <BigBallMatchModal match={selectedBbMatch} onClose={() => setSelectedBbMatch(null)} />
    </div>
  );
}
