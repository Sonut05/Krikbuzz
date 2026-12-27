import type { UserRole } from '@/types/auth';

export type ModerationStatus = 'APPROVED' | 'FLAGGED' | 'BLOCKED';
export type ReportCategory =
  | 'Abuse'
  | 'Hate speech'
  | 'Spam'
  | 'Harassment'
  | 'Threats'
  | 'Other';
export type ReportStatus = 'PENDING' | 'ACTIONED' | 'DISMISSED' | 'APPROVED';
export type RestrictionType = 'WARNING' | 'MUTE' | 'SUSPENDED';

export interface ChatAuthor {
  id: string;
  name: string;
  role: UserRole;
}

export interface ChatReplyPreview {
  id: string;
  user_name: string;
  content: string;
}

export interface ChatReactionSummary {
  emoji: string;
  count: number;
  user_ids: string[];
}

export interface ChatMessage {
  id: string;
  room_id: string;
  match_id: string;
  seq: number;
  user: ChatAuthor;
  content: string;
  reply_to_id?: string | null;
  reply_to?: ChatReplyPreview | null;
  client_msg_id?: string | null;
  moderation_status: ModerationStatus;
  is_deleted: boolean;
  reactions: ChatReactionSummary[];
  created_at: string;
  local_status?: 'sending' | 'sent';
}

export interface ChatHistoryResponse {
  match_id: string;
  room_id: string;
  messages: ChatMessage[];
  has_more: boolean;
  oldest_seq: number | null;
  newest_seq: number | null;
}

export interface ChatModerationResult {
  moderation_status: ModerationStatus;
  category: string;
  toxicity_score: number;
  confidence_score: number;
  reason: string;
  recommended_action: string;
  source: string;
}

export interface ChatSendResponse {
  status: 'approved' | 'flagged' | 'blocked';
  message: ChatMessage | null;
  moderation: ChatModerationResult;
  warning?: string | null;
  muted_until?: string | null;
}

export interface AdminModerationSummary {
  total_messages: number;
  total_reports: number;
  pending_reports: number;
  blocked_messages: number;
  flagged_messages: number;
  active_muted_users: number;
  recent_actions_count: number;
}

export interface AdminReportItem {
  id: string;
  message_id: string;
  match_id: string;
  message_content: string;
  message_deleted: boolean;
  message_moderation_status: ModerationStatus;
  author_id: string;
  author_name: string;
  reporter_id: string;
  reporter_name: string;
  category: string;
  details: string | null;
  status: ReportStatus;
  reviewed_by_id: string | null;
  resolution_note: string | null;
  created_at: string;
  updated_at: string;
}

export interface AdminRestrictionItem {
  id: string;
  user_id: string;
  user_name: string;
  restriction_type: RestrictionType;
  reason: string;
  expires_at: string | null;
  is_active: boolean;
  created_at: string;
}

export interface AdminModerationLogItem {
  id: string;
  message_id: string | null;
  user_id: string;
  user_name: string;
  actor_id: string | null;
  actor_name: string | null;
  source: string;
  moderation_status: string;
  category: string;
  toxicity_score: number;
  confidence_score: number;
  reason: string;
  recommended_action: string;
  created_at: string;
}

export interface AdminModerationOverview {
  summary: AdminModerationSummary;
  reports: AdminReportItem[];
  flagged_messages: ChatMessage[];
  active_restrictions: AdminRestrictionItem[];
  recent_logs: AdminModerationLogItem[];
}
