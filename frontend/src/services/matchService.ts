import apiClient from '@/services/apiClient';
import type {
  BallsResponse,
  MatchDetail,
  MatchScorecardResponse,
  MatchSummary,
  SimulateBallResponse,
} from '@/types/match';

export async function fetchMatches(): Promise<MatchSummary[]> {
  const { data } = await apiClient.get<MatchSummary[]>('/matches');
  return data;
}

export async function fetchMatchDetail(matchId: string): Promise<MatchDetail> {
  const { data } = await apiClient.get<MatchDetail>(`/matches/${encodeURIComponent(matchId)}`);
  return data;
}

export async function fetchMatchBalls(
  matchId: string,
  since = 0,
  limit = 100,
): Promise<BallsResponse> {
  const { data } = await apiClient.get<BallsResponse>(
    `/matches/${encodeURIComponent(matchId)}/balls`,
    { params: { since, limit } },
  );
  return data;
}

export async function triggerSimulateBall(matchId: string): Promise<SimulateBallResponse> {
  const { data } = await apiClient.post<SimulateBallResponse>(
    `/matches/${encodeURIComponent(matchId)}/simulate`,
  );
  return data;
}

export async function fetchMatchScorecard(matchId: string): Promise<MatchScorecardResponse> {
  const { data } = await apiClient.get<MatchScorecardResponse>(
    `/matches/${encodeURIComponent(matchId)}/scorecard`,
  );
  return data;
}
