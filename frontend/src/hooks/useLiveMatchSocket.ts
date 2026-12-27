import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchMatchBalls } from '@/services/matchService';
import {
  buildMatchWebSocketUrl,
  parseWsMessage,
  wsBallToBallEvent,
} from '@/services/websocketService';
import type {
  AICommentaryItem,
  MatchInsightsResponse,
  MatchSummaryResponse,
} from '@/types/ai';
import type {
  BallEvent,
  LiveScoreSnapshot,
  WsBallEvent,
  WsConnectionStatus,
  WsPredictionScoredEvent,
} from '@/types/match';

const INITIAL_BACKOFF_MS = 1_000;
const MAX_BACKOFF_MS = 15_000;
const MAX_RETAINED_BALLS = 200;

export interface UseLiveMatchSocketOptions {
  matchId: string;
  initialSeq?: number;
  initialSnapshot?: LiveScoreSnapshot | null;
  enabled?: boolean;
  maxBackoffMs?: number;
  onErrorEvent?: (message: string) => void;
  onPredictionScored?: (event: WsPredictionScoredEvent) => void;
  onAICommentary?: (commentary: AICommentaryItem) => void;
  onMatchInsights?: (insights: MatchInsightsResponse) => void;
  onMatchSummary?: (summary: MatchSummaryResponse) => void;
}

export interface UseLiveMatchSocketResult {
  status: WsConnectionStatus;
  lastSeq: number;
  balls: BallEvent[];
  snapshot: LiveScoreSnapshot | null;
  reconnectAttempts: number;
  lastError: string | null;
  reconnect: () => void;
}

function formatOvers(legalBalls: number): string {
  return `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;
}

function calcRunRate(runs: number, legalBalls: number): number {
  if (legalBalls <= 0) return 0;
  return Number((runs / (legalBalls / 6)).toFixed(2));
}

export function useLiveMatchSocket({
  matchId,
  initialSeq = 0,
  initialSnapshot = null,
  enabled = true,
  maxBackoffMs = MAX_BACKOFF_MS,
  onErrorEvent,
  onPredictionScored,
  onAICommentary,
  onMatchInsights,
  onMatchSummary,
}: UseLiveMatchSocketOptions): UseLiveMatchSocketResult {
  const [status, setStatus] = useState<WsConnectionStatus>(enabled ? 'connecting' : 'disconnected');
  const [lastSeq, setLastSeq] = useState<number>(initialSeq);
  const [balls, setBalls] = useState<BallEvent[]>([]);
  const [snapshot, setSnapshot] = useState<LiveScoreSnapshot | null>(initialSnapshot);
  const [reconnectAttempts, setReconnectAttempts] = useState(0);
  const [lastError, setLastError] = useState<string | null>(null);

  const lastSeqRef = useRef<number>(initialSeq);
  const snapshotRef = useRef<LiveScoreSnapshot | null>(initialSnapshot);
  const attemptRef = useRef<number>(0);
  const socketRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const isMountedRef = useRef<boolean>(true);
  const manualCloseRef = useRef<boolean>(false);
  const reconcilingRef = useRef<boolean>(false);
  const onPredictionScoredRef = useRef(onPredictionScored);
  const onAICommentaryRef = useRef(onAICommentary);
  const onMatchInsightsRef = useRef(onMatchInsights);
  const onMatchSummaryRef = useRef(onMatchSummary);

  useEffect(() => {
    onPredictionScoredRef.current = onPredictionScored;
  }, [onPredictionScored]);

  useEffect(() => {
    onAICommentaryRef.current = onAICommentary;
  }, [onAICommentary]);

  useEffect(() => {
    onMatchInsightsRef.current = onMatchInsights;
  }, [onMatchInsights]);

  useEffect(() => {
    onMatchSummaryRef.current = onMatchSummary;
  }, [onMatchSummary]);

  // Sync initial snapshot from REST metadata when no newer WS event has arrived.
  useEffect(() => {
    if (!initialSnapshot) return;
    if (snapshotRef.current === null || initialSnapshot.last_seq > lastSeqRef.current) {
      snapshotRef.current = initialSnapshot;
      setSnapshot(initialSnapshot);
    }
  }, [initialSnapshot]);

  useEffect(() => {
    if (initialSeq > lastSeqRef.current && balls.length === 0) {
      lastSeqRef.current = initialSeq;
      setLastSeq(initialSeq);
    }
  }, [initialSeq, balls.length]);

  const applyBallEvent = useCallback((ballEvent: BallEvent, wsEvent?: WsBallEvent) => {
    // Strictly ignore duplicate or out-of-order deliveries.
    if (ballEvent.seq <= lastSeqRef.current) {
      return;
    }

    lastSeqRef.current = ballEvent.seq;
    setLastSeq(ballEvent.seq);

    setBalls((prev) => {
      if (prev.some((b) => b.seq === ballEvent.seq)) {
        return prev;
      }
      const next = [...prev, ballEvent];
      return next.length > MAX_RETAINED_BALLS
        ? next.slice(next.length - MAX_RETAINED_BALLS)
        : next;
    });

    setSnapshot((prev) => {
      let next: LiveScoreSnapshot;
      if (wsEvent && typeof wsEvent.score === 'number' && typeof wsEvent.wickets === 'number') {
        next = {
          score: wsEvent.score,
          wickets: wsEvent.wickets,
          legal_balls: wsEvent.legal_balls ?? prev?.legal_balls ?? 0,
          extras: wsEvent.innings_extras ?? prev?.extras ?? 0,
          overs: wsEvent.overs ?? formatOvers(wsEvent.legal_balls ?? prev?.legal_balls ?? 0),
          run_rate:
            wsEvent.run_rate ??
            calcRunRate(wsEvent.score, wsEvent.legal_balls ?? prev?.legal_balls ?? 0),
          current_innings: wsEvent.innings_number ?? ballEvent.innings,
          last_seq: ballEvent.seq,
          batting_team: wsEvent.batting_team ?? prev?.batting_team,
          bowling_team: wsEvent.bowling_team ?? prev?.bowling_team,
        };
      } else {
        const base = prev ?? {
          score: 0,
          wickets: 0,
          legal_balls: 0,
          extras: 0,
          overs: '0.0',
          run_rate: 0,
          current_innings: ballEvent.innings,
          last_seq: 0,
        };
        const sameInnings = base.current_innings === ballEvent.innings;
        const score = (sameInnings ? base.score : 0) + ballEvent.totalRuns;
        const wickets = Math.min(10, (sameInnings ? base.wickets : 0) + (ballEvent.wicket ? 1 : 0));
        const legalBalls = (sameInnings ? base.legal_balls : 0) + (ballEvent.isLegal ? 1 : 0);
        const extras = (sameInnings ? base.extras : 0) + ballEvent.extras;
        next = {
          ...base,
          score,
          wickets,
          legal_balls: legalBalls,
          extras,
          overs: formatOvers(legalBalls),
          run_rate: calcRunRate(score, legalBalls),
          current_innings: ballEvent.innings,
          last_seq: ballEvent.seq,
        };
      }
      snapshotRef.current = next;
      return next;
    });
  }, []);

  const reconcileMissedBalls = useCallback(async () => {
    if (reconcilingRef.current || !matchId) return;
    reconcilingRef.current = true;
    try {
      const response = await fetchMatchBalls(matchId, lastSeqRef.current, 100);
      if (!isMountedRef.current) return;
      for (const ball of response.balls) {
        applyBallEvent(ball);
      }
    } catch {
      // Non-fatal fallback; WebSocket reconnect will replay from backend DB.
    } finally {
      reconcilingRef.current = false;
    }
  }, [applyBallEvent, matchId]);

  const clearReconnectTimer = useCallback(() => {
    if (reconnectTimerRef.current !== null) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
  }, []);

  const connect = useCallback(() => {
    if (!enabled || !matchId || !isMountedRef.current) return;

    clearReconnectTimer();
    manualCloseRef.current = false;

    const existing = socketRef.current;
    if (existing && (existing.readyState === WebSocket.OPEN || existing.readyState === WebSocket.CONNECTING)) {
      return;
    }

    setStatus(attemptRef.current > 0 ? 'reconnecting' : 'connecting');
    const url = buildMatchWebSocketUrl(matchId, lastSeqRef.current);
    const ws = new WebSocket(url);
    socketRef.current = ws;

    ws.onopen = () => {
      if (!isMountedRef.current || socketRef.current !== ws) return;
      attemptRef.current = 0;
      setReconnectAttempts(0);
      setLastError(null);
      setStatus('live');
    };

    ws.onmessage = (event) => {
      if (!isMountedRef.current || socketRef.current !== ws) return;
      const payload = parseWsMessage(String(event.data));
      if (!payload) return;

      if (payload.type === 'ping') {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'pong' }));
        }
        return;
      }

      if (payload.type === 'error') {
        const msg = payload.message || 'WebSocket stream error.';
        setLastError(msg);
        onErrorEvent?.(msg);
        return;
      }

      if (payload.type === 'prediction_scored') {
        onPredictionScoredRef.current?.(payload);
        return;
      }

      if (payload.type === 'AI_COMMENTARY_UPDATE') {
        onAICommentaryRef.current?.(payload.commentary);
        return;
      }

      if (payload.type === 'AI_COMMENTARY_READY' && payload.commentary) {
        onAICommentaryRef.current?.(payload.commentary);
        return;
      }

      if (payload.type === 'MATCH_INSIGHT_UPDATE') {
        onMatchInsightsRef.current?.(payload.insights);
        return;
      }

      if (payload.type === 'MATCH_SUMMARY_READY') {
        onMatchSummaryRef.current?.(payload.summary);
        return;
      }

      if (payload.type === 'ball') {
        const expectedNext = lastSeqRef.current + 1;
        if (payload.seq > expectedNext && lastSeqRef.current > 0) {
          // Detected a sequence gap — reconcile via REST fallback.
          void reconcileMissedBalls();
        }
        applyBallEvent(wsBallToBallEvent(payload), payload);
      }
    };

    ws.onerror = () => {
      if (!isMountedRef.current || socketRef.current !== ws) return;
      setLastError('Real-time connection interrupted.');
    };

    ws.onclose = () => {
      if (socketRef.current === ws) {
        socketRef.current = null;
      }
      if (!isMountedRef.current || manualCloseRef.current) {
        setStatus('disconnected');
        return;
      }

      const nextAttempt = attemptRef.current + 1;
      attemptRef.current = nextAttempt;
      setReconnectAttempts(nextAttempt);
      setStatus('reconnecting');

      const delay = Math.min(
        maxBackoffMs,
        INITIAL_BACKOFF_MS * Math.pow(2, nextAttempt - 1),
      );
      reconnectTimerRef.current = window.setTimeout(() => {
        connect();
      }, delay);
    };
  }, [applyBallEvent, clearReconnectTimer, enabled, matchId, maxBackoffMs, onErrorEvent, reconcileMissedBalls]);

  const reconnect = useCallback(() => {
    clearReconnectTimer();
    const existing = socketRef.current;
    if (existing) {
      manualCloseRef.current = true;
      existing.close();
      socketRef.current = null;
    }
    attemptRef.current = 0;
    setReconnectAttempts(0);
    connect();
  }, [clearReconnectTimer, connect]);

  useEffect(() => {
    isMountedRef.current = true;
    if (enabled && matchId) {
      connect();
    } else {
      setStatus('disconnected');
    }

    return () => {
      isMountedRef.current = false;
      manualCloseRef.current = true;
      clearReconnectTimer();
      const ws = socketRef.current;
      socketRef.current = null;
      if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
        ws.close();
      }
    };
  }, [clearReconnectTimer, connect, enabled, matchId]);

  return {
    status,
    lastSeq,
    balls,
    snapshot,
    reconnectAttempts,
    lastError,
    reconnect,
  };
}
