import apiClient from '@/services/apiClient';
import type {
  LeaderboardResponse,
  PredictionCreatePayload,
  PredictionItem,
  PredictionListResponse,
} from '@/types/prediction';

export async function submitPrediction(
  matchId: string,
  payload: PredictionCreatePayload,
): Promise<PredictionItem> {
  const { data } = await apiClient.post<PredictionItem>(
    `/matches/${encodeURIComponent(matchId)}/predictions`,
    payload,
  );
  return data;
}

export async function fetchMyPredictions(matchId: string): Promise<PredictionListResponse> {
  const { data } = await apiClient.get<PredictionListResponse>(
    `/matches/${encodeURIComponent(matchId)}/predictions/me`,
  );
  return data;
}

export async function fetchLeaderboard(
  matchId: string,
  limit = 20,
  offset = 0,
): Promise<LeaderboardResponse> {
  const { data } = await apiClient.get<LeaderboardResponse>(
    `/matches/${encodeURIComponent(matchId)}/leaderboard`,
    { params: { limit, offset } },
  );
  return data;
}
