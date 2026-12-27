import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  CornerUpLeft,
  Flag,
  MessageSquare,
  Send,
  Shield,
  Smile,
  Users,
  X,
} from 'lucide-react';
import { Badge, Button, Card, Input, Skeleton } from '@/components/ui';
import { useAuth } from '@/hooks/useAuth';
import { useChatSocket } from '@/hooks/useChatSocket';
import type { ChatMessage, ReportCategory } from '@/types/chat';
import { cn } from '@/utils/cn';

const QUICK_EMOJIS = ['🔥', '👏', '🏏', '⚡', '😍', '😮'];
const REPORT_CATEGORIES: ReportCategory[] = [
  'Abuse',
  'Hate speech',
  'Spam',
  'Harassment',
  'Threats',
  'Other',
];

function initials(name: string): string {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');
}

interface MatchChatPanelProps {
  matchId: string;
  title?: string;
  compact?: boolean;
}

export function MatchChatPanel({
  matchId,
  title = 'Live Fan Chat',
  compact = false,
}: MatchChatPanelProps) {
  const { user, token, isAuthenticated } = useAuth();
  const chat = useChatSocket({
    matchId,
    token,
    currentUserId: user?.id ?? null,
    enabled: isAuthenticated,
  });

  const [draft, setDraft] = useState('');
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [reportTarget, setReportTarget] = useState<ChatMessage | null>(null);
  const [reportCategory, setReportCategory] = useState<ReportCategory>('Abuse');
  const [reportDetails, setReportDetails] = useState('');
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const typingTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [chat.messages.length]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text) return;
    if (chat.sendMessage(text, replyTo?.id ?? null)) {
      setDraft('');
      setReplyTo(null);
      setShowEmojiPicker(false);
      chat.sendTyping(false);
    }
  };

  const handleDraftChange = (value: string) => {
    setDraft(value);
    if (value.trim()) {
      chat.sendTyping(true);
      if (typingTimerRef.current !== null) window.clearTimeout(typingTimerRef.current);
      typingTimerRef.current = window.setTimeout(() => chat.sendTyping(false), 1800);
    } else {
      chat.sendTyping(false);
    }
  };

  const submitReport = () => {
    if (!reportTarget) return;
    chat.reportMessage(reportTarget.id, reportCategory, reportDetails.trim() || undefined);
    setReportTarget(null);
    setReportDetails('');
  };

  return (
    <Card className={cn('flex flex-col gap-3', compact ? 'h-[430px] p-4' : 'min-h-[540px] p-5')}>
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e9dfc7]/14 pb-3">
        <div className="flex items-center gap-2">
          <MessageSquare className="h-4.5 w-4.5 text-[#ffd75e]" />
          <span className="text-sm font-bold text-white">{title}</span>
          <Badge
            variant={
              chat.status === 'connected'
                ? 'success'
                : chat.status === 'reconnecting'
                  ? 'gold'
                  : 'neutral'
            }
            pulse={chat.status === 'connected'}
          >
            {isAuthenticated ? chat.status : 'Sign in'}
          </Badge>
        </div>
        {isAuthenticated && (
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#e9dfc7]">
            <Users className="h-3.5 w-3.5" />
            <span data-testid="chat-online-count">{chat.onlineCount}</span> online
          </span>
        )}
      </div>

      {!isAuthenticated ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-4 text-center">
          <MessageSquare className="h-10 w-10 text-[#ffd75e]/70" />
          <div className="max-w-sm space-y-1">
            <p className="text-base font-bold text-white">Join the Matchday Lounge</p>
            <p className="text-xs text-[#d9d5c3]">
              Sign in with your Krikbuzz Live account to chat live, react, and report messages.
            </p>
          </div>
          <Link to="/login">
            <Button variant="gold" size="sm">
              Login to Chat
            </Button>
          </Link>
        </div>
      ) : (
        <>
          {chat.notice && (
            <div
              role={chat.notice.kind === 'error' ? 'alert' : 'status'}
              className={cn(
                'flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs',
                chat.notice.kind === 'error' || chat.notice.kind === 'muted'
                  ? 'border-[#d7372f]/40 bg-[#d7372f]/12 text-[#f9a8aa]'
                  : chat.notice.kind === 'warning'
                    ? 'border-[#e8bd7a]/40 bg-[#e8bd7a]/12 text-[#ffe08a]'
                    : 'border-[#ffd75e]/35 bg-[#ffc933]/12 text-[#f6f1e1]',
              )}
            >
              <span className="inline-flex items-center gap-1.5">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                {chat.notice.text}
              </span>
              <button
                type="button"
                aria-label="Dismiss notice"
                onClick={chat.clearNotice}
                className="opacity-75 hover:opacity-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Messages Scroll Area */}
          <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto pr-1">
            {chat.hasMore && (
              <div className="flex justify-center pb-1">
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={chat.isLoadingOlder}
                  onClick={() => void chat.loadOlder()}
                >
                  {chat.isLoadingOlder ? 'Loading...' : 'Load older messages'}
                </Button>
              </div>
            )}

            {chat.isLoadingHistory ? (
              <div className="space-y-3 py-2">
                {[1, 2, 3].map((k) => (
                  <Skeleton key={k} className="h-14 w-full" rounded="md" />
                ))}
              </div>
            ) : chat.messages.length === 0 ? (
              <div className="flex h-full min-h-[140px] flex-col items-center justify-center text-center text-xs text-[#93a596]">
                No messages yet — cheer for your team to kick off the chat!
              </div>
            ) : (
              chat.messages.map((msg) => {
                const isAdmin = msg.user.role === 'admin';
                const isMine = msg.user.id === user?.id;
                return (
                  <div
                    key={msg.id}
                    className={cn(
                      'group rounded-xl border p-3 transition-colors',
                      isAdmin
                        ? 'border-[#e8bd7a]/40 bg-gradient-to-r from-[#e8bd7a]/12 to-[#153023]/85'
                        : isMine
                          ? 'border-[#ffd75e]/35 bg-[#224231]/70'
                          : 'border-[#e9dfc7]/10 bg-[#10241b]/75',
                    )}
                  >
                    <div className="flex items-start gap-2.5">
                      <span
                        className={cn(
                          'flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[11px] font-bold',
                          isAdmin
                            ? 'border border-[#e2b779]/60 bg-[#e8bd7a]/20 text-[#e2b779]'
                            : 'border border-[#ffd75e]/30 bg-[#ffc933]/18 text-[#f1ead6]',
                        )}
                      >
                        {initials(msg.user.name) || 'F'}
                      </span>
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-bold text-white">{msg.user.name}</span>
                          {isAdmin && (
                            <Badge variant="gold" className="px-1.5 py-0 text-[9px]">
                              <Shield className="mr-0.5 h-2.5 w-2.5" />
                              Admin
                            </Badge>
                          )}
                          {msg.moderation_status === 'FLAGGED' && (
                            <Badge variant="gold" className="px-1.5 py-0 text-[9px]">
                              Review
                            </Badge>
                          )}
                          <span className="kb-tabular text-[10px] text-[#93a596]">
                            {new Date(msg.created_at).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>

                        {msg.reply_to && (
                          <div className="rounded-lg border-l-2 border-[#ffd75e] bg-black/25 px-2.5 py-1 text-[11px] text-[#d9d5c3]">
                            <span className="font-semibold text-[#e9dfc7]">
                              {msg.reply_to.user_name}:
                            </span>{' '}
                            {msg.reply_to.content}
                          </div>
                        )}

                        <p className="break-words text-sm leading-snug text-[#eef3ff]">
                          {msg.content}
                        </p>

                        {/* Reactions + Actions */}
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <div className="flex flex-wrap items-center gap-1">
                            {msg.reactions.map((rx) => {
                              const reacted = Boolean(user && rx.user_ids.includes(user.id));
                              return (
                                <button
                                  key={rx.emoji}
                                  type="button"
                                  onClick={() => chat.reactMessage(msg.id, rx.emoji)}
                                  className={cn(
                                    'cursor-pointer rounded-full border px-2 py-0.5 text-[11px] transition',
                                    reacted
                                      ? 'border-[#ffd75e]/60 bg-[#ffc933]/25 text-white'
                                      : 'border-[#e9dfc7]/16 bg-[#153023] text-[#e2decd] hover:border-[#ffd75e]/40',
                                  )}
                                >
                                  {rx.emoji} {rx.count}
                                </button>
                              );
                            })}
                          </div>

                          <div className="flex items-center gap-1 opacity-80 transition group-hover:opacity-100">
                            {['🔥', '👏'].map((em) => (
                              <button
                                key={em}
                                type="button"
                                aria-label={`React ${em}`}
                                onClick={() => chat.reactMessage(msg.id, em)}
                                className="cursor-pointer rounded px-1 text-xs hover:bg-white/10"
                              >
                                {em}
                              </button>
                            ))}
                            <button
                              type="button"
                              aria-label="Reply to message"
                              onClick={() => setReplyTo(msg)}
                              className="cursor-pointer rounded p-1 text-[#93a596] hover:bg-white/10 hover:text-white"
                            >
                              <CornerUpLeft className="h-3.5 w-3.5" />
                            </button>
                            {!isMine && (
                              <button
                                type="button"
                                aria-label="Report message"
                                onClick={() => setReportTarget(msg)}
                                className="cursor-pointer rounded p-1 text-[#93a596] hover:bg-[#d7372f]/20 hover:text-[#f47d80]"
                              >
                                <Flag className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {chat.typingUsers.length > 0 && (
            <p className="text-[11px] italic text-[#e9dfc7]">
              {chat.typingUsers.map((u) => u.name).join(', ')}{' '}
              {chat.typingUsers.length === 1 ? 'is' : 'are'} typing...
            </p>
          )}

          {replyTo && (
            <div className="flex items-center justify-between rounded-lg border border-[#ffd75e]/30 bg-[#ffc933]/10 px-3 py-1.5 text-xs text-[#f6f1e1]">
              <span className="truncate">
                Replying to <strong>{replyTo.user.name}</strong>: {replyTo.content}
              </span>
              <button type="button" onClick={() => setReplyTo(null)} aria-label="Cancel reply">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {showEmojiPicker && (
            <div className="flex flex-wrap gap-1.5 rounded-xl border border-[#e9dfc7]/16 bg-[#10241b] p-2">
              {QUICK_EMOJIS.map((em) => (
                <button
                  key={em}
                  type="button"
                  onClick={() => setDraft((prev) => `${prev}${em}`)}
                  className="cursor-pointer rounded-lg px-2 py-1 text-base hover:bg-white/10"
                >
                  {em}
                </button>
              ))}
            </div>
          )}

          <form onSubmit={handleSubmit} className="flex items-center gap-2 border-t border-[#e9dfc7]/14 pt-3">
            <button
              type="button"
              aria-label="Toggle emoji picker"
              onClick={() => setShowEmojiPicker((prev) => !prev)}
              className="flex h-11 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-[#e9dfc7]/18 bg-[#10241b] text-[#e2b779] hover:border-[#e2b779]/50"
            >
              <Smile className="h-4.5 w-4.5" />
            </button>
            <div className="flex-1">
              <Input
                id={`chat-input-${matchId}`}
                placeholder={chat.mutedUntil ? 'Chat muted temporarily...' : 'Share your take on the match...'}
                value={draft}
                maxLength={500}
                disabled={Boolean(chat.mutedUntil)}
                onChange={(e) => handleDraftChange(e.target.value)}
              />
            </div>
            <Button
              type="submit"
              size="md"
              disabled={!draft.trim() || Boolean(chat.mutedUntil)}
              rightIcon={<Send className="h-4 w-4" />}
            >
              Send
            </Button>
          </form>
        </>
      )}

      {/* Report Modal */}
      {reportTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Report Message"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <Card variant="accent" className="w-full max-w-md space-y-4 p-5">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-white">Report Message</h3>
              <button type="button" onClick={() => setReportTarget(null)}>
                <X className="h-4 w-4 text-[#d9d5c3]" />
              </button>
            </div>
            <p className="rounded-lg border border-[#e9dfc7]/14 bg-[#10241b] p-2.5 text-xs text-[#e2decd]">
              “{reportTarget.content}”
            </p>
            <select
              aria-label="Report category"
              value={reportCategory}
              onChange={(e) => setReportCategory(e.target.value as ReportCategory)}
              className="h-10 w-full rounded-xl border border-[#e9dfc7]/20 bg-[#10241b] px-3 text-xs font-semibold text-white"
            >
              {REPORT_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
            <Input
              id="report-details"
              label="Details (optional)"
              placeholder="Briefly describe the issue..."
              value={reportDetails}
              onChange={(e) => setReportDetails(e.target.value)}
            />
            <div className="flex justify-end gap-2">
              <Button variant="secondary" size="sm" onClick={() => setReportTarget(null)}>
                Cancel
              </Button>
              <Button variant="danger" size="sm" onClick={submitReport}>
                Submit Report
              </Button>
            </div>
          </Card>
        </div>
      )}
    </Card>
  );
}
