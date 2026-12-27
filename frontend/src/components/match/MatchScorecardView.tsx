import { useState } from 'react';
import { AlertCircle, ClipboardList } from 'lucide-react';
import { EmptyState } from '@/components/common/EmptyState';
import { Badge, Card, Skeleton } from '@/components/ui';
import { useMatchScorecard } from '@/hooks/useMatches';
import { cn } from '@/utils/cn';

interface MatchScorecardViewProps {
  matchId: string;
}

export function MatchScorecardView({ matchId }: MatchScorecardViewProps) {
  const { data, isLoading, isError } = useMatchScorecard(matchId, Boolean(matchId));
  const [selectedInnings, setSelectedInnings] = useState<number | null>(null);

  if (isLoading) {
    return (
      <Card className="space-y-3">
        <Skeleton className="h-8 w-48" rounded="full" />
        <Skeleton className="h-32 w-full" rounded="md" />
        <Skeleton className="h-32 w-full" rounded="md" />
      </Card>
    );
  }

  if (isError) {
    return (
      <Card className="flex items-center gap-2.5 border-[#d7372f]/35 bg-[#d7372f]/10 p-5 text-sm text-[#fecdd3]">
        <AlertCircle className="h-5 w-5 shrink-0" />
        <span>Unable to load match scorecard right now.</span>
      </Card>
    );
  }

  const inningsList = data?.innings ?? [];
  if (inningsList.length === 0) {
    return (
      <EmptyState
        icon={<ClipboardList className="h-6 w-6" />}
        title="No Scorecard Yet"
        description="Batting and bowling tables populate automatically once deliveries are recorded."
      />
    );
  }

  const active =
    inningsList.find((i) => i.innings_number === selectedInnings) ??
    inningsList[inningsList.length - 1];

  return (
    <div className="space-y-5">
      {/* Innings Selector */}
      <div className="flex gap-2 overflow-x-auto pb-1 kb-no-scrollbar">
        {inningsList.map((inn) => {
          const isActive = inn.innings_number === active.innings_number;
          return (
            <button
              key={inn.innings_number}
              type="button"
              onClick={() => setSelectedInnings(inn.innings_number)}
              className={cn(
                'shrink-0 cursor-pointer rounded-full border px-3.5 py-1.5 text-xs font-semibold transition',
                isActive
                  ? 'border-[#ffc933]/60 bg-[#ffc933]/18 text-[#ffe08a]'
                  : 'border-slate-400/18 bg-[#173125] text-[#c2c6b4] hover:text-[#f6f1e1]',
              )}
            >
              Inn {inn.innings_number}: {inn.batting_team.toUpperCase()} {inn.runs}/{inn.wickets} ({inn.overs})
            </button>
          );
        })}
      </div>

      {/* Batting Table */}
      <Card className="space-y-3" padding="sm">
        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
          <h3 className="text-base font-bold text-[#f6f1e1]">
            Batting — {active.batting_team.toUpperCase()}
          </h3>
          <Badge variant="electric">
            {active.runs}/{active.wickets} ({active.overs} ov • RR {active.run_rate.toFixed(2)})
          </Badge>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[460px] text-left text-xs sm:text-sm">
            <thead className="border-b border-slate-400/15 text-[11px] font-semibold uppercase tracking-wider text-[#c2c6b4]">
              <tr>
                <th className="py-2.5 pr-3">Batter</th>
                <th className="py-2.5 px-2 text-right">R</th>
                <th className="py-2.5 px-2 text-right">B</th>
                <th className="py-2.5 px-2 text-right">4s</th>
                <th className="py-2.5 px-2 text-right">6s</th>
                <th className="py-2.5 pl-2 text-right">SR</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-400/10">
              {active.batting.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-5 text-center text-[#c2c6b4]">
                    No batting entries yet.
                  </td>
                </tr>
              ) : (
                active.batting.map((row) => (
                  <tr key={row.name} className="hover:bg-white/[0.03]">
                    <td className="py-2.5 pr-3">
                      <p className="font-semibold text-[#f6f1e1]">
                        {row.name}
                        {!row.is_out && <span className="ml-1 text-[#ffc933]">*</span>}
                      </p>
                      <p className="text-[11px] text-[#c2c6b4]">
                        {row.is_out ? row.dismissal : 'not out'}
                      </p>
                    </td>
                    <td className="kb-tabular py-2.5 px-2 text-right font-bold text-[#f6f1e1]">
                      {row.runs}
                    </td>
                    <td className="kb-tabular py-2.5 px-2 text-right text-[#c2c6b4]">
                      {row.balls}
                    </td>
                    <td className="kb-tabular py-2.5 px-2 text-right text-[#e9dfc7]">
                      {row.fours}
                    </td>
                    <td className="kb-tabular py-2.5 px-2 text-right text-[#fde68a]">
                      {row.sixes}
                    </td>
                    <td className="kb-tabular py-2.5 pl-2 text-right text-[#c2c6b4]">
                      {row.strike_rate.toFixed(1)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-400/12 px-1 pt-2.5 text-xs text-[#c2c6b4]">
          <span>
            Extras: <strong className="text-[#f6f1e1]">{active.extras.total}</strong> (w{' '}
            {active.extras.wides}, nb {active.extras.no_balls}, b {active.extras.byes}, lb{' '}
            {active.extras.leg_byes})
          </span>
          <span className="kb-tabular font-semibold text-[#ffc933]">
            Total: {active.runs}/{active.wickets} ({active.overs} ov)
          </span>
        </div>
      </Card>

      {/* Bowling Table */}
      <Card className="space-y-3" padding="sm">
        <h3 className="px-1 text-base font-bold text-[#f6f1e1]">
          Bowling — {active.bowling_team.toUpperCase()}
        </h3>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[440px] text-left text-xs sm:text-sm">
            <thead className="border-b border-slate-400/15 text-[11px] font-semibold uppercase tracking-wider text-[#c2c6b4]">
              <tr>
                <th className="py-2.5 pr-3">Bowler</th>
                <th className="py-2.5 px-2 text-right">O</th>
                <th className="py-2.5 px-2 text-right">M</th>
                <th className="py-2.5 px-2 text-right">R</th>
                <th className="py-2.5 px-2 text-right">W</th>
                <th className="py-2.5 pl-2 text-right">ECON</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-400/10">
              {active.bowling.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-5 text-center text-[#c2c6b4]">
                    No bowling entries yet.
                  </td>
                </tr>
              ) : (
                active.bowling.map((row) => (
                  <tr key={row.name} className="hover:bg-white/[0.03]">
                    <td className="py-2.5 pr-3 font-semibold text-[#f6f1e1]">{row.name}</td>
                    <td className="kb-tabular py-2.5 px-2 text-right text-[#c2c6b4]">{row.overs}</td>
                    <td className="kb-tabular py-2.5 px-2 text-right text-[#c2c6b4]">{row.maidens}</td>
                    <td className="kb-tabular py-2.5 px-2 text-right text-[#c2c6b4]">{row.runs}</td>
                    <td className="kb-tabular py-2.5 px-2 text-right font-bold text-[#ffc933]">
                      {row.wickets}
                    </td>
                    <td className="kb-tabular py-2.5 pl-2 text-right text-[#e9dfc7]">
                      {row.economy.toFixed(2)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Fall of Wickets */}
      {active.fall_of_wickets.length > 0 && (
        <Card className="space-y-2.5" padding="sm">
          <h3 className="px-1 text-sm font-bold text-[#f6f1e1]">Fall of Wickets</h3>
          <div className="flex flex-wrap gap-2 px-1">
            {active.fall_of_wickets.map((f) => (
              <span
                key={f.wicket_number}
                className="rounded-lg border border-slate-400/16 bg-[#10241b] px-2.5 py-1.5 text-xs text-[#c2c6b4]"
              >
                <strong className="text-[#f6f1e1]">
                  {f.score}-{f.wicket_number}
                </strong>{' '}
                ({f.batter}, {f.overs})
              </span>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
