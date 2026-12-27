import { NavLink } from 'react-router-dom';
import { CalendarDays, Home, MessageSquare, Radio, Sparkles, Trophy } from 'lucide-react';
import { cn } from '@/utils/cn';

const mobileTabs = [
  { to: '/', label: 'Home', icon: Home, end: true },
  { to: '/live', label: 'Live', icon: Radio },
  { to: '/matches', label: 'Matches', icon: CalendarDays },
  { to: '/predictions', label: 'Predict', icon: Trophy },
  { to: '/chat', label: 'Chat', icon: MessageSquare },
  { to: '/ask-match', label: 'Ask AI', icon: Sparkles },
];

export function MobileNav() {
  return (
    <nav
      aria-label="Bottom navigation"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-400/16 bg-[#10241b]/95 px-1 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl lg:hidden"
    >
      <div className="mx-auto grid max-w-lg grid-cols-6">
        {mobileTabs.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) =>
              cn(
                'flex min-h-[54px] flex-col items-center justify-center gap-1 py-2 text-[10px] font-semibold tracking-wide transition',
                isActive ? 'text-[#ffc933]' : 'text-[#c2c6b4] hover:text-[#f6f1e1]',
              )
            }
          >
            {({ isActive }) => (
              <>
                <span
                  className={cn(
                    'flex h-7 w-10 items-center justify-center rounded-full transition-colors',
                    isActive && 'bg-[#ffc933]/16',
                  )}
                >
                  <Icon className="h-4.5 w-4.5" />
                </span>
                <span>{label}</span>
              </>
            )}
          </NavLink>
        ))}
      </div>
    </nav>
  );
}
