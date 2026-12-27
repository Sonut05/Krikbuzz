import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Flame,
  MessageSquareText,
  Sparkles,
  Zap,
} from 'lucide-react';
import { Badge, Card, Skeleton } from '@/components/ui';
import { useMatchCommentary } from '@/hooks/useAi';
import type { AICommentaryItem, CommentaryFilter } from '@/types/ai';
import { cn } from '@/utils/cn';

interface LiveCommentaryFeedProps {
  matchId: string;
  liveItems?: AICommentaryItem[];
}

function eventIcon(eventType: string) {
  switch (eventType) {
    case 'wicket':
    case 'bowling_milestone':
      return <AlertTriangle className="h-4 w-4 text-[#f47d80]" />;
    case 'six':
      return <Flame className="h-4 w-4 text-[#e2b779]" />;
    case 'four':
      return <Zap className="h-4 w-4 text-[#e9dfc7]" />;
    case 'half_century':
    case 'century':
    case 'powerplay':
    case 'maiden_over':
    case 'innings_complete':
    case 'match_complete':
      return <Award className="h-4 w-4 text-[#e2b779]" />;
    default:
      return <MessageSquareText className="h-4 w-4 text-[#93a596]" />;
  }
}

function eventBadgeTone(eventType: string): string {
  if (eventType === 'wicket' || eventType === 'bowling_milestone') {
    return 'border-[#d7372f]/50 bg-[#d7372f]/15 text-[#ff8fa2]';
  }
  if (eventType === 'six' || eventType === 'half_century' || eventType === 'century') {
    return 'border-[#e8bd7a]/50 bg-[#e8bd7a]/15 text-[#ffe08a]';
  }
  if (eventType === 'four' || eventType === 'powerplay') {
    return 'border-[#ffd75e]/50 bg-[#ffc933]/20 text-[#f1ead6]';
  }
  return 'border-[#e9dfc7]/20 bg-[#153023] text-[#e2decd]';
}

const FILTER_TABS: { key: CommentaryFilter; label: string }[] = [
  { key: 'all', label: 'All Commentary' },
  { key: 'ai', label: 'AI Commentary' },
  { key: 'important', label: 'Important Events' },
];

export function LiveCommentaryFeed({ matchId, liveItems = [] }: LiveCommentaryFeedProps) {
  const [filter, setFilter] = useState<CommentaryFilter>('all');
  const query = useMatchCommentary(matchId, filter, 40, Boolean(matchId));

  const mergedItems = useMemo(() => {
    const bySeq = new Map<number, AICommentaryItem>();
    for (const item of query.data?.items ?? []) {
      bySeq.set(item.ball_sequence, item);
    }
    for (const item of liveItems) {
      if (filter === 'ai' && item.commentary_type !== 'ai') continue;
      if (filter === 'important' && !item.is_important) continue;
      bySeq.set(item.ball_sequence, item);
    }
    return Array.from(bySeq.values()).sort((a, b) => b.ball_sequence - a.ball_sequence);
  }, [query.data?.items, liveItems, filter]);

  const latest = mergedItems[0];
  const older = mergedItems.slice(1, 25);

  return (
    <Card className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-white">
          <Sparkles className="h-4.5 w-4.5 text-[#e2b779]" />
          <span>AI Match Commentary</span>
        </div>
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Commentary filter">
          {FILTER_TABS.map((tab) => {
            const active = filter === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setFilter(tab.key)}
                className={cn(
                  'rounded-full border px-3 py-1 text-xs font-semibold transition-colors',
                  active
                    ? 'border-[#ffd75e]/60 bg-[#ffc933]/25 text-white'
                    : 'border-[#e9dfc7]/16 bg-[#10241b]/70 text-[#c2c6b4] hover:border-[#e9dfc7]/35 hover:text-white',
                )}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {query.isLoading && mergedItems.length === 0 ? (
        <div className="space-y-2.5">
          <Skeleton className="h-20 w-full" rounded="md" />
          <Skeleton className="h-14 w-full" rounded="md" />
          <Skeleton className="h-14 w-full" rounded="md" />
        </div>
      ) : mergedItems.length === 0 ? (
        <div className="rounded-xl border border-[#e9dfc7]/12 bg-[#10241b]/70 p-5 text-center text-sm text-[#d9d5c3]">
          {filter === 'ai'
            ? 'No Gemini-authored commentary entries yet. Key moments use AI when GEMINI_API_KEY is configured.'
            : filter === 'important'
              ? 'No boundaries, wickets, or milestones recorded in commentary yet.'
              : 'Waiting for ball-by-ball commentary...'}
        </div>
      ) : (
        <div className="space-y-3" data-testid="commentary-feed-list">
          {latest && (
            <div
              data-testid="commentary-latest"
              className="rounded-2xl border border-[#e8bd7a]/40 bg-gradient-to-br from-[#1d3a2c] to-[#153023] p-4 shadow-[0_0_24px_rgba(232,189,122,0.12)]"
            >
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={cn(
                      'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-bold uppercase',
                      eventBadgeTone(latest.event_type),
                    )}
                  >
                    {eventIcon(latest.event_type)}
                    {latest.event_type.replace(/_/g, ' ')}
                  </span>
                  <Badge variant={latest.commentary_type === 'ai' ? 'gold' : 'neutral'}>
                    {latest.commentary_type === 'ai' ? 'AI' : 'Broadcast'}
                  </Badge>
                  <span className="kb-tabular text-xs font-semibold text-[#e2b779]">
                    Ov {latest.over_number}.{latest.ball_number}
                  </span>
                </div>
                <span className="kb-tabular text-xs font-semibold text-[#e9dfc7]">
                  {latest.score_snapshot}
                </span>
              </div>
              <p className="text-sm font-medium leading-relaxed text-white">
                {latest.commentary_text}
              </p>
              <p className="mt-2 text-[11px] text-[#aab3a0]">
                {latest.bowler ?? 'Bowler'} to {latest.batter ?? 'Batter'} • Seq #{latest.ball_sequence}
              </p>
            </div>
          )}

          <div className="space-y-2">
            {older.map((item) => (
              <div
                key={item.ball_sequence}
                className="flex items-start gap-3 rounded-xl border border-[#e9dfc7]/10 bg-[#10241b]/72 px-4 py-3"
              >
                <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[#e9dfc7]/20 bg-[#153023]">
                  {eventIcon(item.event_type)}
                </span>
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="text-sm leading-snug text-[#dbe8ff]">{item.commentary_text}</p>
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#93a596]">
                    <span className="kb-tabular font-semibold text-[#d9d5c3]">
                      Ov {item.over_number}.{item.ball_number}
                    </span>
                    <span>•</span>
                    <span>{item.score_snapshot}</span>
                    <span>•</span>
                    <span>Seq #{item.ball_sequence}</span>
                    {item.commentary_type === 'ai' && (
                      <Badge variant="gold" className="px-1.5 py-0 text-[10px]">
                        AI
                      </Badge>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </Card>
  );
}
