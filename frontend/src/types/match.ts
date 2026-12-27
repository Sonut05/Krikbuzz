import type {
  AICommentaryItem,
  MatchInsightsResponse,
  MatchSummaryResponse,
} from '@/types/ai';

export type MatchStatus = 'live' | 'upcoming' | 'completed' | 'cancelled';

export interface TeamSummary {
  id: string;
  name: string;
  short_name: string;
  logo_url?: string | null;
}

export interface InningsSummary {
  innings_number: number;
  batting_team: string;
  bowling_team: string;
  runs: number;
  wickets: number;
  legal_balls: number;
  overs: string;
  extras: number;
  run_rate: number;
  status: MatchStatus;
}

export interface MatchSummary {
  id: string;
  name: string;
  venue: string;
  status: MatchStatus;
  team_a: TeamSummary;
  team_b: TeamSummary;
  current_innings: number;
  score: number;
  wickets: number;
  legal_balls: number;
  overs: string;
  extras: number;
  run_rate: number;
  overs_limit: number;
  last_seq: number;
  updated_at: string;
}

export interface MatchDetail extends MatchSummary {
  target: number | null;
  innings: InningsSummary[];
  current_innings_summary: InningsSummary | null;
}

export interface BallEvent {
  seq: number;
  innings: number;
  over: number;
  ball: number;
  runs: number;
  totalRuns: number;
  extras: number;
  extraType: string | null;
  wicket: boolean;
  dismissalType: string | null;
  isLegal: boolean;
  batter: string;
  bowler: string;
  createdAt: string;
}

export interface BallsResponse {
  balls: BallEvent[];
}

export interface SimulateBallResponse {
  matchId: string;
  ball: BallEvent;
  score: number;
  wickets: number;
  overs: string;
  runRate: number;
}

export type WsConnectionStatus = 'connecting' | 'live' | 'reconnecting' | 'disconnected';

export interface WsBallEvent {
  type: 'ball';
  seq: number;
  match_id: string;
  innings_id: number;
  over_number: number;
  ball_number: number;
  batter: string;
  bowler: string;
  runs_batter: number;
  extras: number;
  total_runs: number;
  extra_type: string | null;
  is_legal: boolean;
  wicket: boolean;
  dismissal_type: string | null;
  created_at: string;
  innings_number?: number;
  score?: number;
  wickets?: number;
  legal_balls?: number;
  innings_extras?: number;
  overs?: string;
  run_rate?: number;
  batting_team?: string;
  bowling_team?: string;
}

export interface WsControlEvent {
  type: 'ping' | 'pong' | 'error';
  ts?: string;
  code?: string;
  message?: string;
}

export interface WsPredictionScoredEvent {
  type: 'prediction_scored';
  match_id: string;
  innings_number: number;
  over_number: number;
}

export interface WsAICommentaryUpdateEvent {
  type: 'AI_COMMENTARY_UPDATE';
  match_id: string;
  commentary: AICommentaryItem;
}

export interface WsAICommentaryReadyEvent {
  type: 'AI_COMMENTARY_READY';
  match_id: string;
  commentary?: AICommentaryItem;
}

export interface WsMatchInsightUpdateEvent {
  type: 'MATCH_INSIGHT_UPDATE';
  match_id: string;
  insights: MatchInsightsResponse;
}

export interface WsMatchSummaryReadyEvent {
  type: 'MATCH_SUMMARY_READY';
  match_id: string;
  summary: MatchSummaryResponse;
}

export type WsIncomingEvent =
  | WsBallEvent
  | WsControlEvent
  | WsPredictionScoredEvent
  | WsAICommentaryUpdateEvent
  | WsAICommentaryReadyEvent
  | WsMatchInsightUpdateEvent
  | WsMatchSummaryReadyEvent;

export interface LiveScoreSnapshot {
  score: number;
  wickets: number;
  legal_balls: number;
  extras: number;
  overs: string;
  run_rate: number;
  current_innings: number;
  last_seq: number;
  batting_team?: string;
  bowling_team?: string;
}

export interface ScorecardBatterRow {
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strike_rate: number;
  is_out: boolean;
  dismissal: string | null;
}

export interface ScorecardBowlerRow {
  name: string;
  overs: string;
  legal_balls: number;
  maidens: number;
  runs: number;
  wickets: number;
  economy: number;
}

export interface ScorecardExtrasBreakdown {
  wides: number;
  no_balls: number;
  byes: number;
  leg_byes: number;
  total: number;
}

export interface FallOfWicketItem {
  wicket_number: number;
  batter: string;
  score: number;
  overs: string;
}

export interface InningsScorecard {
  innings_number: number;
  batting_team: string;
  bowling_team: string;
  runs: number;
  wickets: number;
  overs: string;
  run_rate: number;
  status: MatchStatus;
  extras: ScorecardExtrasBreakdown;
  batting: ScorecardBatterRow[];
  bowling: ScorecardBowlerRow[];
  fall_of_wickets: FallOfWicketItem[];
}

export interface MatchScorecardResponse {
  match_id: string;
  innings: InningsScorecard[];
}
