import apiClient from '@/services/apiClient';
import type { BigBallMatchesResponse, BigBallStatus } from '@/types/bigball';

export async function fetchBigBallStatus(): Promise<BigBallStatus> {
  const { data } = await apiClient.get<BigBallStatus>('/bigball/status');
  return data;
}

export async function fetchBigBallMatches(params?: {
  status?: string;
  date?: string;
  series_id?: string;
}): Promise<BigBallMatchesResponse> {
  const { data } = await apiClient.get<BigBallMatchesResponse>('/bigball/matches', { params });
  return data;
}

export async function fetchBigBallState(matchId: string): Promise<Record<string, unknown>> {
  const { data } = await apiClient.get<Record<string, unknown>>(
    `/bigball/matches/${encodeURIComponent(matchId)}/state`,
  );
  return data;
}

export async function fetchBigBallScorecard(matchId: string): Promise<Record<string, unknown>> {
  const { data } = await apiClient.get<Record<string, unknown>>(
    `/bigball/matches/${encodeURIComponent(matchId)}/scorecard`,
  );
  return data;
}

export async function importBigBallMatch(matchId: string): Promise<{
  status: string;
  local_match_id: string;
  name: string;
  venue: string;
  match_status: string;
}> {
  const { data } = await apiClient.post(
    `/bigball/matches/${encodeURIComponent(matchId)}/import`,
  );
  return data;
}
