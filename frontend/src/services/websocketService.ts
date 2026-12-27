import type { BallEvent, WsBallEvent, WsIncomingEvent } from '@/types/match';

export function buildMatchWebSocketUrl(matchId: string, since: number): string {
  const configured = import.meta.env.VITE_WS_BASE_URL as string | undefined;
  const safeSince = Math.max(0, Math.floor(since));
  const query = `matchId=${encodeURIComponent(matchId)}&since=${safeSince}`;

  if (configured && configured.trim().length > 0) {
    const clean = configured.trim().replace(/\/+$/, '');
    return `${clean}?${query}`;
  }

  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws?${query}`;
}

export function parseWsMessage(raw: string): WsIncomingEvent | null {
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object' || typeof parsed.type !== 'string') {
      return null;
    }

    if (parsed.type === 'ball') {
      if (
        typeof parsed.seq !== 'number' ||
        typeof parsed.match_id !== 'string' ||
        typeof parsed.over_number !== 'number' ||
        typeof parsed.ball_number !== 'number'
      ) {
        return null;
      }
      return parsed as unknown as WsBallEvent;
    }

    if (parsed.type === 'prediction_scored') {
      if (
        typeof parsed.match_id !== 'string' ||
        typeof parsed.innings_number !== 'number' ||
        typeof parsed.over_number !== 'number'
      ) {
        return null;
      }
      return parsed as unknown as WsIncomingEvent;
    }

    if (parsed.type === 'AI_COMMENTARY_UPDATE') {
      if (typeof parsed.match_id !== 'string' || !parsed.commentary || typeof parsed.commentary !== 'object') {
        return null;
      }
      return parsed as unknown as WsIncomingEvent;
    }

    if (parsed.type === 'AI_COMMENTARY_READY') {
      if (typeof parsed.match_id !== 'string') {
        return null;
      }
      return parsed as unknown as WsIncomingEvent;
    }

    if (parsed.type === 'MATCH_INSIGHT_UPDATE') {
      if (typeof parsed.match_id !== 'string' || !parsed.insights || typeof parsed.insights !== 'object') {
        return null;
      }
      return parsed as unknown as WsIncomingEvent;
    }

    if (parsed.type === 'MATCH_SUMMARY_READY') {
      if (typeof parsed.match_id !== 'string' || !parsed.summary || typeof parsed.summary !== 'object') {
        return null;
      }
      return parsed as unknown as WsIncomingEvent;
    }

    if (parsed.type === 'ping' || parsed.type === 'pong' || parsed.type === 'error') {
      return parsed as unknown as WsIncomingEvent;
    }

    return null;
  } catch {
    return null;
  }
}

export function wsBallToBallEvent(event: WsBallEvent): BallEvent {
  return {
    seq: event.seq,
    innings: event.innings_number ?? 1,
    over: event.over_number,
    ball: event.ball_number,
    runs: event.runs_batter,
    totalRuns: event.total_runs,
    extras: event.extras,
    extraType: event.extra_type,
    wicket: event.wicket,
    dismissalType: event.dismissal_type,
    isLegal: event.is_legal,
    batter: event.batter,
    bowler: event.bowler,
    createdAt: event.created_at,
  };
}
