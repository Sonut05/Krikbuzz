import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchChatHistory } from '@/services/chatService';
import type { ChatMessage, ChatReactionSummary, ReportCategory } from '@/types/chat';

export type ChatConnStatus = 'connecting' | 'connected' | 'reconnecting' | 'disconnected';

interface TypingUser {
  id: string;
  name: string;
}

function buildChatWsUrl(matchId: string, token: string): string {
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws/chat?matchId=${encodeURIComponent(matchId)}&token=${encodeURIComponent(token)}`;
}

export function useChatSocket({
  matchId,
  token,
  currentUserId,
  enabled = true,
}: {
  matchId: string;
  token: string | null;
  currentUserId: string | null;
  enabled?: boolean;
}) {
  const [status, setStatus] = useState<ChatConnStatus>('disconnected');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);
  const [isLoadingOlder, setIsLoadingOlder] = useState(false);
  const [onlineCount, setOnlineCount] = useState(0);
  const [typingUsers, setTypingUsers] = useState<TypingUser[]>([]);
  const [notice, setNotice] = useState<{ kind: 'warning' | 'error' | 'muted' | 'info'; text: string } | null>(null);
  const [mutedUntil, setMutedUntil] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const attemptRef = useRef(0);
  const mountedRef = useRef(true);
  const manualCloseRef = useRef(false);

  const mergeMessages = useCallback((incoming: ChatMessage[], prepend = false) => {
    setMessages((prev) => {
      const byId = new Map<string, ChatMessage>();
      for (const m of prev) byId.set(m.id, m);
      for (const m of incoming) {
        byId.set(m.id, { ...m, local_status: 'sent' });
      }
      const merged = Array.from(byId.values()).sort((a, b) => a.seq - b.seq);
      return prepend ? merged : merged;
    });
  }, []);

  const loadInitial = useCallback(async () => {
    if (!enabled || !token || !matchId) return;
    setIsLoadingHistory(true);
    try {
      const data = await fetchChatHistory(matchId, { limit: 40 });
      if (!mountedRef.current) return;
      setMessages(data.messages.map((m) => ({ ...m, local_status: 'sent' })));
      setHasMore(data.has_more);
    } catch (err: unknown) {
      if (mountedRef.current) {
        setNotice({
          kind: 'error',
          text: err instanceof Error ? err.message : 'Unable to load chat history.',
        });
      }
    } finally {
      if (mountedRef.current) setIsLoadingHistory(false);
    }
  }, [enabled, token, matchId]);

  const loadOlder = useCallback(async () => {
    if (isLoadingOlder || !hasMore || messages.length === 0) return;
    const oldest = messages[0].seq;
    setIsLoadingOlder(true);
    try {
      const data = await fetchChatHistory(matchId, { before_seq: oldest, limit: 30 });
      if (!mountedRef.current) return;
      mergeMessages(data.messages, true);
      setHasMore(data.has_more);
    } finally {
      if (mountedRef.current) setIsLoadingOlder(false);
    }
  }, [isLoadingOlder, hasMore, messages, matchId, mergeMessages]);

  const connect = useCallback(() => {
    if (!enabled || !token || !matchId || !mountedRef.current) return;
    if (reconnectTimerRef.current !== null) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    manualCloseRef.current = false;
    setStatus(attemptRef.current > 0 ? 'reconnecting' : 'connecting');

    const ws = new WebSocket(buildChatWsUrl(matchId, token));
    wsRef.current = ws;

    ws.onopen = () => {
      if (!mountedRef.current || wsRef.current !== ws) return;
      attemptRef.current = 0;
      setStatus('connected');
    };

    ws.onmessage = (event) => {
      if (!mountedRef.current || wsRef.current !== ws) return;
      let data: Record<string, unknown>;
      try {
        data = JSON.parse(String(event.data));
      } catch {
        return;
      }
      const type = String(data.type ?? '');

      if (type === 'ONLINE_COUNT') {
        setOnlineCount(Number(data.count ?? 0));
      } else if (type === 'TYPING_UPDATE') {
        const list = (data.users as TypingUser[] | undefined) ?? [];
        setTypingUsers(list.filter((u) => u.id !== currentUserId));
      } else if (type === 'NEW_MESSAGE' || type === 'MESSAGE_APPROVED') {
        const msg = data.message as ChatMessage | undefined;
        if (msg) mergeMessages([msg]);
      } else if (type === 'MESSAGE_BLOCKED') {
        const warn = (data.warning as string | undefined) ?? 'Your message was blocked by moderation.';
        setNotice({ kind: 'warning', text: warn });
        if (data.muted_until) setMutedUntil(String(data.muted_until));
      } else if (type === 'MODERATION_WARNING') {
        setNotice({ kind: 'warning', text: String(data.message ?? 'Moderation warning issued.') });
      } else if (type === 'USER_MUTED') {
        const text = String(data.message ?? 'You are temporarily muted.');
        setNotice({ kind: 'muted', text });
        if (data.muted_until) setMutedUntil(String(data.muted_until));
      } else if (type === 'MESSAGE_REACTION') {
        const msgId = String(data.message_id ?? '');
        const reactions = (data.reactions as ChatReactionSummary[] | undefined) ?? [];
        setMessages((prev) =>
          prev.map((m) => (m.id === msgId ? { ...m, reactions } : m)),
        );
      } else if (type === 'REPORT_SUBMITTED') {
        setNotice({ kind: 'info', text: 'Report submitted for moderator review.' });
      } else if (type === 'error') {
        setNotice({ kind: 'error', text: String(data.message ?? 'Chat error occurred.') });
      }
    };

    ws.onclose = (ev) => {
      if (wsRef.current === ws) wsRef.current = null;
      if (!mountedRef.current || manualCloseRef.current || ev.code === 4401) {
        setStatus('disconnected');
        return;
      }
      const next = attemptRef.current + 1;
      attemptRef.current = next;
      setStatus('reconnecting');
      const delay = Math.min(15_000, 1_000 * Math.pow(2, next - 1));
      reconnectTimerRef.current = window.setTimeout(connect, delay);
    };
  }, [enabled, token, matchId, currentUserId, mergeMessages]);

  useEffect(() => {
    mountedRef.current = true;
    setMessages([]);
    setNotice(null);
    setMutedUntil(null);
    if (enabled && token && matchId) {
      void loadInitial();
      connect();
    } else {
      setStatus('disconnected');
    }

    return () => {
      mountedRef.current = false;
      manualCloseRef.current = true;
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
      }
      const ws = wsRef.current;
      wsRef.current = null;
      if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
        ws.close();
      }
    };
  }, [enabled, token, matchId, loadInitial, connect]);

  const sendMessage = useCallback(
    (content: string, replyToId?: string | null): boolean => {
      const ws = wsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN) {
        setNotice({ kind: 'error', text: 'Chat is reconnecting. Please try again.' });
        return false;
      }
      const clientMsgId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      ws.send(
        JSON.stringify({
          type: 'SEND_MESSAGE',
          content,
          reply_to_id: replyToId ?? null,
          client_msg_id: clientMsgId,
        }),
      );
      return true;
    },
    [],
  );

  const sendTyping = useCallback((isTyping: boolean) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    ws.send(JSON.stringify({ type: isTyping ? 'TYPING_START' : 'TYPING_STOP' }));
  }, []);

  const reactMessage = useCallback((messageId: string, emoji: string) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    ws.send(JSON.stringify({ type: 'REACT_MESSAGE', message_id: messageId, emoji }));
  }, []);

  const reportMessageWs = useCallback(
    (messageId: string, category: ReportCategory, details?: string) => {
      const ws = wsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN) return;
      ws.send(JSON.stringify({ type: 'REPORT_MESSAGE', message_id: messageId, category, details }));
    },
    [],
  );

  return {
    status,
    messages,
    hasMore,
    isLoadingHistory,
    isLoadingOlder,
    onlineCount,
    typingUsers,
    notice,
    mutedUntil,
    clearNotice: () => setNotice(null),
    loadOlder,
    sendMessage,
    sendTyping,
    reactMessage,
    reportMessage: reportMessageWs,
  };
}
