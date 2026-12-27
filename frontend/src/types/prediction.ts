export type PredictionBucket = '0-5' | '6-10' | '11+';
export type PredictionStatus = 'pending' | 'locked' | 'scored';

export interface PredictionCreatePayload {
  innings: number;
  over: number;
  bucket: PredictionBucket;
}

export interface PredictionItem {
  id: string;
  user_id: string;
  match_id: string;
  innings_number: number;
  over_number: number;
  predicted_bucket: PredictionBucket;
  actual_runs: number | null;
  points: number;
  status: PredictionStatus;
  created_at: string;
  updated_at: string;
}

export interface PredictionListResponse {
  predictions: PredictionItem[];
}

export interface LeaderboardEntry {
  rank: number;
  user_id: string;
  display_name: string;
  total_points: number;
  correct_predictions: number;
  total_predictions: number;
}

export interface LeaderboardResponse {
  entries: LeaderboardEntry[];
  total: number;
  limit: number;
  offset: number;
}
