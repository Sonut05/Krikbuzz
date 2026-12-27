import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  Award,
  Flame,
  LogOut,
  Mail,
  MessageSquare,
  Radio,
  Shield,
  ShieldCheck,
  Sparkles,
  Trophy,
} from 'lucide-react';
import { PageHeader } from '@/components/common/PageHeader';
import { Badge, Button, Card, Skeleton } from '@/components/ui';
import { useAuth } from '@/hooks/useAuth';
import { useLeaderboard, useMyPredictions } from '@/hooks/usePredictions';

export function ProfilePage() {
  const { user, logout, hasRole } = useAuth();
  const navigate = useNavigate();
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const myPredsQuery = useMyPredictions('demo', Boolean(user));
  const leaderboardQuery = useLeaderboard('demo', 50, 0);

  const predictions = useMemo(() => myPredsQuery.data?.predictions ?? [], [myPredsQuery.data]);
  const totalPoints = useMemo(
    () => predictions.reduce((sum, p) => sum + p.points, 0),
    [predictions],
  );
  const exactCalls = useMemo(
    () => predictions.filter((p) => p.status === 'scored' && p.points === 10).length,
    [predictions],
  );
  const myRank = useMemo(() => {
    if (!user || !leaderboardQuery.data?.entries) return null;
    return leaderboardQuery.data.entries.find((e) => e.user_id === user.id)?.rank ?? null;
  }, [user, leaderboardQuery.data]);

  const handleLogout = async () => {
    setIsLoggingOut(true);
    try {
      await logout();
      navigate('/login', { replace: true });
    } finally {
      setIsLoggingOut(false);
    }
  };

  if (!user) return null;

  const joinedLabel = user.created_at
    ? new Date(user.created_at).toLocaleDateString(undefined, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      })
    : 'Active session';

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Personal Dashboard"
        eyebrowVariant={user.role === 'admin' ? 'gold' : 'success'}
        title={`Welcome back, ${user.name}`}
        description="Track your prediction stats, leaderboard position, recent match activity, and account security."
        actions={
          <div className="flex flex-wrap items-center gap-2.5">
            {hasRole('admin') && (
              <Link to="/admin">
                <Button variant="gold" size="sm" leftIcon={<Shield className="h-4 w-4" />}>
                  Admin Console
                </Button>
              </Link>
            )}
            <Button
              variant="danger"
              size="sm"
              disabled={isLoggingOut}
              onClick={handleLogout}
              leftIcon={<LogOut className="h-4 w-4" />}
            >
              {isLoggingOut ? 'Signing Out...' : 'Logout'}
            </Button>
          </div>
        }
      />

      {/* Personal Stats Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="flex items-center justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#c2c6b4]">
              Total Points
            </p>
            <p className="kb-tabular mt-1 font-[family-name:var(--font-display)] text-3xl font-bold text-[#f6f1e1]">
              {myPredsQuery.isLoading ? '—' : totalPoints}
            </p>
          </div>
          <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#e8bd7a]/35 bg-[#e8bd7a]/14 text-[#fde68a]">
            <Trophy className="h-5 w-5" />
          </span>
        </Card>

        <Card className="flex items-center justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#c2c6b4]">
              Leaderboard Rank
            </p>
            <p className="kb-tabular mt-1 font-[family-name:var(--font-display)] text-3xl font-bold text-[#ffc933]">
              {leaderboardQuery.isLoading ? '—' : myRank ? `#${myRank}` : 'Unranked'}
            </p>
          </div>
          <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#ffc933]/35 bg-[#ffc933]/14 text-[#ffe08a]">
            <Award className="h-5 w-5" />
          </span>
        </Card>

        <Card className="flex items-center justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#c2c6b4]">
              Exact Calls
            </p>
            <p className="kb-tabular mt-1 font-[family-name:var(--font-display)] text-3xl font-bold text-[#e9dfc7]">
              {myPredsQuery.isLoading ? '—' : exactCalls}
            </p>
          </div>
          <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#e9dfc7]/35 bg-[#e9dfc7]/14 text-[#f1ead6]">
            <Flame className="h-5 w-5" />
          </span>
        </Card>

        <Card className="flex items-center justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#c2c6b4]">
              Total Picks
            </p>
            <p className="kb-tabular mt-1 font-[family-name:var(--font-display)] text-3xl font-bold text-[#f6f1e1]">
              {myPredsQuery.isLoading ? '—' : predictions.length}
            </p>
          </div>
          <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-400/20 bg-[#10241b] text-[#c2c6b4]">
            <Activity className="h-5 w-5" />
          </span>
        </Card>
      </div>

      <div className="grid gap-5 lg:grid-cols-12">
        {/* Account Card */}
        <Card variant="accent" className="space-y-5 lg:col-span-4">
          <div className="flex items-center gap-4">
            <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-[#ffc933]/40 bg-[#ffc933]/16 font-[family-name:var(--font-display)] text-2xl font-bold text-[#ffe08a]">
              {user.name.slice(0, 1).toUpperCase()}
            </span>
            <div className="min-w-0 space-y-1">
              <h2 className="truncate text-lg font-bold text-[#f6f1e1]">{user.name}</h2>
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge variant={user.role === 'admin' ? 'gold' : 'electric'}>{user.role}</Badge>
                <Badge variant="success" pulse>Active</Badge>
              </div>
            </div>
          </div>

          <div className="space-y-3 border-t border-slate-400/14 pt-4 text-sm">
            <div className="flex items-center gap-2.5 text-[#cbd5e1]">
              <Mail className="h-4 w-4 shrink-0 text-[#e9dfc7]" />
              <span className="truncate">{user.email}</span>
            </div>
            <div className="flex items-center justify-between text-xs text-[#c2c6b4]">
              <span>Member Since</span>
              <span className="font-semibold text-[#f6f1e1]">{joinedLabel}</span>
            </div>
            <div className="flex items-center justify-between text-xs text-[#c2c6b4]">
              <span>Account ID</span>
              <span className="kb-tabular font-mono text-[11px] text-[#e9dfc7]">
                {user.id.slice(0, 8)}...
              </span>
            </div>
          </div>

          <div className="rounded-xl border border-[#ffc933]/25 bg-[#1c1503]/35 p-3 text-xs text-[#ffe08a]">
            <span className="inline-flex items-center gap-1.5 font-semibold">
              <ShieldCheck className="h-4 w-4" />
              JWT Session Protected
            </span>
          </div>
        </Card>

        {/* Recent Prediction Activity & Quick Actions */}
        <div className="space-y-5 lg:col-span-8">
          <Card className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-[#f6f1e1]">Recent Prediction Activity</h2>
              <Link
                to="/predictions"
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#e9dfc7] hover:text-white"
              >
                Make a pick <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            {myPredsQuery.isLoading ? (
              <div className="space-y-2">
                <Skeleton className="h-12 w-full" rounded="md" />
                <Skeleton className="h-12 w-full" rounded="md" />
              </div>
            ) : predictions.length === 0 ? (
              <p className="rounded-xl border border-slate-400/12 bg-[#10241b]/75 p-4 text-sm text-[#c2c6b4]">
                You haven&apos;t submitted any predictions yet. Jump into the Predictions arena to
                climb the leaderboard.
              </p>
            ) : (
              <div className="space-y-2">
                {predictions.slice(0, 5).map((pred) => (
                  <div
                    key={pred.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-400/12 bg-[#10241b]/80 px-4 py-2.5 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-[#f6f1e1]">
                        Inn {pred.innings_number} • Over {pred.over_number + 1}
                      </p>
                      <p className="text-[#c2c6b4]">
                        Pick: <strong className="text-[#e9dfc7]">{pred.predicted_bucket}</strong>
                        {pred.actual_runs !== null ? ` • Actual: ${pred.actual_runs}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <Badge
                        variant={
                          pred.status === 'scored'
                            ? 'success'
                            : pred.status === 'locked'
                              ? 'gold'
                              : 'electric'
                        }
                      >
                        {pred.status}
                      </Badge>
                      <span className="kb-tabular font-bold text-[#fde68a]">+{pred.points}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <div className="grid gap-3 sm:grid-cols-3">
            {[
              { to: '/live', label: 'Live Centre', icon: Radio, tone: 'text-[#f47d80]' },
              { to: '/chat', label: 'Fan Chat', icon: MessageSquare, tone: 'text-[#ffc933]' },
              { to: '/ask-match', label: 'Ask the Match', icon: Sparkles, tone: 'text-[#e9dfc7]' },
            ].map(({ to, label, icon: Icon, tone }) => (
              <Link key={to} to={to} className="group block">
                <Card interactive padding="sm" className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 text-sm font-semibold text-[#f6f1e1]">
                    <Icon className={`h-4 w-4 ${tone}`} />
                    {label}
                  </span>
                  <ArrowRight className="h-4 w-4 text-[#849687] transition group-hover:translate-x-0.5 group-hover:text-[#ffc933]" />
                </Card>
              </Link>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
