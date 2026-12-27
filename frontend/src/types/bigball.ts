import type { MatchStatus, TeamSummary } from '@/types/match';

export interface BigBallStatus {
  enabled: boolean;
  configured: boolean;
  active: boolean;
  base_url: string;
  cache_ttl_seconds: number;
}

export type MatchCategory = 'international' | 'women' | 'leagues' | 'domestic' | 'other';

export interface BigBallMatchItem {
  id: string;
  name: string;
  venue: string;
  status: MatchStatus;
  format: string;
  category?: MatchCategory;
  date?: string | null;
  team_a: TeamSummary;
  team_b: TeamSummary;
  home_score: number | null;
  away_score: number | null;
  home_linescore: number[];
  away_linescore: number[];
  has_score: boolean;
  score: number;
  wickets: number;
  overs: string;
  run_rate: number;
  overs_limit: number;
  current_innings: number;
  series?: string | null;
  result?: string | null;
  has_odds?: boolean;
  featured_rank?: number;
  source: 'bigball';
}

export interface BigBallMatchesResponse {
  matches: BigBallMatchItem[];
  date?: string | null;
  source: 'bigball';
}
