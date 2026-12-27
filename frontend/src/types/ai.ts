export type CommentaryFilter = 'all' | 'ai' | 'important';

export interface AICommentaryItem {
  id: string;
  match_id: string;
  innings_id: number | null;
  ball_sequence: number;
  commentary_text: string;
  commentary_type: 'ai' | 'fallback' | string;
  event_type: string;
  source: 'GEMINI' | 'FALLBACK' | string;
  over_number: number;
  ball_number: number;
  batter: string | null;
  bowler: string | null;
  score_snapshot: string | null;
  is_important: boolean;
  created_at: string;
}

export interface AICommentaryListResponse {
  match_id: string;
  items: AICommentaryItem[];
  has_more: boolean;
}

export interface AIMessageItem {
  id: string;
  role: 'user' | 'assistant';
  message: string;
  created_at: string;
}

export interface AIConversationSummary {
  id: string;
  match_id: string;
  created_at: string;
  updated_at: string;
  message_count: number;
  preview: string | null;
}

export interface AIConversationDetailResponse {
  id: string;
  match_id: string;
  created_at: string;
  updated_at: string;
  messages: AIMessageItem[];
}

export interface AskMatchRequest {
  question: string;
  conversation_id?: string | null;
}

export interface AskMatchResponse {
  conversation_id: string;
  match_id: string;
  answer: string;
  source: 'GEMINI' | 'FALLBACK';
  is_estimate: boolean;
  messages: AIMessageItem[];
}

export interface WinProbabilityEstimate {
  batting_team: string;
  batting_pct: number;
  bowling_team: string;
  bowling_pct: number;
  label: string;
}

export interface MatchInsightsResponse {
  match_id: string;
  score_line: string;
  batting_momentum: string;
  bowling_pressure: string;
  required_rate_analysis: string;
  partnership_impact: string;
  recent_trend: string;
  estimated_win_probability: WinProbabilityEstimate;
  factors: string[];
  disclaimer: string;
  source: 'GEMINI' | 'FALLBACK';
  updated_at: string;
}

export interface BatterStat {
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strike_rate: number;
}

export interface BowlerStat {
  name: string;
  wickets: number;
  runs_conceded: number;
  overs: string;
  economy: number;
}

export interface MatchSummaryResponse {
  match_id: string;
  mode: 'short' | 'detailed';
  title: string;
  summary: string;
  score_line: string;
  top_batters: BatterStat[];
  best_bowlers: BowlerStat[];
  turning_points: string[];
  source: 'GEMINI' | 'FALLBACK';
  updated_at: string;
}
