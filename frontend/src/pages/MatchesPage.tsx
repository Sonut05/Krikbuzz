import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  CalendarDays,
  Download,
  KeyRound,
  MapPin,
  RefreshCw,
  Search,
} from 'lucide-react';
import { EmptyState } from '@/components/common/EmptyState';
import { PageHeader } from '@/components/common/PageHeader';
import { TeamCrest } from '@/components/common/TeamCrest';
import { BigBallMatchModal } from '@/components/match/BigBallMatchModal';
import { Badge, Button, Card, Input, Skeleton, useToast } from '@/components/ui';
import { useAuth } from '@/hooks/useAuth';
import { useBigBallMatches, useBigBallStatus, useImportBigBallMatch } from '@/hooks/useBigBall';
import { useMatches } from '@/hooks/useMatches';
import type { BigBallMatchItem, MatchCategory } from '@/types/bigball';
import type { MatchStatus, MatchSummary } from '@/types/match';
import { cn } from '@/utils/cn';
import { MATCH_CATEGORIES } from '@/utils/matchCategory';

const statusOptions: Array<{ label: string; value: MatchStatus | 'all' }> = [
  { label: 'All Status', value: 'all' },
  { label: 'Live', value: 'live' },
  { label: 'Upcoming', value: 'upcoming' },
  { label: 'Completed', value: 'completed' },
];

function localIsoDate(daysOffset = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function MatchesPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialStatus = (searchParams.get('status') as MatchStatus | 'all') || 'all';
  const initialCategory = (searchParams.get('category') as MatchCategory | 'all') || 'all';
  const initialQuery = searchParams.get('q') || '';
  const initialSource = searchParams.get('source') === 'local' ? 'local' : null;

  const [source, setSource] = useState<'local' | 'bigball'>(initialSource ?? 'bigball');
  const [selectedDate, setSelectedDate] = useState<string>(localIsoDate(0));
  const [selectedCategory, setSelectedCategory] = useState<MatchCategory | 'all'>(initialCategory);
  const [statusFilter, setStatusFilter] = useState<MatchStatus | 'all'>(initialStatus);
  const [searchQuery, setSearchQuery] = useState(initialQuery);
  const [selectedBbMatch, setSelectedBbMatch] = useState<BigBallMatchItem | null>(null);

  const { hasRole } = useAuth();
  const isAdmin = hasRole('admin');
  const { pushToast } = useToast();

  const bbStatus = useBigBallStatus();
  const bbActive = Boolean(bbStatus.data?.active);

  useEffect(() => {
    if (bbStatus.isSuccess && !bbActive && initialSource === null) {
      setSource('local');
    }
  }, [bbStatus.isSuccess, bbActive, initialSource]);

  const { data: localMatches, isLoading, isError, error, refetch, isFetching } = useMatches();
  const bbMatches = useBigBallMatches(source === 'bigball' && bbActive, undefined, selectedDate);
  const importMutation = useImportBigBallMatch();

  useEffect(() => {
    const q = searchParams.get('q') || '';
    const st = (searchParams.get('status') as MatchStatus | 'all') || 'all';
    const cat = (searchParams.get('category') as MatchCategory | 'all') || 'all';
    setSearchQuery(q);
    if (['all', 'live', 'upcoming', 'completed'].includes(st)) {
      setStatusFilter(st);
    }
    if (['all', 'international', 'women', 'leagues', 'domestic', 'other'].includes(cat)) {
      setSelectedCategory(cat);
    }
  }, [searchParams]);

  const updateParam = (key: string, val: string) => {
    const params = new URLSearchParams(searchParams);
    if (!val || val === 'all') params.delete(key);
    else params.set(key, val);
    setSearchParams(params, { replace: true });
  };

  // Base filtered list (by status & search) so category tab counts stay accurate.
  const statusAndSearchFiltered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list: Array<BigBallMatchItem | MatchSummary> =
      source === 'bigball' ? (bbMatches.data?.matches ?? []) : (localMatches ?? []);
    return list.filter((match) => {
      const matchesStatus = statusFilter === 'all' || match.status === statusFilter;
      const series = 'series' in match ? (match.series ?? '') : '';
      const matchesText =
        !q ||
        match.name.toLowerCase().includes(q) ||
        match.venue.toLowerCase().includes(q) ||
        series.toLowerCase().includes(q) ||
        match.team_a.name.toLowerCase().includes(q) ||
        match.team_b.name.toLowerCase().includes(q) ||
        match.team_a.short_name.toLowerCase().includes(q) ||
        match.team_b.short_name.toLowerCase().includes(q);
      return matchesStatus && matchesText;
    });
  }, [localMatches, bbMatches.data?.matches, source, statusFilter, searchQuery]);

  const categoryCounts = useMemo(() => {
    const counts: Record<MatchCategory, number> = {
      international: 0,
      women: 0,
      leagues: 0,
      domestic: 0,
      other: 0,
    };
    for (const m of statusAndSearchFiltered) {
      const cat: MatchCategory = ('category' in m && m.category) ? m.category : 'other';
      counts[cat] = (counts[cat] ?? 0) + 1;
    }
    return counts;
  }, [statusAndSearchFiltered]);

  const groupedSections = useMemo(() => {
    if (source !== 'bigball') {
      return [
        {
          key: 'other' as MatchCategory,
          label: 'Matches',
          description: 'Active local fixtures',
          badgeVariant: 'electric' as const,
          items: statusAndSearchFiltered,
        },
      ];
    }

    const cats =
      selectedCategory === 'all'
        ? MATCH_CATEGORIES
        : MATCH_CATEGORIES.filter((c) => c.key === selectedCategory);

    return cats
      .map((meta) => ({
        ...meta,
        items: statusAndSearchFiltered.filter((m) => {
          const cat: MatchCategory = ('category' in m && m.category) ? m.category : 'other';
          return cat === meta.key;
        }),
      }))
      .filter((section) => section.items.length > 0);
  }, [source, selectedCategory, statusAndSearchFiltered]);

  const handleImport = async (matchId: string, name: string) => {
    try {
      const res = await importMutation.mutateAsync(matchId);
      pushToast(`Imported "${name}" as ${res.local_match_id}`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to import match.', 'error');
    }
  };

  const activeLoading = source === 'bigball' ? bbMatches.isLoading : isLoading;
  const activeError = source === 'bigball' ? bbMatches.isError : isError;
  const activeErrObj = source === 'bigball' ? bbMatches.error : error;
  const activeRefetch = source === 'bigball' ? bbMatches.refetch : refetch;

  const renderMatchCard = (match: BigBallMatchItem | MatchSummary) => {
    const isBb = source === 'bigball' && 'source' in match && match.source === 'bigball';
    const bbItem = isBb ? (match as BigBallMatchItem) : null;
    const kickoffTime = bbItem?.date
      ? new Date(bbItem.date).toLocaleString(undefined, {
          month: 'short',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        })
      : null;

    return (
      <Card key={match.id} interactive className="flex h-full flex-col justify-between gap-5">
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <Badge
              variant={
                match.status === 'live'
                  ? 'live'
                  : match.status === 'upcoming'
                    ? 'gold'
                    : 'success'
              }
              pulse={match.status === 'live'}
            >
              {match.status}
            </Badge>
            <span className="kb-tabular truncate text-xs font-semibold text-[#e9dfc7]">
              {bbItem
                ? `${bbItem.format} • ${bbItem.series ?? 'Real'}`
                : `Inn ${match.current_innings} • ${match.overs_limit} ov`}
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

          {bbItem ? (
            bbItem.has_score ? (
              <div className="space-y-2 rounded-xl border border-slate-400/14 bg-[#10241b]/85 px-4 py-3 text-xs">
                <div className="flex items-center justify-between font-bold text-[#f6f1e1]">
                  <span className="truncate pr-2">{bbItem.team_a.name}</span>
                  <span className="kb-tabular font-[family-name:var(--font-display)] text-base">
                    {bbItem.home_score ?? '—'}
                  </span>
                </div>
                <div className="flex items-center justify-between font-bold text-[#f6f1e1]">
                  <span className="truncate pr-2">{bbItem.team_b.name}</span>
                  <span className="kb-tabular font-[family-name:var(--font-display)] text-base">
                    {bbItem.away_score ?? '—'}
                  </span>
                </div>
                {bbItem.result && (
                  <p className="border-t border-slate-400/12 pt-1.5 font-semibold text-[#ffc933]">
                    {bbItem.result}
                  </p>
                )}
              </div>
            ) : (
              <div className="rounded-xl border border-slate-400/14 bg-[#10241b]/85 px-4 py-3 text-xs">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-[#849687]">
                  Scheduled Kickoff
                </p>
                <p className="mt-0.5 font-semibold text-[#fde68a]">
                  {kickoffTime ?? 'Time TBD'}
                </p>
              </div>
            )
          ) : (
            <div className="flex items-end justify-between rounded-xl border border-slate-400/14 bg-[#10241b]/85 px-4 py-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#849687]">
                  Score
                </p>
                <p className="kb-tabular font-[family-name:var(--font-display)] text-2xl font-bold text-[#f6f1e1]">
                  {match.score}/{match.wickets}
                </p>
              </div>
              <div className="text-right">
                <p className="kb-tabular text-sm font-semibold text-[#ffc933]">
                  {match.overs} ov
                </p>
                <p className="kb-tabular text-[11px] text-[#c2c6b4]">
                  RR {match.run_rate.toFixed(2)}
                </p>
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-slate-400/12 pt-3 text-xs text-[#c2c6b4]">
          <span className="inline-flex min-w-0 items-center gap-1.5">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-[#e9dfc7]" />
            <span className="truncate">{match.venue}</span>
          </span>
          {bbItem ? (
            <div className="flex shrink-0 items-center gap-1.5">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setSelectedBbMatch(bbItem)}
              >
                Details
              </Button>
              {isAdmin && (
                <Button
                  variant="gold"
                  size="sm"
                  aria-label={`Import ${bbItem.name}`}
                  disabled={importMutation.isPending}
                  onClick={() => void handleImport(bbItem.id, bbItem.name)}
                >
                  <Download className="h-3.5 w-3.5" />
                </Button>
              )}
            </div>
          ) : (
            <Link
              to={`/live?matchId=${encodeURIComponent(match.id)}`}
              className="inline-flex shrink-0 items-center gap-1 font-semibold text-[#ffc933] hover:text-[#ffe08a]"
            >
              Open
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          )}
        </div>
      </Card>
    );
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Real Cricket Data"
        eyebrowVariant="electric"
        title="Matches"
        description="Organized into International, Women, T20 & Franchise Leagues, Domestic, and Regional & Club categories."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {source === 'bigball' && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setSelectedDate(localIsoDate(-1))}
              >
                Yesterday&apos;s Results
              </Button>
            )}
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void activeRefetch()}
              disabled={isFetching || bbMatches.isFetching}
              leftIcon={
                <RefreshCw
                  className={`h-4 w-4 ${isFetching || bbMatches.isFetching ? 'animate-spin' : ''}`}
                />
              }
            >
              Refresh
            </Button>
          </div>
        }
      />

      {source === 'bigball' && bbStatus.isSuccess && !bbActive && (
        <Card className="flex flex-col items-start gap-4 border-[#e9dfc7]/35 bg-[#1d3a2c]/25 p-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#e9dfc7]/40 bg-[#e9dfc7]/15 text-[#f1ead6]">
              <KeyRound className="h-5 w-5" />
            </span>
            <div className="space-y-1">
              <h2 className="text-base font-bold text-[#f6f1e1]">
                BigBall Data API Not Configured Yet
              </h2>
              <p className="text-xs leading-relaxed text-[#d9d5c3]">
                Add <code className="rounded bg-[#10241b] px-1.5 py-0.5 text-[#ffe08a]">BIGBALL_ENABLED=true</code>{' '}
                and <code className="rounded bg-[#10241b] px-1.5 py-0.5 text-[#ffe08a]">BIGBALL_API_KEY</code>{' '}
                to <strong>backend/.env</strong> and restart the backend.
              </p>
            </div>
          </div>
          <Button variant="secondary" size="sm" onClick={() => setSource('local')}>
            View Local Matches
          </Button>
        </Card>
      )}

      {(source === 'local' || bbActive) && (
        <>
          {/* Category Tabs with Live Counts */}
          {source === 'bigball' && (
            <div
              role="tablist"
              aria-label="Match categories"
              className="kb-no-scrollbar flex gap-2 overflow-x-auto pb-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={selectedCategory === 'all'}
                onClick={() => {
                  setSelectedCategory('all');
                  updateParam('category', 'all');
                }}
                className={cn(
                  'inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-full border px-4 py-2 text-xs font-semibold transition',
                  selectedCategory === 'all'
                    ? 'border-[#ffc933]/60 bg-[#ffc933] text-[#1c1503]'
                    : 'border-slate-400/20 bg-[#173125] text-[#c2c6b4] hover:border-[#e9dfc7]/40 hover:text-[#f6f1e1]',
                )}
              >
                <span>All Categories</span>
                <span className="kb-tabular rounded-full bg-black/20 px-1.5 py-0.5 text-[10px]">
                  {statusAndSearchFiltered.length}
                </span>
              </button>

              {MATCH_CATEGORIES.map((cat) => {
                const count = categoryCounts[cat.key] ?? 0;
                const active = selectedCategory === cat.key;
                return (
                  <button
                    key={cat.key}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => {
                      setSelectedCategory(cat.key);
                      updateParam('category', cat.key);
                    }}
                    className={cn(
                      'inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-full border px-4 py-2 text-xs font-semibold transition',
                      active
                        ? 'border-[#e9dfc7]/60 bg-[#e9dfc7] text-[#1d3a2c]'
                        : 'border-slate-400/20 bg-[#173125] text-[#c2c6b4] hover:border-[#e9dfc7]/40 hover:text-[#f6f1e1]',
                    )}
                  >
                    <span>{cat.label}</span>
                    <span className="kb-tabular rounded-full bg-black/20 px-1.5 py-0.5 text-[10px]">
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Status, Date Picker & Search */}
          <Card className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap gap-2">
              {statusOptions.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => {
                    setStatusFilter(option.value);
                    updateParam('status', option.value);
                  }}
                  className="cursor-pointer rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e9dfc7]"
                >
                  <Badge
                    variant={
                      statusFilter === option.value
                        ? option.value === 'live'
                          ? 'live'
                          : option.value === 'completed'
                            ? 'success'
                            : option.value === 'upcoming'
                              ? 'gold'
                              : 'electric'
                        : 'neutral'
                    }
                    pulse={option.value === 'live' && statusFilter === 'live'}
                  >
                    {option.label}
                  </Badge>
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {source === 'bigball' && (
                <div className="flex items-center gap-1.5">
                  <input
                    type="date"
                    aria-label="Filter matches by date"
                    value={selectedDate === 'all' ? '' : selectedDate}
                    onChange={(e) => setSelectedDate(e.target.value || 'all')}
                    className="h-10 rounded-xl border border-slate-400/20 bg-[#10241b] px-3 text-xs font-semibold text-[#f6f1e1] focus:border-[#e9dfc7] focus:outline-none"
                  />
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => setSelectedDate(localIsoDate(0))}
                  >
                    Today
                  </Button>
                </div>
              )}
              <div className="w-full sm:w-64">
                <Input
                  id="match-search"
                  placeholder="Search team, series, or venue..."
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  leftIcon={<Search className="h-4 w-4" />}
                />
              </div>
            </div>
          </Card>

          {activeLoading ? (
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {[1, 2, 3].map((slot) => (
                <Card key={slot} className="space-y-4">
                  <Skeleton className="h-5 w-24" rounded="full" />
                  <Skeleton className="h-10 w-full" rounded="md" />
                  <Skeleton className="h-14 w-full" rounded="md" />
                </Card>
              ))}
            </div>
          ) : activeError ? (
            <Card className="flex flex-col items-center gap-4 border-[#d7372f]/35 bg-[#d7372f]/8 py-10 text-center">
              <AlertCircle className="h-8 w-8 text-[#fda4af]" />
              <div className="space-y-1">
                <h3 className="text-lg font-semibold text-[#f6f1e1]">Unable to load matches</h3>
                <p className="text-sm text-[#fecdd3]">
                  {activeErrObj instanceof Error
                    ? activeErrObj.message
                    : 'Check that the backend API is running.'}
                </p>
              </div>
              <Button variant="secondary" size="sm" onClick={() => void activeRefetch()}>
                Try Again
              </Button>
            </Card>
          ) : groupedSections.length === 0 ? (
            <EmptyState
              icon={<CalendarDays className="h-6 w-6" />}
              title="No Matching Fixtures"
              description={`No real matches found for ${selectedDate === 'all' ? 'this filter' : selectedDate}. Try another category or date.`}
            />
          ) : (
            <div className="space-y-8">
              {groupedSections.map((section) => (
                <section key={section.key} className="space-y-4">
                  <div className="flex flex-wrap items-end justify-between gap-2 border-b border-slate-400/14 pb-2.5">
                    <div>
                      <div className="flex items-center gap-2.5">
                        <h2 className="text-xl font-bold text-[#f6f1e1]">{section.label}</h2>
                        <Badge variant={section.badgeVariant}>
                          {section.items.length}
                        </Badge>
                      </div>
                      <p className="mt-0.5 text-xs text-[#c2c6b4]">{section.description}</p>
                    </div>
                  </div>
                  <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                    {section.items.map(renderMatchCard)}
                  </div>
                </section>
              ))}
            </div>
          )}
        </>
      )}

      <BigBallMatchModal match={selectedBbMatch} onClose={() => setSelectedBbMatch(null)} />
    </div>
  );
}
