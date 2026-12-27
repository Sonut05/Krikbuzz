import { Link } from 'react-router-dom';
import { BrandLogo } from '@/components/common/BrandLogo';

export function Footer() {
  return (
    <footer className="mt-14 border-t border-slate-400/15 bg-[#10241b]/90 pb-24 pt-9 lg:pb-10">
      <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
        <div className="space-y-2">
          <BrandLogo />
          <p className="text-xs text-[#c2c6b4]">
            Real-time cricket scores, AI commentary, fan lounges, and match predictions.
          </p>
        </div>

        <nav aria-label="Footer navigation" className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs font-medium text-[#c2c6b4]">
          <Link to="/live" className="transition hover:text-[#f6f1e1]">
            Live Match Centre
          </Link>
          <Link to="/matches" className="transition hover:text-[#f6f1e1]">
            Matches
          </Link>
          <Link to="/predictions" className="transition hover:text-[#f6f1e1]">
            Predictions
          </Link>
          <Link to="/leaderboard" className="transition hover:text-[#f6f1e1]">
            Leaderboard
          </Link>
          <Link to="/chat" className="transition hover:text-[#f6f1e1]">
            Fan Chat
          </Link>
          <Link to="/ask-match" className="transition hover:text-[#f6f1e1]">
            Ask the Match
          </Link>
        </nav>
      </div>
    </footer>
  );
}
