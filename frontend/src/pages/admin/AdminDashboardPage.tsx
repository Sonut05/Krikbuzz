import { Link } from 'react-router-dom';
import {
  Activity,
  AlertCircle,
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  Radio,
  Trophy,
  Users,
} from 'lucide-react';
import { StatusDistributionBar } from '@/components/admin/AdminCharts';
import { Badge, Button, Card, Skeleton } from '@/components/ui';
import { useAdminDashboard } from '@/hooks/useAdmin';

export function AdminDashboardPage() {
  const { data, isLoading, isError, error, refetch } = useAdminDashboard();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Badge variant="gold">Overview</Badge>
          <h1 className="mt-2 text-2xl font-bold text-white sm:text-3xl">Admin Dashboard</h1>
          <p className="mt-1 text-sm text-[#d9d5c3]">
            Live platform metrics across users, matches, predictions, and awarded points.
          </p>
        </div>
        <Link to="/admin/matches">
          <Button variant="gold" size="sm" rightIcon={<ArrowRight className="h-4 w-4" />}>
            Manage Matches
          </Button>
        </Link>
      </div>

      {isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[1, 2, 3, 4].map((k) => (
            <Skeleton key={k} className="h-28 w-full" rounded="lg" />
          ))}
        </div>
      ) : isError || !data ? (
        <Card className="flex flex-col items-center gap-3 border-[#d7372f]/35 bg-[#d7372f]/8 py-10 text-center">
          <AlertCircle className="h-7 w-7 text-[#f47d80]" />
          <p className="text-sm text-[#f9a8aa]">
            {error instanceof Error ? error.message : 'Unable to load dashboard metrics.'}
          </p>
          <Button variant="secondary" size="sm" onClick={() => void refetch()}>
            Retry
          </Button>
        </Card>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[
              {
                label: 'Registered Users',
                value: data.total_users,
                sub: `${data.active_users} active`,
                icon: Users,
                tone: 'text-[#e9dfc7]',
              },
              {
                label: 'Total Matches',
                value: data.total_matches,
                sub: `${data.live_matches} live right now`,
                icon: CalendarDays,
                tone: 'text-[#ffc933]',
              },
              {
                label: 'Total Predictions',
                value: data.total_predictions,
                sub: `${data.scored_predictions} scored`,
                icon: Activity,
                tone: 'text-[#ffd75e]',
              },
              {
                label: 'Points Awarded',
                value: data.total_prediction_points,
                sub: 'Verified over scoring',
                icon: Trophy,
                tone: 'text-[#e2b779]',
              },
            ].map(({ label, value, sub, icon: Icon, tone }) => (
              <Card key={label} className="space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold uppercase tracking-[0.08em] text-[#93a596]">
                    {label}
                  </p>
                  <Icon className={`h-4.5 w-4.5 ${tone}`} />
                </div>
                <p className="kb-tabular font-[family-name:var(--font-display)] text-3xl font-bold text-white">
                  {value}
                </p>
                <p className="text-xs text-[#d9d5c3]">{sub}</p>
              </Card>
            ))}
          </div>

          <Card className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-white">Match Lifecycle Distribution</h2>
              <Link to="/admin/live" className="text-xs font-semibold text-[#e9dfc7] hover:text-[#e2b779]">
                Open Live Control →
              </Link>
            </div>
            <StatusDistributionBar
              segments={[
                { label: 'Live', value: data.live_matches, color: '#d7372f' },
                { label: 'Upcoming', value: data.upcoming_matches, color: '#e8bd7a' },
                { label: 'Completed', value: data.completed_matches, color: '#ffc933' },
                { label: 'Cancelled', value: data.cancelled_matches, color: '#849687' },
              ]}
            />
          </Card>

          <Card className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-white">Recent Platform Activity</h2>
              <Badge variant="electric">Latest 10</Badge>
            </div>
            {data.recent_activity.length === 0 ? (
              <p className="py-6 text-center text-sm text-[#93a596]">No recent activity recorded yet.</p>
            ) : (
              <div className="space-y-2.5">
                {data.recent_activity.map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#e9dfc7]/10 bg-[#10241b]/70 px-4 py-3"
                  >
                    <div className="flex items-center gap-3">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#ffd75e]/25 bg-[#ffc933]/12 text-[#e9dfc7]">
                        {item.kind === 'ball_bowled' ? (
                          <Radio className="h-4 w-4 text-[#f47d80]" />
                        ) : item.kind === 'user_registered' ? (
                          <Users className="h-4 w-4" />
                        ) : (
                          <CheckCircle2 className="h-4 w-4 text-[#e2b779]" />
                        )}
                      </span>
                      <div>
                        <p className="text-sm font-semibold text-white">{item.title}</p>
                        <p className="text-xs text-[#d9d5c3]">{item.subtitle}</p>
                      </div>
                    </div>
                    <span className="kb-tabular text-[11px] text-[#93a596]">
                      {new Date(item.timestamp).toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
