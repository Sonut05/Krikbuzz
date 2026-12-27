import apiClient from '@/services/apiClient';
import type {
  AICommentaryItem,
  AICommentaryListResponse,
  AIConversationDetailResponse,
  AIConversationSummary,
  AskMatchRequest,
  AskMatchResponse,
  CommentaryFilter,
  MatchInsightsResponse,
  MatchSummaryResponse,
} from '@/types/ai';

export async function fetchMatchCommentary(
  matchId: string,
  filter: CommentaryFilter = 'all',
  limit = 40,
  beforeSeq?: number,
): Promise<AICommentaryListResponse> {
  const { data } = await apiClient.get<AICommentaryListResponse>(
    `/matches/${encodeURIComponent(matchId)}/commentary`,
    {
      params: {
        filter,
        limit,
        ...(beforeSeq !== undefined ? { before_seq: beforeSeq } : {}),
      },
    },
  );
  return data;
}

export async function fetchLatestCommentary(matchId: string): Promise<AICommentaryItem | null> {
  const { data } = await apiClient.get<AICommentaryItem | null>(
    `/matches/${encodeURIComponent(matchId)}/commentary/latest`,
  );
  return data;
}

export async function fetchMatchInsights(matchId: string): Promise<MatchInsightsResponse> {
  const { data } = await apiClient.get<MatchInsightsResponse>(
    `/matches/${encodeURIComponent(matchId)}/ai/insights`,
  );
  return data;
}

export async function fetchMatchSummary(
  matchId: string,
  mode: 'short' | 'detailed' = 'short',
): Promise<MatchSummaryResponse> {
  const { data } = await apiClient.get<MatchSummaryResponse>(
    `/matches/${encodeURIComponent(matchId)}/ai/summary`,
    { params: { mode } },
  );
  return data;
}

export async function postAskMatch(
  matchId: string,
  payload: AskMatchRequest,
): Promise<AskMatchResponse> {
  const { data } = await apiClient.post<AskMatchResponse>(
    `/matches/${encodeURIComponent(matchId)}/ai/ask`,
    payload,
  );
  return data;
}

export async function fetchAiConversations(matchId: string): Promise<AIConversationSummary[]> {
  const { data } = await apiClient.get<AIConversationSummary[]>(
    `/matches/${encodeURIComponent(matchId)}/ai/conversations`,
  );
  return data;
}

export async function fetchAiConversationDetail(
  matchId: string,
  conversationId: string,
): Promise<AIConversationDetailResponse> {
  const { data } = await apiClient.get<AIConversationDetailResponse>(
    `/matches/${encodeURIComponent(matchId)}/ai/conversations/${encodeURIComponent(conversationId)}`,
  );
  return data;
}

export async function deleteAiConversation(
  matchId: string,
  conversationId: string,
): Promise<{ status: string; deleted_id: string }> {
  const { data } = await apiClient.delete<{ status: string; deleted_id: string }>(
    `/matches/${encodeURIComponent(matchId)}/ai/conversations/${encodeURIComponent(conversationId)}`,
  );
  return data;
}
