import { useState } from 'react';
import { BarChart3, Trophy, Users } from 'lucide-react';
import { TrendBarChart } from '@/components/admin/AdminCharts';
import { Badge, Card, Skeleton } from '@/components/ui';
import { useAdminAnalytics } from '@/hooks/useAdmin';

export function AdminAnalyticsPage() {
  const [days, setDays] = useState(14);
  const { data, isLoading, isError } = useAdminAnalytics({ days });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Badge variant="electric">Insights</Badge>
          <h1 className="mt-2 text-2xl font-bold text-white sm:text-3xl">Analytics & Reports</h1>
          <p className="mt-1 text-sm text-[#d9d5c3]">
            Registration trends, prediction volume, match participation, and top performers.
          </p>
        </div>

        <select
          aria-label="Analytics date range"
          value={days}
          onChange={(e) => setDays(Number(e.target.value))}
          className="h-10 rounded-xl border border-[#e9dfc7]/22 bg-[#10241b] px-3 text-xs font-semibold text-white"
        >
          <option value={7}>Last 7 days</option>
          <option value={14}>Last 14 days</option>
          <option value={30}>Last 30 days</option>
          <option value={60}>Last 60 days</option>
        </select>
      </div>

      {isLoading ? (
        <div className="grid gap-4 md:grid-cols-2">
          <Skeleton className="h-64 w-full" rounded="lg" />
          <Skeleton className="h-64 w-full" rounded="lg" />
        </div>
      ) : isError || !data ? (
        <Card className="border-[#d7372f]/35 bg-[#d7372f]/8 py-10 text-center text-sm text-[#f9a8aa]">
          Unable to load analytics data.
        </Card>
      ) : (
        <>
          <div className="grid gap-5 md:grid-cols-2">
            <Card className="space-y-4">
              <div className="flex items-center gap-2 text-sm font-bold text-white">
                <Users className="h-4.5 w-4.5 text-[#ffd75e]" />
                <span>User Registration Trend</span>
              </div>
              <TrendBarChart
                data={data.user_registration_trends}
                accent="electric"
                label="User registration trend bar chart"
              />
            </Card>

            <Card className="space-y-4">
              <div className="flex items-center gap-2 text-sm font-bold text-white">
                <BarChart3 className="h-4.5 w-4.5 text-[#e2b779]" />
                <span>Prediction Activity Trend</span>
              </div>
              <TrendBarChart
                data={data.prediction_activity_trends}
                accent="gold"
                label="Prediction activity trend bar chart"
              />
            </Card>
          </div>

          <Card className="space-y-4 overflow-x-auto">
            <h2 className="text-base font-bold text-white">Match-Wise Participation</h2>
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#e9dfc7]/14 text-[11px] font-semibold uppercase tracking-[0.08em] text-[#93a596]">
                <tr>
                  <th className="py-2 pr-3">Match</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3 text-right">Predictions</th>
                  <th className="py-2 pr-3 text-right">Unique Fans</th>
                  <th className="py-2 text-right">Points Awarded</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e9dfc7]/10">
                {data.match_participation.map((row) => (
                  <tr key={row.match_id}>
                    <td className="py-2.5 pr-3 font-semibold text-white">
                      {row.match_name}
                      <span className="ml-1.5 text-[11px] font-normal text-[#93a596]">
                        ({row.match_id})
                      </span>
                    </td>
                    <td className="py-2.5 pr-3">
                      <Badge variant={row.status === 'live' ? 'live' : 'neutral'}>
                        {row.status}
                      </Badge>
                    </td>
                    <td className="kb-tabular py-2.5 pr-3 text-right">{row.total_predictions}</td>
                    <td className="kb-tabular py-2.5 pr-3 text-right">{row.unique_users}</td>
                    <td className="kb-tabular py-2.5 text-right font-bold text-[#e2b779]">
                      {row.points_awarded}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>

          <div className="grid gap-5 md:grid-cols-2">
            <Card className="space-y-3">
              <h2 className="text-base font-bold text-white">Most Active Users</h2>
              {data.most_active_users.length === 0 ? (
                <p className="text-xs text-[#93a596]">No prediction activity yet.</p>
              ) : (
                data.most_active_users.map((u, idx) => (
                  <div
                    key={u.user_id}
                    className="flex items-center justify-between rounded-xl border border-[#e9dfc7]/10 bg-[#10241b]/70 px-3.5 py-2.5 text-xs"
                  >
                    <span className="font-semibold text-white">
                      #{idx + 1} {u.display_name}
                    </span>
                    <span className="kb-tabular text-[#e9dfc7]">
                      {u.total_predictions} picks
                    </span>
                  </div>
                ))
              )}
            </Card>

            <Card className="space-y-3">
              <div className="flex items-center gap-2">
                <Trophy className="h-4.5 w-4.5 text-[#e2b779]" />
                <h2 className="text-base font-bold text-white">Top Performing Users</h2>
              </div>
              {data.top_performing_users.length === 0 ? (
                <p className="text-xs text-[#93a596]">No scored predictions yet.</p>
              ) : (
                data.top_performing_users.map((u, idx) => (
                  <div
                    key={u.user_id}
                    className="flex items-center justify-between rounded-xl border border-[#e9dfc7]/10 bg-[#10241b]/70 px-3.5 py-2.5 text-xs"
                  >
                    <span className="font-semibold text-white">
                      #{idx + 1} {u.display_name}
                    </span>
                    <span className="kb-tabular font-bold text-[#e2b779]">
                      {u.total_points} pts ({u.correct_predictions} exact)
                    </span>
                  </div>
                ))
              )}
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
