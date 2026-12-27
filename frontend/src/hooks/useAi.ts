import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  deleteAiConversation,
  fetchAiConversationDetail,
  fetchAiConversations,
  fetchMatchCommentary,
  fetchMatchInsights,
  fetchMatchSummary,
  postAskMatch,
} from '@/services/aiService';
import type { AskMatchRequest, CommentaryFilter } from '@/types/ai';

export function useMatchCommentary(
  matchId: string,
  filter: CommentaryFilter = 'all',
  limit = 40,
  enabled = true,
) {
  return useQuery({
    queryKey: ['ai', 'commentary', matchId, filter, limit],
    queryFn: () => fetchMatchCommentary(matchId, filter, limit),
    enabled: Boolean(matchId) && enabled,
    staleTime: 2_000,
  });
}

export function useMatchInsights(matchId: string, enabled = true) {
  return useQuery({
    queryKey: ['ai', 'insights', matchId],
    queryFn: () => fetchMatchInsights(matchId),
    enabled: Boolean(matchId) && enabled,
    staleTime: 5_000,
  });
}

export function useMatchSummary(
  matchId: string,
  mode: 'short' | 'detailed' = 'short',
  enabled = true,
) {
  return useQuery({
    queryKey: ['ai', 'summary', matchId, mode],
    queryFn: () => fetchMatchSummary(matchId, mode),
    enabled: Boolean(matchId) && enabled,
    staleTime: 10_000,
  });
}

export function useAiConversations(matchId: string, enabled = true) {
  return useQuery({
    queryKey: ['ai', 'conversations', matchId],
    queryFn: () => fetchAiConversations(matchId),
    enabled: Boolean(matchId) && enabled,
  });
}

export function useAiConversationDetail(
  matchId: string,
  conversationId: string | null,
  enabled = true,
) {
  return useQuery({
    queryKey: ['ai', 'conversation', matchId, conversationId],
    queryFn: () => fetchAiConversationDetail(matchId, conversationId as string),
    enabled: Boolean(matchId) && Boolean(conversationId) && enabled,
  });
}

export function useAskMatch(matchId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: AskMatchRequest) => postAskMatch(matchId, payload),
    onSuccess: (data) => {
      void queryClient.invalidateQueries({ queryKey: ['ai', 'conversations', matchId] });
      queryClient.setQueryData(['ai', 'conversation', matchId, data.conversation_id], {
        id: data.conversation_id,
        match_id: data.match_id,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        messages: data.messages,
      });
    },
  });
}

export function useDeleteAiConversation(matchId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (conversationId: string) => deleteAiConversation(matchId, conversationId),
    onSuccess: (_res, conversationId) => {
      void queryClient.invalidateQueries({ queryKey: ['ai', 'conversations', matchId] });
      queryClient.removeQueries({ queryKey: ['ai', 'conversation', matchId, conversationId] });
    },
  });
}
