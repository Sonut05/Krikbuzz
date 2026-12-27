import type { ReactNode } from 'react';
import { ShieldCheck, Sparkles, Zap } from 'lucide-react';
import { BrandLogo } from '@/components/common/BrandLogo';
import { Badge, Card } from '@/components/ui';

interface AuthLayoutProps {
  badge: string;
  badgeVariant?: 'electric' | 'gold';
  title: string;
  subtitle: string;
  children: ReactNode;
  footer: ReactNode;
}

export function AuthLayout({
  badge,
  badgeVariant = 'electric',
  title,
  subtitle,
  children,
  footer,
}: AuthLayoutProps) {
  return (
    <div className="mx-auto grid min-h-[76vh] max-w-5xl items-center gap-8 py-6 lg:grid-cols-12 lg:gap-10 lg:py-10">
      {/* Stadium Visual Side Panel */}
      <div className="relative hidden overflow-hidden rounded-[26px] border border-[#ffd75e]/25 bg-gradient-to-br from-[#1c392b] via-[#122a1f] to-[#0b1a13] p-8 shadow-[0_24px_60px_-28px_rgba(255,201,51,0.45)] lg:col-span-6 lg:flex lg:min-h-[540px] lg:flex-col lg:justify-between">
        {/* Subtle inline SVG stadium lights & cricket pitch lines */}
        <svg
          aria-hidden="true"
          viewBox="0 0 600 600"
          className="pointer-events-none absolute inset-0 h-full w-full opacity-40"
          fill="none"
        >
          <defs>
            <radialGradient id="kb-floodlight-l" cx="15%" cy="8%" r="45%">
              <stop offset="0%" stopColor="#ffd75e" stopOpacity="0.6" />
              <stop offset="100%" stopColor="#122a1f" stopOpacity="0" />
            </radialGradient>
            <radialGradient id="kb-floodlight-r" cx="85%" cy="12%" r="42%">
              <stop offset="0%" stopColor="#e8bd7a" stopOpacity="0.38" />
              <stop offset="100%" stopColor="#122a1f" stopOpacity="0" />
            </radialGradient>
          </defs>
          <rect width="600" height="600" fill="url(#kb-floodlight-l)" />
          <rect width="600" height="600" fill="url(#kb-floodlight-r)" />
          {/* Stadium boundary oval */}
          <ellipse
            cx="300"
            cy="430"
            rx="270"
            ry="135"
            stroke="#ffd75e"
            strokeOpacity="0.28"
            strokeWidth="1.5"
          />
          <ellipse
            cx="300"
            cy="430"
            rx="165"
            ry="78"
            stroke="#e8bd7a"
            strokeOpacity="0.25"
            strokeWidth="1.5"
            strokeDasharray="6 6"
          />
          {/* Cricket pitch strip */}
          <path
            d="M276 380H324L336 480H264L276 380Z"
            fill="#274a37"
            fillOpacity="0.55"
            stroke="#e9dfc7"
            strokeOpacity="0.3"
          />
          {/* Stumps */}
          <line x1="292" y1="364" x2="292" y2="384" stroke="#e2b779" strokeWidth="2" strokeOpacity="0.7" />
          <line x1="300" y1="363" x2="300" y2="384" stroke="#e2b779" strokeWidth="2" strokeOpacity="0.7" />
          <line x1="308" y1="364" x2="308" y2="384" stroke="#e2b779" strokeWidth="2" strokeOpacity="0.7" />
          {/* Light towers */}
          <circle cx="92" cy="70" r="14" stroke="#e9dfc7" strokeOpacity="0.4" strokeWidth="1.5" />
          <circle cx="92" cy="70" r="4" fill="#f1ead6" fillOpacity="0.9" />
          <circle cx="508" cy="84" r="14" stroke="#e2b779" strokeOpacity="0.4" strokeWidth="1.5" />
          <circle cx="508" cy="84" r="4" fill="#e2b779" fillOpacity="0.9" />
        </svg>

        <div className="relative z-10 space-y-6">
          <BrandLogo />
          <div className="space-y-3 pt-4">
            <Badge variant="gold" pulse>
              Matchday Access
            </Badge>
            <h2 className="text-3xl font-bold leading-tight text-white">
              Step Inside the <span className="kb-text-gradient-electric">Electric</span>{' '}
              <span className="kb-text-gradient-gold">Stadium</span>
            </h2>
            <p className="max-w-sm text-sm leading-relaxed text-[#e2decd]">
              Track every delivery live, lock in smart predictions, climb the global leaderboard,
              and debate tactics inside Krikbuzz Live.
            </p>
          </div>
        </div>

        <div className="relative z-10 grid gap-3 pt-8">
          {[
            {
              icon: Zap,
              title: 'Real-Time Score Sync',
              text: 'Prepared for instant WebSocket ball-by-ball updates.',
            },
            {
              icon: Sparkles,
              title: 'Predictions & Ask the Match',
              text: 'Your personal fan identity powers streaks and rankings.',
            },
            {
              icon: ShieldCheck,
              title: 'Argon2 & JWT Security',
              text: 'Server-side token revocation and backend-enforced roles.',
            },
          ].map(({ icon: Icon, title: itemTitle, text }) => (
            <div
              key={itemTitle}
              className="flex items-start gap-3 rounded-2xl border border-[#e9dfc7]/16 bg-[#122a1f]/75 p-3.5 backdrop-blur-sm"
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#ffd75e]/30 bg-[#ffc933]/16 text-[#e2b779]">
                <Icon className="h-4.5 w-4.5" />
              </span>
              <div>
                <p className="text-sm font-semibold text-white">{itemTitle}</p>
                <p className="text-xs text-[#d9d5c3]">{text}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Form Card */}
      <div className="mx-auto w-full max-w-md lg:col-span-6">
        <Card variant="accent" className="w-full space-y-6 p-6 sm:p-8">
          <div className="space-y-3 text-center">
            <div className="flex justify-center lg:hidden">
              <BrandLogo />
            </div>
            <div>
              <Badge variant={badgeVariant}>{badge}</Badge>
            </div>
            <h1 className="text-2xl font-bold text-white sm:text-3xl">{title}</h1>
            <p className="text-sm text-[#d9d5c3]">{subtitle}</p>
          </div>

          {children}

          <div className="border-t border-[#e9dfc7]/12 pt-4 text-center text-xs text-[#d9d5c3]">
            {footer}
          </div>
        </Card>
      </div>
    </div>
  );
}
