import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  fetchBigBallMatches,
  fetchBigBallStatus,
  importBigBallMatch,
} from '@/services/bigballService';

export function useBigBallStatus() {
  return useQuery({
    queryKey: ['bigball', 'status'],
    queryFn: fetchBigBallStatus,
    staleTime: 30_000,
  });
}

export function useBigBallMatches(enabled: boolean, status?: string, date?: string) {
  return useQuery({
    queryKey: ['bigball', 'matches', status ?? 'all', date ?? 'today'],
    queryFn: () =>
      fetchBigBallMatches({
        ...(status && status !== 'all' ? { status } : {}),
        ...(date ? { date } : {}),
      }),
    enabled,
    refetchInterval: 30_000,
  });
}

export function useImportBigBallMatch() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (matchId: string) => importBigBallMatch(matchId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['matches'] });
    },
  });
}
