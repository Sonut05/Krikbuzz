import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  Flag,
  MessageSquareWarning,
  Search,
  ShieldAlert,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { Badge, Button, Card, Input, Skeleton } from '@/components/ui';
import {
  approveChatMessageAdmin,
  deleteChatMessageAdmin,
  fetchModerationOverview,
  reviewChatReport,
  unmuteChatUserAdmin,
} from '@/services/chatService';
import type { ReportCategory, ReportStatus } from '@/types/chat';

const CATEGORIES: ReportCategory[] = [
  'Abuse',
  'Hate speech',
  'Spam',
  'Harassment',
  'Threats',
  'Other',
];

export function AdminModerationPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [statusFilter, setStatusFilter] = useState<ReportStatus | ''>('');
  const [feedback, setFeedback] = useState<string | null>(null);

  const overviewQuery = useQuery({
    queryKey: ['admin', 'moderation', category, statusFilter, search],
    queryFn: () =>
      fetchModerationOverview({
        category: category || undefined,
        status: statusFilter || undefined,
        search: search.trim() || undefined,
      }),
    refetchInterval: 8_000,
  });

  const invalidate = () => qc.invalidateQueries({ queryKey: ['admin', 'moderation'] });

  const reviewMutation = useMutation({
    mutationFn: ({
      reportId,
      action,
    }: {
      reportId: string;
      action: 'APPROVE_MESSAGE' | 'DELETE_MESSAGE' | 'DISMISS' | 'MUTE_USER';
    }) => reviewChatReport(reportId, { action }),
    onSuccess: (_, { action }) => {
      setFeedback(`Report updated (${action}).`);
      void invalidate();
    },
  });

  const approveMsgMutation = useMutation({
    mutationFn: (messageId: string) => approveChatMessageAdmin(messageId),
    onSuccess: () => {
      setFeedback('Flagged message approved.');
      void invalidate();
    },
  });

  const deleteMsgMutation = useMutation({
    mutationFn: (messageId: string) => deleteChatMessageAdmin(messageId),
    onSuccess: () => {
      setFeedback('Message removed.');
      void invalidate();
    },
  });

  const unmuteMutation = useMutation({
    mutationFn: (userId: string) => unmuteChatUserAdmin(userId),
    onSuccess: () => {
      setFeedback('User restrictions cleared.');
      void invalidate();
    },
  });

  const data = overviewQuery.data;

  return (
    <div className="space-y-6">
      <div>
        <Badge variant="live" pulse>
          AI & Human Review
        </Badge>
        <h1 className="mt-2 text-2xl font-bold text-white sm:text-3xl">Chat Moderation</h1>
        <p className="mt-1 text-sm text-[#d9d5c3]">
          Review Gemini AI moderation logs, reported messages, flagged items, and active user mutes.
        </p>
      </div>

      {feedback && (
        <div
          role="status"
          className="rounded-xl border border-[#ffc933]/35 bg-[#ffc933]/12 px-4 py-2.5 text-xs font-medium text-[#ffecb3]"
        >
          {feedback}
        </div>
      )}

      {overviewQuery.isLoading || !data ? (
        <div className="grid gap-4 sm:grid-cols-3">
          {[1, 2, 3].map((k) => (
            <Skeleton key={k} className="h-24 w-full" rounded="lg" />
          ))}
        </div>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-3 xl:grid-cols-6">
            {[
              { label: 'Messages', value: data.summary.total_messages, tone: 'text-white' },
              { label: 'Reports', value: data.summary.total_reports, tone: 'text-[#e9dfc7]' },
              { label: 'Pending', value: data.summary.pending_reports, tone: 'text-[#e2b779]' },
              { label: 'Blocked', value: data.summary.blocked_messages, tone: 'text-[#f47d80]' },
              { label: 'Flagged', value: data.summary.flagged_messages, tone: 'text-[#e2b779]' },
              { label: 'Muted Users', value: data.summary.active_muted_users, tone: 'text-[#f47d80]' },
            ].map((stat) => (
              <Card key={stat.label} className="p-3.5 text-center">
                <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[#93a596]">
                  {stat.label}
                </p>
                <p className={`kb-tabular mt-1 font-[family-name:var(--font-display)] text-2xl font-bold ${stat.tone}`}>
                  {stat.value}
                </p>
              </Card>
            ))}
          </div>

          {/* Filter Bar */}
          <Card className="grid gap-3 sm:grid-cols-3">
            <Input
              id="mod-search"
              placeholder="Search user or message..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              leftIcon={<Search className="h-4 w-4" />}
            />
            <select
              aria-label="Filter reports by category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="h-11 rounded-xl border border-[#e9dfc7]/18 bg-[#10241b]/90 px-3 text-xs font-semibold text-white"
            >
              <option value="">All Categories</option>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter reports by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as ReportStatus | '')}
              className="h-11 rounded-xl border border-[#e9dfc7]/18 bg-[#10241b]/90 px-3 text-xs font-semibold text-white"
            >
              <option value="">All Statuses</option>
              <option value="PENDING">Pending</option>
              <option value="ACTIONED">Actioned</option>
              <option value="APPROVED">Approved</option>
              <option value="DISMISSED">Dismissed</option>
            </select>
          </Card>

          {/* Reported Messages */}
          <Card className="space-y-4">
            <div className="flex items-center gap-2 text-sm font-bold text-white">
              <Flag className="h-4.5 w-4.5 text-[#f47d80]" />
              <span>Reported Messages</span>
            </div>
            {data.reports.length === 0 ? (
              <p className="py-6 text-center text-xs text-[#93a596]">No matching reports.</p>
            ) : (
              <div className="space-y-3">
                {data.reports.map((rep) => (
                  <div
                    key={rep.id}
                    className="space-y-2.5 rounded-xl border border-[#e9dfc7]/12 bg-[#10241b]/75 p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="live">{rep.category}</Badge>
                        <Badge variant={rep.status === 'PENDING' ? 'gold' : 'neutral'}>
                          {rep.status}
                        </Badge>
                        <span className="text-xs text-[#d9d5c3]">
                          Author: <strong className="text-white">{rep.author_name}</strong> •
                          Reported by {rep.reporter_name}
                        </span>
                      </div>
                      <span className="text-[11px] text-[#93a596]">Match: {rep.match_id}</span>
                    </div>
                    <p className="rounded-lg border border-[#e9dfc7]/10 bg-black/25 px-3 py-2 text-sm text-[#eef3ff]">
                      {rep.message_content}
                    </p>
                    {rep.details && (
                      <p className="text-xs text-[#d9d5c3]">Note: {rep.details}</p>
                    )}
                    {rep.status === 'PENDING' && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() =>
                            reviewMutation.mutate({ reportId: rep.id, action: 'APPROVE_MESSAGE' })
                          }
                          leftIcon={<CheckCircle2 className="h-3.5 w-3.5 text-[#ffc933]" />}
                        >
                          Approve
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() =>
                            reviewMutation.mutate({ reportId: rep.id, action: 'DISMISS' })
                          }
                        >
                          Dismiss
                        </Button>
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={() =>
                            reviewMutation.mutate({ reportId: rep.id, action: 'DELETE_MESSAGE' })
                          }
                          leftIcon={<Trash2 className="h-3.5 w-3.5" />}
                        >
                          Delete
                        </Button>
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={() =>
                            reviewMutation.mutate({ reportId: rep.id, action: 'MUTE_USER' })
                          }
                          leftIcon={<VolumeX className="h-3.5 w-3.5" />}
                        >
                          Delete & Mute
                        </Button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </Card>

          {/* Flagged Messages & Active Restrictions */}
          <div className="grid gap-5 lg:grid-cols-2">
            <Card className="space-y-3">
              <div className="flex items-center gap-2 text-sm font-bold text-white">
                <MessageSquareWarning className="h-4.5 w-4.5 text-[#e2b779]" />
                <span>Flagged for Review</span>
              </div>
              {data.flagged_messages.length === 0 ? (
                <p className="py-4 text-xs text-[#93a596]">No flagged messages awaiting review.</p>
              ) : (
                data.flagged_messages.map((msg) => (
                  <div
                    key={msg.id}
                    className="space-y-2 rounded-xl border border-[#e8bd7a]/25 bg-[#10241b]/75 p-3"
                  >
                    <p className="text-xs font-semibold text-white">
                      {msg.user.name} <span className="text-[#93a596]">({msg.match_id})</span>
                    </p>
                    <p className="text-sm text-[#eef3ff]">{msg.content}</p>
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => approveMsgMutation.mutate(msg.id)}
                      >
                        Approve
                      </Button>
                      <Button
                        size="sm"
                        variant="danger"
                        onClick={() => deleteMsgMutation.mutate(msg.id)}
                      >
                        Delete
                      </Button>
                    </div>
                  </div>
                ))
              )}
            </Card>

            <Card className="space-y-3">
              <div className="flex items-center gap-2 text-sm font-bold text-white">
                <ShieldAlert className="h-4.5 w-4.5 text-[#f47d80]" />
                <span>Active Mutes & Suspensions</span>
              </div>
              {data.active_restrictions.length === 0 ? (
                <p className="py-4 text-xs text-[#93a596]">No users currently restricted.</p>
              ) : (
                data.active_restrictions.map((r) => (
                  <div
                    key={r.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-[#d7372f]/25 bg-[#10241b]/75 p-3"
                  >
                    <div>
                      <p className="text-xs font-bold text-white">
                        {r.user_name}{' '}
                        <Badge variant="live" className="ml-1 px-1.5 py-0 text-[9px]">
                          {r.restriction_type}
                        </Badge>
                      </p>
                      <p className="text-[11px] text-[#d9d5c3]">{r.reason}</p>
                    </div>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => unmuteMutation.mutate(r.user_id)}
                      leftIcon={<Volume2 className="h-3.5 w-3.5 text-[#ffc933]" />}
                    >
                      Unmute
                    </Button>
                  </div>
                ))
              )}
            </Card>
          </div>

          {/* Audit Logs */}
          <Card className="space-y-3 overflow-x-auto">
            <h2 className="text-sm font-bold text-white">Recent Moderation Audit Log</h2>
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#e9dfc7]/14 uppercase text-[#93a596]">
                <tr>
                  <th className="py-2 pr-3">Source</th>
                  <th className="py-2 pr-3">User</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3">Category</th>
                  <th className="py-2 pr-3 text-right">Toxicity</th>
                  <th className="py-2">Action / Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e9dfc7]/10">
                {data.recent_logs.map((log) => (
                  <tr key={log.id}>
                    <td className="py-2 pr-3 font-semibold text-[#e9dfc7]">{log.source}</td>
                    <td className="py-2 pr-3 text-white">{log.user_name}</td>
                    <td className="py-2 pr-3">
                      <Badge
                        variant={
                          log.moderation_status === 'BLOCKED'
                            ? 'live'
                            : log.moderation_status === 'FLAGGED'
                              ? 'gold'
                              : 'success'
                        }
                        className="px-1.5 py-0 text-[9px]"
                      >
                        {log.moderation_status}
                      </Badge>
                    </td>
                    <td className="py-2 pr-3 text-[#e2decd]">{log.category}</td>
                    <td className="kb-tabular py-2 pr-3 text-right text-[#e2b779]">
                      {log.toxicity_score.toFixed(2)}
                    </td>
                    <td className="py-2 text-[#d9d5c3]">
                      <strong>{log.recommended_action}</strong> — {log.reason}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </>
      )}
    </div>
  );
}
