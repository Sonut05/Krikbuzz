import { useState } from 'react';
import { Radio, Users } from 'lucide-react';
import { MatchChatPanel } from '@/components/chat/MatchChatPanel';
import { PageHeader } from '@/components/common/PageHeader';
import { Badge, Card } from '@/components/ui';
import { useMatches } from '@/hooks/useMatches';
import { cn } from '@/utils/cn';

export function FanChatPage() {
  const { data: matches } = useMatches();
  const [selectedMatchId, setSelectedMatchId] = useState('demo');
  const activeMatch = matches?.find((m) => m.id === selectedMatchId) ?? matches?.[0];
  const roomId = activeMatch?.id ?? 'demo';

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Matchday Lounge"
        eyebrowVariant="success"
        title="Fan Chat"
        description="Real-time match-specific fan rooms protected by AI-powered moderation, reporting, and rate limiting."
      />

      <div className="grid gap-5 lg:grid-cols-12">
        <Card className="space-y-4 lg:col-span-3">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-white">Match Rooms</span>
            <Badge variant="electric">{matches?.length ?? 1}</Badge>
          </div>
          <div className="space-y-2">
            {(matches && matches.length > 0
              ? matches
              : [{ id: 'demo', team_a: { short_name: 'MUM' }, team_b: { short_name: 'BLR' }, status: 'live' as const, score: 0, wickets: 0 }]
            ).map((match) => (
              <button
                key={match.id}
                type="button"
                onClick={() => setSelectedMatchId(match.id)}
                className={cn(
                  'flex w-full cursor-pointer items-center justify-between rounded-xl border px-3.5 py-2.5 text-left text-sm transition',
                  roomId === match.id
                    ? 'border-[#ffd75e]/60 bg-[#ffc933]/18 text-white'
                    : 'border-[#e9dfc7]/12 bg-[#10241b]/70 text-[#d9d5c3] hover:text-white',
                )}
              >
                <span className="truncate font-semibold">
                  {match.team_a.short_name} vs {match.team_b.short_name}
                </span>
                {match.status === 'live' ? (
                  <Radio className="h-3.5 w-3.5 shrink-0 text-[#f47d80]" />
                ) : (
                  <Users className="h-3.5 w-3.5 shrink-0 text-[#ffd75e]" />
                )}
              </button>
            ))}
          </div>
        </Card>

        <div className="lg:col-span-9">
          <MatchChatPanel
            matchId={roomId}
            title={
              activeMatch
                ? `${activeMatch.team_a.short_name} vs ${activeMatch.team_b.short_name} — Live Lounge`
                : 'Live Fan Chat'
            }
          />
        </div>
      </div>
    </div>
  );
}
