import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  fetchLeaderboard,
  fetchMyPredictions,
  submitPrediction,
} from '@/services/predictionService';
import type { PredictionCreatePayload } from '@/types/prediction';

export function useMyPredictions(matchId: string, enabled = true) {
  return useQuery({
    queryKey: ['matches', matchId, 'predictions', 'me'],
    queryFn: () => fetchMyPredictions(matchId),
    enabled: Boolean(matchId) && enabled,
  });
}

export function useLeaderboard(matchId: string, limit = 20, offset = 0) {
  return useQuery({
    queryKey: ['matches', matchId, 'leaderboard', limit, offset],
    queryFn: () => fetchLeaderboard(matchId, limit, offset),
    enabled: Boolean(matchId),
  });
}

export function useSubmitPrediction(matchId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: PredictionCreatePayload) => submitPrediction(matchId, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ['matches', matchId, 'predictions', 'me'],
      });
    },
  });
}
