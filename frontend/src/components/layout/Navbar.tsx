import { useState, type FormEvent } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  Bell,
  ChevronDown,
  LogOut,
  Menu,
  Radio,
  Search,
  Shield,
  User,
  X,
} from 'lucide-react';
import { ApiStatusBadge } from '@/components/common/ApiStatusBadge';
import { BrandLogo } from '@/components/common/BrandLogo';
import { Badge, Button, Dropdown } from '@/components/ui';
import { useAuth } from '@/hooks/useAuth';
import { useMatches } from '@/hooks/useMatches';
import { cn } from '@/utils/cn';

const primaryLinks = [
  { to: '/', label: 'Home', end: true },
  { to: '/live', label: 'Live' },
  { to: '/matches', label: 'Matches' },
  { to: '/predictions', label: 'Predictions' },
  { to: '/leaderboard', label: 'Leaderboard' },
  { to: '/chat', label: 'Fan Chat' },
  { to: '/ask-match', label: 'Ask AI' },
];

export function Navbar() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchText, setSearchText] = useState('');
  const { user, isAuthenticated, logout, hasRole } = useAuth();
  const { data: matches } = useMatches();
  const navigate = useNavigate();

  const liveMatches = (matches ?? []).filter((m) => m.status === 'live');

  const handleLogout = async () => {
    setMenuOpen(false);
    await logout();
    navigate('/login', { replace: true });
  };

  const handleSearchSubmit = (event: FormEvent) => {
    event.preventDefault();
    const q = searchText.trim();
    setSearchOpen(false);
    setMenuOpen(false);
    navigate(q ? `/matches?q=${encodeURIComponent(q)}` : '/matches');
  };

  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-[#132a1f]/70 backdrop-blur-xl">
      <div className="mx-auto flex h-[72px] max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        <Link
          to="/"
          className="shrink-0 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e9dfc7]"
        >
          <BrandLogo />
        </Link>

        {/* Desktop Primary Nav */}
        <nav
          aria-label="Primary"
          className="hidden items-center gap-1 lg:flex"
        >
          {primaryLinks.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                cn(
                  'whitespace-nowrap border-b-2 px-2 py-1.5 text-sm font-medium transition-colors xl:px-3.5',
                  isActive
                    ? 'border-[#ffc933] font-semibold text-white'
                    : 'border-transparent text-[#e2decd] hover:text-white',
                )
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>

        {/* Desktop Right Controls */}
        <div className="hidden items-center gap-2 lg:flex">
          {/* Expandable Search */}
          {searchOpen ? (
            <form onSubmit={handleSearchSubmit} className="flex items-center gap-1.5">
              <input
                type="search"
                autoFocus
                aria-label="Search matches"
                placeholder="Search team or venue..."
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                className="h-9 w-44 rounded-full border border-[#e9dfc7]/40 bg-[#173125] px-3.5 text-xs text-[#f6f1e1] placeholder:text-[#849687] focus:outline-none"
              />
              <button
                type="button"
                aria-label="Close search"
                onClick={() => setSearchOpen(false)}
                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-[#c2c6b4] hover:bg-white/8 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </form>
          ) : (
            <button
              type="button"
              aria-label="Open match search"
              onClick={() => setSearchOpen(true)}
              className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-slate-400/18 bg-[#173125] text-[#c2c6b4] transition hover:border-[#e9dfc7]/45 hover:text-[#f6f1e1]"
            >
              <Search className="h-4 w-4" />
            </button>
          )}

          {/* Notifications Dropdown (live matches only, zero fabricated alerts) */}
          <Dropdown
            trigger={({ toggle }) => (
              <button
                type="button"
                aria-label="Live notifications"
                onClick={toggle}
                className="relative inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-slate-400/18 bg-[#173125] text-[#c2c6b4] transition hover:border-[#e9dfc7]/45 hover:text-[#f6f1e1]"
              >
                <Bell className="h-4 w-4" />
                {liveMatches.length > 0 && (
                  <span className="kb-live-dot absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-[#ffc933]" />
                )}
              </button>
            )}
          >
            {({ close }) => (
              <div className="w-64 space-y-1 p-1">
                <div className="flex items-center justify-between px-2.5 py-1.5">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#c2c6b4]">
                    Live Activity
                  </span>
                  <ApiStatusBadge />
                </div>
                {liveMatches.length === 0 ? (
                  <p className="px-2.5 py-3 text-xs text-[#c2c6b4]">
                    No live matches broadcasting right now.
                  </p>
                ) : (
                  liveMatches.slice(0, 4).map((m) => (
                    <Link
                      key={m.id}
                      to={`/live?matchId=${encodeURIComponent(m.id)}`}
                      onClick={close}
                      className="flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-xs transition hover:bg-white/6"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <Radio className="h-3.5 w-3.5 shrink-0 text-[#ffc933]" />
                        <span className="truncate font-semibold text-[#f6f1e1]">
                          {m.team_a.short_name} vs {m.team_b.short_name}
                        </span>
                      </span>
                      <span className="kb-tabular shrink-0 font-bold text-[#e9dfc7]">
                        {m.score}/{m.wickets}
                      </span>
                    </Link>
                  ))
                )}
              </div>
            )}
          </Dropdown>

          {isAuthenticated && user ? (
            <Dropdown
              trigger={({ toggle }) => (
                <button
                  type="button"
                  onClick={toggle}
                  className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-slate-400/20 bg-[#1d3a2c] py-1 pl-2 pr-2.5 text-xs font-semibold text-[#f6f1e1] transition hover:border-[#e9dfc7]/50"
                >
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#ffc933]/20 text-[11px] font-bold text-[#ffe08a]">
                    {user.name.slice(0, 1).toUpperCase()}
                  </span>
                  <span className="max-w-[96px] truncate">{user.name}</span>
                  <ChevronDown className="h-3.5 w-3.5 text-[#c2c6b4]" />
                </button>
              )}
            >
              {({ close }) => (
                <div className="space-y-1 p-1">
                  <div className="border-b border-slate-400/15 px-3 py-2">
                    <p className="truncate text-xs font-bold text-[#f6f1e1]">{user.name}</p>
                    <p className="truncate text-[11px] text-[#c2c6b4]">{user.email}</p>
                    <Badge
                      variant={user.role === 'admin' ? 'gold' : 'success'}
                      className="mt-1.5 px-2 py-0.5 text-[10px]"
                    >
                      {user.role}
                    </Badge>
                  </div>
                  <Link
                    to="/profile"
                    onClick={close}
                    className="flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-[#f6f1e1] transition hover:bg-white/6"
                  >
                    <User className="h-3.5 w-3.5 text-[#e9dfc7]" />
                    Dashboard & Profile
                  </Link>
                  {hasRole('admin') && (
                    <Link
                      to="/admin"
                      onClick={close}
                      className="flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-[#fde68a] transition hover:bg-white/6"
                    >
                      <Shield className="h-3.5 w-3.5 text-[#e8bd7a]" />
                      Admin Console
                    </Link>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      close();
                      void handleLogout();
                    }}
                    className="flex w-full cursor-pointer items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-semibold text-[#fda4af] transition hover:bg-[#d7372f]/15"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Logout
                  </button>
                </div>
              )}
            </Dropdown>
          ) : (
            <div className="flex items-center gap-2">
              <Link to="/login">
                <Button variant="secondary" size="sm">
                  Login
                </Button>
              </Link>
              <Link to="/signup">
                <Button variant="gold" size="sm">
                  Sign Up
                </Button>
              </Link>
            </div>
          )}
        </div>

        {/* Mobile Compact Right Controls */}
        <div className="flex items-center gap-2 lg:hidden">
          <ApiStatusBadge />
          <button
            type="button"
            aria-label="Toggle navigation menu"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((prev) => !prev)}
            className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl border border-slate-400/20 bg-[#1d3a2c] text-[#f6f1e1] transition hover:border-[#e9dfc7]/50"
          >
            {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      {menuOpen && (
        <div className="kb-fade-in border-t border-slate-400/15 bg-[#173125]/98 px-4 pb-5 pt-3 backdrop-blur-xl lg:hidden">
          <form onSubmit={handleSearchSubmit} className="mb-3 flex gap-2">
            <input
              type="search"
              aria-label="Search matches"
              placeholder="Search team or venue..."
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              className="h-10 flex-1 rounded-xl border border-slate-400/20 bg-[#10241b] px-3.5 text-sm text-[#f6f1e1] placeholder:text-[#849687] focus:border-[#e9dfc7] focus:outline-none"
            />
            <Button type="submit" size="sm" variant="secondary">
              Go
            </Button>
          </form>

          <nav aria-label="Mobile drawer" className="grid grid-cols-2 gap-2">
            {primaryLinks.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={() => setMenuOpen(false)}
                className={({ isActive }) =>
                  cn(
                    'flex min-h-[42px] items-center rounded-xl border px-3.5 py-2 text-sm font-semibold transition',
                    isActive
                      ? 'border-[#ffc933]/50 bg-[#ffc933]/18 text-[#ffe08a]'
                      : 'border-slate-400/12 bg-[#1d3a2c]/80 text-[#c2c6b4] hover:text-[#f6f1e1]',
                  )
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>

          <div className="mt-4 flex flex-wrap gap-2">
            {isAuthenticated && user ? (
              <>
                <Link to="/profile" className="flex-1" onClick={() => setMenuOpen(false)}>
                  <Button variant="secondary" size="sm" fullWidth leftIcon={<User className="h-3.5 w-3.5" />}>
                    {user.name}
                  </Button>
                </Link>
                {hasRole('admin') && (
                  <Link to="/admin" className="flex-1" onClick={() => setMenuOpen(false)}>
                    <Button variant="gold" size="sm" fullWidth leftIcon={<Shield className="h-3.5 w-3.5" />}>
                      Admin
                    </Button>
                  </Link>
                )}
                <Button
                  variant="danger"
                  size="sm"
                  fullWidth
                  onClick={handleLogout}
                  leftIcon={<LogOut className="h-3.5 w-3.5" />}
                >
                  Logout
                </Button>
              </>
            ) : (
              <>
                <Link to="/login" className="flex-1" onClick={() => setMenuOpen(false)}>
                  <Button variant="secondary" size="sm" fullWidth>
                    Login
                  </Button>
                </Link>
                <Link to="/signup" className="flex-1" onClick={() => setMenuOpen(false)}>
                  <Button variant="gold" size="sm" fullWidth>
                    Create Account
                  </Button>
                </Link>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
