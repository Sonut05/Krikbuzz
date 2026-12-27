import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  controlAdminSimulator,
  createAdminMatch,
  deleteAdminMatch,
  fetchAdminAnalytics,
  fetchAdminDashboard,
  fetchAdminMatchDetail,
  fetchAdminMatches,
  fetchAdminPredictions,
  fetchAdminUserDetail,
  fetchAdminUsers,
  updateAdminMatch,
  updateAdminUserRole,
  updateAdminUserStatus,
} from '@/services/adminService';
import type {
  AdminMatchCreatePayload,
  AdminMatchUpdatePayload,
} from '@/types/admin';
import type { UserRole } from '@/types/auth';
import type { MatchStatus } from '@/types/match';
import type { PredictionStatus } from '@/types/prediction';

export function useAdminDashboard() {
  return useQuery({
    queryKey: ['admin', 'dashboard'],
    queryFn: fetchAdminDashboard,
    refetchInterval: 10_000,
  });
}

export function useAdminMatches(params?: {
  status?: MatchStatus;
  search?: string;
  include_archived?: boolean;
}) {
  return useQuery({
    queryKey: ['admin', 'matches', params],
    queryFn: () => fetchAdminMatches(params),
  });
}

export function useAdminMatchDetail(matchId: string | null, refetchInterval: number | false = 3_000) {
  return useQuery({
    queryKey: ['admin', 'matches', matchId],
    queryFn: () => fetchAdminMatchDetail(matchId!),
    enabled: Boolean(matchId),
    refetchInterval,
  });
}

export function useCreateAdminMatch() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: AdminMatchCreatePayload) => createAdminMatch(payload),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['admin', 'matches'] });
      void qc.invalidateQueries({ queryKey: ['admin', 'dashboard'] });
      void qc.invalidateQueries({ queryKey: ['matches'] });
    },
  });
}

export function useUpdateAdminMatch() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ matchId, payload }: { matchId: string; payload: AdminMatchUpdatePayload }) =>
      updateAdminMatch(matchId, payload),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['admin', 'matches'] });
      void qc.invalidateQueries({ queryKey: ['admin', 'dashboard'] });
      void qc.invalidateQueries({ queryKey: ['matches'] });
    },
  });
}

export function useDeleteAdminMatch() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ matchId, permanent = false }: { matchId: string; permanent?: boolean }) =>
      deleteAdminMatch(matchId, permanent),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['admin', 'matches'] });
      void qc.invalidateQueries({ queryKey: ['admin', 'dashboard'] });
      void qc.invalidateQueries({ queryKey: ['matches'] });
    },
  });
}

export function useControlAdminSimulator() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      matchId,
      action,
    }: {
      matchId: string;
      action: 'start' | 'pause' | 'resume' | 'stop';
    }) => controlAdminSimulator(matchId, action),
    onSuccess: (_, { matchId }) => {
      void qc.invalidateQueries({ queryKey: ['admin', 'matches'] });
      void qc.invalidateQueries({ queryKey: ['admin', 'matches', matchId] });
      void qc.invalidateQueries({ queryKey: ['admin', 'dashboard'] });
    },
  });
}

export function useAdminUsers(params?: {
  search?: string;
  role?: UserRole;
  is_active?: boolean;
  limit?: number;
  offset?: number;
}) {
  return useQuery({
    queryKey: ['admin', 'users', params],
    queryFn: () => fetchAdminUsers(params),
  });
}

export function useAdminUserDetail(userId: string | null) {
  return useQuery({
    queryKey: ['admin', 'users', 'detail', userId],
    queryFn: () => fetchAdminUserDetail(userId!),
    enabled: Boolean(userId),
  });
}

export function useUpdateAdminUserStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, is_active }: { userId: string; is_active: boolean }) =>
      updateAdminUserStatus(userId, is_active),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['admin', 'users'] });
      void qc.invalidateQueries({ queryKey: ['admin', 'dashboard'] });
    },
  });
}

export function useUpdateAdminUserRole() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, role }: { userId: string; role: UserRole }) =>
      updateAdminUserRole(userId, role),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['admin', 'users'] });
    },
  });
}

export function useAdminPredictions(params?: {
  match_id?: string;
  user_id?: string;
  status?: PredictionStatus;
  limit?: number;
  offset?: number;
}) {
  return useQuery({
    queryKey: ['admin', 'predictions', params],
    queryFn: () => fetchAdminPredictions(params),
  });
}

export function useAdminAnalytics(params?: {
  days?: number;
  start_date?: string;
  end_date?: string;
}) {
  return useQuery({
    queryKey: ['admin', 'analytics', params],
    queryFn: () => fetchAdminAnalytics(params),
  });
}
