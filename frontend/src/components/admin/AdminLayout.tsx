import { useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import {
  Activity,
  BarChart3,
  CalendarDays,
  LayoutDashboard,
  Menu,
  MessageSquareWarning,
  Radio,
  Settings,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { Badge } from '@/components/ui';
import { useAuth } from '@/hooks/useAuth';
import { cn } from '@/utils/cn';

const adminNav = [
  { to: '/admin', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/admin/matches', label: 'Match Management', icon: CalendarDays },
  { to: '/admin/live', label: 'Live Match Control', icon: Radio },
  { to: '/admin/users', label: 'User Management', icon: Users },
  { to: '/admin/predictions', label: 'Prediction Monitoring', icon: Activity },
  { to: '/admin/moderation', label: 'Chat Moderation', icon: MessageSquareWarning },
  { to: '/admin/analytics', label: 'Analytics', icon: BarChart3 },
  { to: '/admin/settings', label: 'Settings', icon: Settings },
];

export function AdminLayout() {
  const { user } = useAuth();
  const [drawerOpen, setDrawerOpen] = useState(false);

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {/* Desktop Sidebar */}
      <aside
        aria-label="Admin navigation"
        className="hidden lg:col-span-3 lg:block"
      >
        <div className="kb-card-surface sticky top-24 space-y-5 rounded-[20px] p-4">
          <div className="flex items-center justify-between border-b border-[#e9dfc7]/12 pb-4">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#e8bd7a]/40 bg-[#e8bd7a]/14 text-[#e2b779]">
                <ShieldCheck className="h-4.5 w-4.5" />
              </span>
              <div>
                <p className="font-[family-name:var(--font-display)] text-sm font-bold text-white">
                  Admin Console
                </p>
                <p className="text-[11px] text-[#93a596]">{user?.name ?? 'Administrator'}</p>
              </div>
            </div>
            <Badge variant="gold">Admin</Badge>
          </div>

          <nav className="space-y-1.5">
            {adminNav.map(({ to, label, icon: Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) =>
                  cn(
                    'flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition-all',
                    isActive
                      ? 'bg-gradient-to-r from-[#ffc933] to-[#e0ac12] text-white shadow-[0_0_20px_rgba(255,201,51,0.35)]'
                      : 'text-[#d9d5c3] hover:bg-white/6 hover:text-white',
                  )
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{label}</span>
              </NavLink>
            ))}
          </nav>
        </div>
      </aside>

      {/* Main Content */}
      <div className="min-w-0 space-y-5 lg:col-span-9">
        {/* Mobile Admin Topbar */}
        <div className="kb-card-surface flex items-center justify-between rounded-2xl px-4 py-3 lg:hidden">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4.5 w-4.5 text-[#e2b779]" />
            <span className="text-sm font-bold text-white">Admin Console</span>
          </div>
          <button
            type="button"
            aria-label="Toggle admin menu"
            onClick={() => setDrawerOpen((prev) => !prev)}
            className="rounded-lg border border-[#e9dfc7]/20 bg-[#10241b] p-2 text-white"
          >
            {drawerOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>

        {drawerOpen && (
          <nav
            aria-label="Mobile admin navigation"
            className="kb-card-surface grid gap-1.5 rounded-2xl p-3 sm:grid-cols-2 lg:hidden"
          >
            {adminNav.map(({ to, label, icon: Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                onClick={() => setDrawerOpen(false)}
                className={({ isActive }) =>
                  cn(
                    'flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold',
                    isActive
                      ? 'bg-[#ffc933] text-white'
                      : 'text-[#d9d5c3] hover:bg-white/6 hover:text-white',
                  )
                }
              >
                <Icon className="h-4 w-4" />
                {label}
              </NavLink>
            ))}
          </nav>
        )}

        <Outlet />
      </div>
    </div>
  );
}
