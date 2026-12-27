import { useId } from 'react';
import { cn } from '@/utils/cn';

interface BrandLogoProps {
  compact?: boolean;
  className?: string;
}

export function BrandLogo({ compact = false, className }: BrandLogoProps) {
  const uid = useId().replace(/:/g, '');
  const bgId = `kb-logo-bg-${uid}`;
  const ballId = `kb-logo-ball-${uid}`;
  const ringId = `kb-logo-ring-${uid}`;

  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <span className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl shadow-[0_0_20px_rgba(255,201,51,0.22)]">
        <svg
          viewBox="0 0 64 64"
          fill="none"
          aria-hidden="true"
          className="h-9 w-9"
        >
          <defs>
            <linearGradient id={bgId} x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#1d3a2c" />
              <stop offset="100%" stopColor="#10241b" />
            </linearGradient>
            <radialGradient id={ballId} cx="38%" cy="32%" r="65%">
              <stop offset="0%" stopColor="#FF5C6C" />
              <stop offset="52%" stopColor="#DC2626" />
              <stop offset="100%" stopColor="#7F1D1D" />
            </radialGradient>
            <linearGradient id={ringId} x1="6" y1="6" x2="58" y2="58" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#ffc933" />
              <stop offset="100%" stopColor="#e9dfc7" />
            </linearGradient>
          </defs>
          <rect
            x="2"
            y="2"
            width="60"
            height="60"
            rx="16"
            fill={`url(#${bgId})`}
            stroke={`url(#${ringId})`}
            strokeWidth="2.5"
            strokeOpacity="0.7"
          />
          <path d="M10 49L20 42" stroke="#ffc933" strokeWidth="2.6" strokeLinecap="round" strokeOpacity="0.85" />
          <path d="M14 55L25 47" stroke="#e9dfc7" strokeWidth="2.2" strokeLinecap="round" strokeOpacity="0.75" />
          <circle cx="34" cy="31" r="19" fill={`url(#${ballId})`} />
          <circle cx="34" cy="31" r="19" stroke="#FCA5A5" strokeOpacity="0.35" strokeWidth="1" />
          <ellipse cx="27" cy="22" rx="6" ry="3.2" transform="rotate(-32 27 22)" fill="#FFFFFF" fillOpacity="0.28" />
          <path d="M19 43C25 32 34 23 48 18" stroke="#f6f1e1" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M17.5 38.5C23.5 28.5 31.5 20.5 44 15.5" stroke="#FDE68A" strokeWidth="1.5" strokeLinecap="round" strokeDasharray="2.4 3.2" />
          <path d="M22.5 46C28.5 35.5 37 26.5 50 22" stroke="#FDE68A" strokeWidth="1.5" strokeLinecap="round" strokeDasharray="2.4 3.2" />
          <circle cx="51" cy="13" r="4.5" fill="#ffc933" stroke="#10241b" strokeWidth="2" />
        </svg>
      </span>
      {!compact && (
        <span className="flex flex-col leading-none">
          <span className="font-[family-name:var(--font-display)] text-lg font-bold tracking-tight text-[#f6f1e1]">
            Krikbuzz <span className="kb-text-gradient-pitch">Live</span>
          </span>
          <span className="mt-0.5 text-[10px] font-semibold text-[#d9d5c3]">
            Match Centre
          </span>
        </span>
      )}
    </span>
  );
}
