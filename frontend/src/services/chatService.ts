import apiClient from '@/services/apiClient';
import type {
  AdminModerationOverview,
  AdminReportItem,
  ChatHistoryResponse,
  ChatMessage,
  ChatReactionSummary,
  ChatSendResponse,
  ReportCategory,
  ReportStatus,
  RestrictionType,
} from '@/types/chat';

export async function fetchChatHistory(
  matchId: string,
  params?: { before_seq?: number; after_seq?: number; limit?: number },
): Promise<ChatHistoryResponse> {
  const { data } = await apiClient.get<ChatHistoryResponse>(
    `/matches/${encodeURIComponent(matchId)}/chat/messages`,
    { params },
  );
  return data;
}

export async function sendChatMessageRest(
  matchId: string,
  payload: { content: string; reply_to_id?: string | null; client_msg_id?: string },
): Promise<ChatSendResponse> {
  const { data } = await apiClient.post<ChatSendResponse>(
    `/matches/${encodeURIComponent(matchId)}/chat/messages`,
    payload,
  );
  return data;
}

export async function toggleChatReaction(
  messageId: string,
  emoji: string,
): Promise<{ message_id: string; reactions: ChatReactionSummary[] }> {
  const { data } = await apiClient.post(`/chat/messages/${encodeURIComponent(messageId)}/reactions`, {
    emoji,
  });
  return data;
}

export async function reportChatMessage(
  messageId: string,
  payload: { category: ReportCategory; details?: string },
): Promise<{ id: string }> {
  const { data } = await apiClient.post(`/chat/messages/${encodeURIComponent(messageId)}/report`, payload);
  return data;
}

// --- Admin Moderation APIs ---

export async function fetchModerationOverview(params?: {
  category?: string;
  status?: ReportStatus;
  search?: string;
}): Promise<AdminModerationOverview> {
  const { data } = await apiClient.get<AdminModerationOverview>('/admin/moderation/overview', {
    params,
  });
  return data;
}

export async function reviewChatReport(
  reportId: string,
  payload: {
    action: 'APPROVE_MESSAGE' | 'DELETE_MESSAGE' | 'DISMISS' | 'MUTE_USER';
    resolution_note?: string;
    mute_duration_minutes?: number;
  },
): Promise<AdminReportItem> {
  const { data } = await apiClient.post<AdminReportItem>(
    `/admin/moderation/reports/${encodeURIComponent(reportId)}/review`,
    payload,
  );
  return data;
}

export async function deleteChatMessageAdmin(messageId: string): Promise<void> {
  await apiClient.delete(`/admin/moderation/messages/${encodeURIComponent(messageId)}`);
}

export async function approveChatMessageAdmin(messageId: string): Promise<ChatMessage> {
  const { data } = await apiClient.post<ChatMessage>(
    `/admin/moderation/messages/${encodeURIComponent(messageId)}/approve`,
  );
  return data;
}

export async function muteChatUserAdmin(
  userId: string,
  payload: { reason: string; duration_minutes: number; restriction_type?: RestrictionType },
): Promise<void> {
  await apiClient.post(`/admin/moderation/users/${encodeURIComponent(userId)}/mute`, payload);
}

export async function unmuteChatUserAdmin(userId: string): Promise<void> {
  await apiClient.post(`/admin/moderation/users/${encodeURIComponent(userId)}/unmute`);
}
