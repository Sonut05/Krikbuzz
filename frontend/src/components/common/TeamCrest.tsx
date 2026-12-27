import { cn } from '@/utils/cn';

interface TeamCrestProps {
  name: string;
  shortName: string;
  logoUrl?: string | null;
  size?: 'sm' | 'md' | 'lg';
  tone?: 'sky' | 'pitch' | 'gold';
  className?: string;
}

const sizeMap = {
  sm: 'h-8 w-8 text-[11px] rounded-lg',
  md: 'h-10 w-10 text-xs rounded-xl',
  lg: 'h-12 w-12 text-sm rounded-2xl',
};

const toneMap = {
  sky: 'border-[#e9dfc7]/40 bg-gradient-to-br from-[#c9bd9d]/25 to-[#1d3a2c] text-[#f1ead6]',
  pitch: 'border-[#ffc933]/40 bg-gradient-to-br from-[#ffc933]/25 to-[#1d3a2c] text-[#ffe08a]',
  gold: 'border-[#e8bd7a]/40 bg-gradient-to-br from-[#e8bd7a]/25 to-[#1d3a2c] text-[#fde68a]',
};

export function TeamCrest({
  name,
  shortName,
  logoUrl,
  size = 'md',
  tone = 'sky',
  className,
}: TeamCrestProps) {
  if (logoUrl) {
    return (
      <img
        src={logoUrl}
        alt={`${name} crest`}
        loading="lazy"
        className={cn(
          'shrink-0 border border-slate-400/20 bg-[#10241b] object-cover',
          sizeMap[size],
          className,
        )}
      />
    );
  }

  return (
    <span
      aria-label={name}
      className={cn(
        'inline-flex shrink-0 items-center justify-center border font-[family-name:var(--font-display)] font-bold uppercase tracking-wider',
        sizeMap[size],
        toneMap[tone],
        className,
      )}
    >
      {shortName.slice(0, 3)}
    </span>
  );
}
