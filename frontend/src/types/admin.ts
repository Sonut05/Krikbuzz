import type { UserRole } from '@/types/auth';
import type { InningsSummary, MatchStatus, TeamSummary } from '@/types/match';
import type { PredictionStatus } from '@/types/prediction';

export type MatchFormat = 'T20' | 'ODI' | 'Test';
export type SimulatorState = 'running' | 'paused' | 'stopped';

export interface RecentActivityItem {
  id: string;
  kind: 'user_registered' | 'match_updated' | 'prediction_submitted' | 'ball_bowled';
  title: string;
  subtitle: string;
  timestamp: string;
}

export interface AdminDashboardData {
  total_users: number;
  active_users: number;
  total_matches: number;
  live_matches: number;
  upcoming_matches: number;
  completed_matches: number;
  cancelled_matches: number;
  total_predictions: number;
  scored_predictions: number;
  total_prediction_points: number;
  recent_activity: RecentActivityItem[];
}

export interface AdminTeamInput {
  name: string;
  short_name: string;
  logo_url?: string | null;
}

export interface AdminMatchCreatePayload {
  id?: string;
  name?: string;
  team_a: AdminTeamInput;
  team_b: AdminTeamInput;
  venue: string;
  scheduled_at?: string | null;
  match_format: MatchFormat;
  overs_limit?: number | null;
  status: MatchStatus;
}

export interface AdminMatchUpdatePayload {
  name?: string;
  team_a?: AdminTeamInput;
  team_b?: AdminTeamInput;
  venue?: string;
  scheduled_at?: string | null;
  match_format?: MatchFormat;
  overs_limit?: number | null;
  status?: MatchStatus;
}

export interface AdminMatchSummary {
  id: string;
  name: string;
  venue: string;
  status: MatchStatus;
  match_format: MatchFormat;
  scheduled_at: string | null;
  is_archived: boolean;
  team_a: TeamSummary;
  team_b: TeamSummary;
  current_innings: number;
  overs_limit: number;
  score: number;
  wickets: number;
  legal_balls: number;
  overs: string;
  extras: number;
  run_rate: number;
  last_seq: number;
  simulator_state: SimulatorState;
  total_predictions: number;
  created_at: string;
  updated_at: string;
}

export interface AdminBallRecord {
  seq: number;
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
}

export interface AdminMatchDetail extends AdminMatchSummary {
  innings: InningsSummary[];
  recent_balls: AdminBallRecord[];
}

export interface AdminMatchListResponse {
  matches: AdminMatchSummary[];
  total: number;
}

export interface AdminSimulatorControlResponse {
  match_id: string;
  match_status: MatchStatus;
  simulator_state: SimulatorState;
  message: string;
}

export interface AdminUserSummary {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  total_predictions: number;
  correct_predictions: number;
  total_points: number;
}

export interface AdminUserListResponse {
  users: AdminUserSummary[];
  total: number;
  limit: number;
  offset: number;
}

export interface AdminUserDetail extends AdminUserSummary {
  recent_predictions: Array<{
    id: string;
    match_id: string;
    innings_number: number;
    over_number: number;
    predicted_bucket: string;
    actual_runs: number | null;
    points: number;
    status: PredictionStatus;
    created_at: string;
  }>;
}

export interface AdminPredictionSummaryStats {
  total: number;
  pending: number;
  locked: number;
  scored: number;
  correct: number;
  total_points_awarded: number;
}

export interface AdminPredictionItem {
  id: string;
  user_id: string;
  user_name: string;
  user_email: string;
  match_id: string;
  match_name: string;
  innings_number: number;
  over_number: number;
  predicted_bucket: string;
  actual_runs: number | null;
  points: number;
  status: PredictionStatus;
  created_at: string;
  updated_at: string;
}

export interface AdminPredictionsResponse {
  summary: AdminPredictionSummaryStats;
  predictions: AdminPredictionItem[];
  total: number;
  limit: number;
  offset: number;
}

export interface TrendPoint {
  date: string;
  count: number;
  points: number;
}

export interface MatchParticipationStat {
  match_id: string;
  match_name: string;
  status: MatchStatus;
  total_predictions: number;
  unique_users: number;
  points_awarded: number;
}

export interface UserAnalyticsStat {
  user_id: string;
  display_name: string;
  role: UserRole;
  total_predictions: number;
  correct_predictions: number;
  total_points: number;
}

export interface AdminAnalyticsData {
  days: number;
  start_date: string;
  end_date: string;
  user_registration_trends: TrendPoint[];
  prediction_activity_trends: TrendPoint[];
  match_participation: MatchParticipationStat[];
  most_active_users: UserAnalyticsStat[];
  top_performing_users: UserAnalyticsStat[];
}
