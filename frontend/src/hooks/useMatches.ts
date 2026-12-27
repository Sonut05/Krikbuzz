import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  fetchMatchBalls,
  fetchMatchDetail,
  fetchMatchScorecard,
  fetchMatches,
  triggerSimulateBall,
} from '@/services/matchService';

export function useMatches() {
  return useQuery({
    queryKey: ['matches'],
    queryFn: fetchMatches,
    refetchInterval: 5_000,
  });
}

export function useMatchDetail(matchId: string, pollInterval: number | false = false) {
  return useQuery({
    queryKey: ['matches', matchId],
    queryFn: () => fetchMatchDetail(matchId),
    enabled: Boolean(matchId),
    refetchInterval: pollInterval,
  });
}

export function useMatchBalls(matchId: string, since = 0, limit = 100) {
  return useQuery({
    queryKey: ['matches', matchId, 'balls', since, limit],
    queryFn: () => fetchMatchBalls(matchId, since, limit),
    enabled: Boolean(matchId),
    refetchInterval: 3_000,
  });
}

export function useSimulateBall(matchId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => triggerSimulateBall(matchId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['matches', matchId] });
      void queryClient.invalidateQueries({ queryKey: ['matches', matchId, 'scorecard'] });
      void queryClient.invalidateQueries({ queryKey: ['matches'] });
    },
  });
}

export function useMatchScorecard(matchId: string, enabled = true, refetchInterval: number | false = 6_000) {
  return useQuery({
    queryKey: ['matches', matchId, 'scorecard'],
    queryFn: () => fetchMatchScorecard(matchId),
    enabled: Boolean(matchId) && enabled,
    refetchInterval,
  });
}
