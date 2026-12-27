import apiClient from '@/services/apiClient';
import type {
  AdminAnalyticsData,
  AdminDashboardData,
  AdminMatchCreatePayload,
  AdminMatchDetail,
  AdminMatchListResponse,
  AdminMatchUpdatePayload,
  AdminPredictionsResponse,
  AdminSimulatorControlResponse,
  AdminUserDetail,
  AdminUserListResponse,
  AdminUserSummary,
} from '@/types/admin';
import type { UserRole } from '@/types/auth';
import type { MatchStatus } from '@/types/match';
import type { PredictionStatus } from '@/types/prediction';

export async function fetchAdminDashboard(): Promise<AdminDashboardData> {
  const { data } = await apiClient.get<AdminDashboardData>('/admin/dashboard');
  return data;
}

export async function fetchAdminMatches(params?: {
  status?: MatchStatus;
  search?: string;
  include_archived?: boolean;
}): Promise<AdminMatchListResponse> {
  const { data } = await apiClient.get<AdminMatchListResponse>('/admin/matches', { params });
  return data;
}

export async function fetchAdminMatchDetail(matchId: string): Promise<AdminMatchDetail> {
  const { data } = await apiClient.get<AdminMatchDetail>(
    `/admin/matches/${encodeURIComponent(matchId)}`,
  );
  return data;
}

export async function createAdminMatch(
  payload: AdminMatchCreatePayload,
): Promise<AdminMatchDetail> {
  const { data } = await apiClient.post<AdminMatchDetail>('/admin/matches', payload);
  return data;
}

export async function updateAdminMatch(
  matchId: string,
  payload: AdminMatchUpdatePayload,
): Promise<AdminMatchDetail> {
  const { data } = await apiClient.put<AdminMatchDetail>(
    `/admin/matches/${encodeURIComponent(matchId)}`,
    payload,
  );
  return data;
}

export async function deleteAdminMatch(
  matchId: string,
  permanent = false,
): Promise<{ status: string; action: string; match_id: string }> {
  const { data } = await apiClient.delete(`/admin/matches/${encodeURIComponent(matchId)}`, {
    params: { permanent },
  });
  return data;
}

export async function controlAdminSimulator(
  matchId: string,
  action: 'start' | 'pause' | 'resume' | 'stop',
): Promise<AdminSimulatorControlResponse> {
  const { data } = await apiClient.post<AdminSimulatorControlResponse>(
    `/admin/matches/${encodeURIComponent(matchId)}/${action}`,
  );
  return data;
}

export async function fetchAdminUsers(params?: {
  search?: string;
  role?: UserRole;
  is_active?: boolean;
  limit?: number;
  offset?: number;
}): Promise<AdminUserListResponse> {
  const { data } = await apiClient.get<AdminUserListResponse>('/admin/users', { params });
  return data;
}

export async function fetchAdminUserDetail(userId: string): Promise<AdminUserDetail> {
  const { data } = await apiClient.get<AdminUserDetail>(
    `/admin/users/${encodeURIComponent(userId)}`,
  );
  return data;
}

export async function updateAdminUserStatus(
  userId: string,
  is_active: boolean,
): Promise<AdminUserSummary> {
  const { data } = await apiClient.patch<AdminUserSummary>(
    `/admin/users/${encodeURIComponent(userId)}/status`,
    { is_active },
  );
  return data;
}

export async function updateAdminUserRole(
  userId: string,
  role: UserRole,
): Promise<AdminUserSummary> {
  const { data } = await apiClient.patch<AdminUserSummary>(
    `/admin/users/${encodeURIComponent(userId)}/role`,
    { role },
  );
  return data;
}

export async function fetchAdminPredictions(params?: {
  match_id?: string;
  user_id?: string;
  status?: PredictionStatus;
  limit?: number;
  offset?: number;
}): Promise<AdminPredictionsResponse> {
  const { data } = await apiClient.get<AdminPredictionsResponse>('/admin/predictions', { params });
  return data;
}

export async function fetchAdminAnalytics(params?: {
  days?: number;
  start_date?: string;
  end_date?: string;
}): Promise<AdminAnalyticsData> {
  const { data } = await apiClient.get<AdminAnalyticsData>('/admin/analytics', { params });
  return data;
}
