import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  Bot,
  Loader2,
  LogIn,
  MessageSquare,
  Send,
  Sparkles,
  Trash2,
  User as UserIcon,
} from 'lucide-react';
import { PageHeader } from '@/components/common/PageHeader';
import { Badge, Button, Card, Input } from '@/components/ui';
import {
  useAiConversationDetail,
  useAiConversations,
  useAskMatch,
  useDeleteAiConversation,
} from '@/hooks/useAi';
import { useAuth } from '@/hooks/useAuth';
import { useMatches } from '@/hooks/useMatches';
import type { AIMessageItem } from '@/types/ai';
import { cn } from '@/utils/cn';

const QUICK_PROMPTS = [
  'Explain the current match situation.',
  'Show the last five overs.',
  'Who is the key player right now?',
  'What is the required run rate?',
  'Analyse the batting performance.',
  'Analyse the bowling performance.',
];

export function AskTheMatchPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialMatch = searchParams.get('matchId') || 'demo';
  const [matchId, setMatchId] = useState(initialMatch);
  const [question, setQuestion] = useState('');
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<AIMessageItem[]>([]);
  const [lastMeta, setLastMeta] = useState<{ source: string; isEstimate: boolean } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  const { isAuthenticated } = useAuth();
  const matchesQuery = useMatches();
  const conversationsQuery = useAiConversations(matchId, isAuthenticated);
  const detailQuery = useAiConversationDetail(matchId, conversationId, isAuthenticated);
  const askMutation = useAskMatch(matchId);
  const deleteMutation = useDeleteAiConversation(matchId);

  useEffect(() => {
    if (detailQuery.data?.messages) {
      setMessages(detailQuery.data.messages);
    }
  }, [detailQuery.data]);

  useEffect(() => {
    if (typeof endRef.current?.scrollIntoView === 'function') {
      endRef.current.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [messages.length, askMutation.isPending]);

  const handleMatchChange = (nextId: string) => {
    setMatchId(nextId);
    setConversationId(null);
    setMessages([]);
    setLastMeta(null);
    setErrorMsg(null);
    setSearchParams({ matchId: nextId });
  };

  const handleSend = async (rawText?: string) => {
    const text = (rawText ?? question).trim();
    if (text.length < 2 || askMutation.isPending) return;
    setErrorMsg(null);
    if (!rawText) setQuestion('');

    try {
      const res = await askMutation.mutateAsync({
        question: text,
        conversation_id: conversationId,
      });
      setConversationId(res.conversation_id);
      setMessages(res.messages);
      setLastMeta({ source: res.source, isEstimate: res.is_estimate });
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Unable to reach Ask the Match right now. Please try again.';
      setErrorMsg(message);
    }
  };

  const handleClear = async () => {
    setErrorMsg(null);
    if (conversationId) {
      try {
        await deleteMutation.mutateAsync(conversationId);
      } catch {
        // Proceed with clearing UI state even if already deleted.
      }
    }
    setConversationId(null);
    setMessages([]);
    setLastMeta(null);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="AI Match Analyst"
        eyebrowVariant="gold"
        title="Ask the Match"
        description="Query verified live match stats, run rates, partnerships, and recent overs with grounded follow-up conversation context."
        actions={
          <div className="flex flex-wrap items-center gap-2.5">
            <select
              aria-label="Select match"
              value={matchId}
              onChange={(e) => handleMatchChange(e.target.value)}
              className="rounded-xl border border-[#e9dfc7]/24 bg-[#153023] px-3 py-2 text-xs font-semibold text-white outline-none focus:border-[#ffd75e]"
            >
              {(matchesQuery.data ?? [{ id: 'demo', name: 'Demo Live Match' }]).map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} ({m.id})
                </option>
              ))}
            </select>
            {messages.length > 0 && isAuthenticated && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void handleClear()}
                disabled={deleteMutation.isPending}
                leftIcon={<Trash2 className="h-3.5 w-3.5" />}
              >
                Clear
              </Button>
            )}
          </div>
        }
      />

      <div className="grid gap-5 lg:grid-cols-12">
        {/* Main Conversation Console */}
        <Card
          variant="accent"
          className="flex min-h-[520px] flex-col justify-between gap-5 p-5 sm:p-7 lg:col-span-9"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e9dfc7]/14 pb-4">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#e8bd7a]/35 bg-[#e8bd7a]/14 text-[#e2b779]">
                <Bot className="h-5 w-5" />
              </span>
              <div>
                <h2 className="text-base font-semibold text-white">Krikbuzz AI Analyst</h2>
                <p className="text-xs text-[#d9d5c3]">
                  Grounded in live database telemetry for match <span className="text-[#e9dfc7]">{matchId}</span>
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {lastMeta && (
                <Badge variant={lastMeta.source === 'GEMINI' ? 'gold' : 'electric'}>
                  {lastMeta.source}
                </Badge>
              )}
              {lastMeta?.isEstimate && <Badge variant="gold">Estimate</Badge>}
            </div>
          </div>

          {!isAuthenticated ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-4 py-10 text-center">
              <span className="flex h-14 w-14 items-center justify-center rounded-2xl border border-[#ffd75e]/35 bg-[#ffc933]/16 text-[#e9dfc7]">
                <LogIn className="h-7 w-7" />
              </span>
              <div className="max-w-md space-y-1.5">
                <h3 className="text-lg font-bold text-white">Sign in to Ask the Match</h3>
                <p className="text-sm text-[#d9d5c3]">
                  Your questions and follow-up conversations are saved privately to your account.
                </p>
              </div>
              <Link to="/login">
                <Button variant="gold" leftIcon={<LogIn className="h-4 w-4" />}>
                  Go to Login
                </Button>
              </Link>
            </div>
          ) : (
            <>
              <div
                className="flex-1 space-y-4 overflow-y-auto pr-1"
                style={{ maxHeight: '420px' }}
                data-testid="ask-messages"
              >
                {messages.length === 0 ? (
                  <div className="flex h-full flex-col items-center justify-center gap-5 py-6 text-center">
                    <span className="flex h-14 w-14 items-center justify-center rounded-2xl border border-[#ffd75e]/35 bg-[#ffc933]/16 text-[#e9dfc7] shadow-[0_0_28px_rgba(255,201,51,0.28)]">
                      <Sparkles className="h-7 w-7" />
                    </span>
                    <div className="max-w-lg space-y-1.5">
                      <h3 className="text-xl font-bold text-white">
                        Ask tactical cricket questions live
                      </h3>
                      <p className="text-sm text-[#d9d5c3]">
                        Pick a quick prompt below or type your own question about run rates,
                        partnerships, batters, bowlers, or recent overs.
                      </p>
                    </div>
                    <div className="flex max-w-2xl flex-wrap justify-center gap-2">
                      {QUICK_PROMPTS.map((prompt) => (
                        <button
                          key={prompt}
                          type="button"
                          onClick={() => void handleSend(prompt)}
                          className="rounded-full border border-[#e9dfc7]/20 bg-[#153023]/85 px-3.5 py-1.5 text-xs font-medium text-[#cfe0ff] transition-colors hover:border-[#e8bd7a]/60 hover:text-white"
                        >
                          {prompt}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  messages.map((msg) => {
                    const isUser = msg.role === 'user';
                    return (
                      <div
                        key={msg.id}
                        className={cn(
                          'flex items-start gap-3',
                          isUser ? 'justify-end' : 'justify-start',
                        )}
                      >
                        {!isUser && (
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#e8bd7a]/40 bg-[#e8bd7a]/15 text-[#e2b779]">
                            <Bot className="h-4 w-4" />
                          </span>
                        )}
                        <div
                          className={cn(
                            'max-w-[82%] rounded-2xl border px-4 py-3 text-sm leading-relaxed',
                            isUser
                              ? 'border-[#ffd75e]/45 bg-[#ffc933]/25 text-white'
                              : 'border-[#e9dfc7]/16 bg-[#10241b]/85 text-[#dbe8ff]',
                          )}
                        >
                          {msg.message}
                        </div>
                        {isUser && (
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#ffd75e]/40 bg-[#ffc933]/20 text-[#e9dfc7]">
                            <UserIcon className="h-4 w-4" />
                          </span>
                        )}
                      </div>
                    );
                  })
                )}

                {askMutation.isPending && (
                  <div className="flex items-center gap-3 text-xs text-[#d9d5c3]">
                    <span className="flex h-8 w-8 items-center justify-center rounded-full border border-[#e8bd7a]/40 bg-[#e8bd7a]/15 text-[#e2b779]">
                      <Loader2 className="h-4 w-4 animate-spin" />
                    </span>
                    <span>Analyzing verified match data...</span>
                  </div>
                )}
                <div ref={endRef} />
              </div>

              {errorMsg && (
                <div
                  role="alert"
                  className="flex items-center gap-2 rounded-xl border border-[#d7372f]/35 bg-[#d7372f]/12 px-3.5 py-2.5 text-xs text-[#f9a8aa]"
                >
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleSend();
                }}
                className="flex items-center gap-3 border-t border-[#e9dfc7]/14 pt-4"
              >
                <div className="flex-1">
                  <Input
                    id="ask-match-prompt"
                    placeholder="Ask about run rate, wickets, partnership, or last 5 overs..."
                    value={question}
                    onChange={(e) => setQuestion(e.target.value)}
                    disabled={askMutation.isPending}
                    maxLength={600}
                  />
                </div>
                <Button
                  type="submit"
                  variant="gold"
                  disabled={askMutation.isPending || question.trim().length < 2}
                  rightIcon={<Send className="h-4 w-4" />}
                >
                  Ask
                </Button>
              </form>
            </>
          )}
        </Card>

        {/* Sidebar: Quick Prompts & Saved Conversations */}
        <div className="space-y-4 lg:col-span-3">
          <Card className="space-y-3">
            <h3 className="text-sm font-semibold text-white">Suggested Questions</h3>
            <div className="flex flex-col gap-1.5">
              {QUICK_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  disabled={!isAuthenticated || askMutation.isPending}
                  onClick={() => void handleSend(prompt)}
                  className="rounded-xl border border-[#e9dfc7]/12 bg-[#10241b]/70 px-3 py-2 text-left text-xs text-[#e2decd] transition-colors hover:border-[#ffd75e]/45 hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </Card>

          {isAuthenticated && (
            <Card className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-white">Recent Chats</h3>
                <button
                  type="button"
                  onClick={() => {
                    setConversationId(null);
                    setMessages([]);
                    setLastMeta(null);
                  }}
                  className="text-[11px] font-semibold text-[#e9dfc7] hover:text-white"
                >
                  + New
                </button>
              </div>
              {(conversationsQuery.data ?? []).length === 0 ? (
                <p className="text-xs text-[#93a596]">No saved conversations yet.</p>
              ) : (
                <div className="space-y-1.5">
                  {(conversationsQuery.data ?? []).map((conv) => (
                    <button
                      key={conv.id}
                      type="button"
                      onClick={() => setConversationId(conv.id)}
                      className={cn(
                        'flex w-full items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs transition-colors',
                        conversationId === conv.id
                          ? 'border-[#ffd75e]/60 bg-[#ffc933]/20 text-white'
                          : 'border-[#e9dfc7]/10 bg-[#10241b]/70 text-[#d9d5c3] hover:border-[#e9dfc7]/35 hover:text-white',
                      )}
                    >
                      <MessageSquare className="h-3.5 w-3.5 shrink-0 text-[#e9dfc7]" />
                      <span className="truncate">{conv.preview || 'Conversation'}</span>
                    </button>
                  ))}
                </div>
              )}
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
