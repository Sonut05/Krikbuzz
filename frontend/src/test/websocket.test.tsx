import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '@/context/AuthContext';
import { LiveMatchCentrePage } from '@/pages/LiveMatchCentrePage';
import * as matchService from '@/services/matchService';
import type { MatchDetail, WsBallEvent } from '@/types/match';

vi.mock('@/services/matchService', async () => {
  const actual = await vi.importActual<typeof matchService>('@/services/matchService');
  return {
    ...actual,
    fetchMatchDetail: vi.fn(),
    fetchMatchBalls: vi.fn(),
  };
});

class MockWebSocket {
  static OPEN = 1;
  static CONNECTING = 0;
  static CLOSED = 3;
  static instances: MockWebSocket[] = [];

  url: string;
  readyState = MockWebSocket.CONNECTING;
  onopen: ((ev: Event) => void) | null = null;
  onmessage: ((ev: MessageEvent) => void) | null = null;
  onerror: ((ev: Event) => void) | null = null;
  onclose: ((ev: CloseEvent) => void) | null = null;
  sent: string[] = [];

  constructor(url: string) {
    this.url = url;
    MockWebSocket.instances.push(this);
  }

  send(data: string) {
    this.sent.push(data);
  }

  close() {
    this.readyState = MockWebSocket.CLOSED;
    this.onclose?.(new CloseEvent('close'));
  }

  emitOpen() {
    this.readyState = MockWebSocket.OPEN;
    this.onopen?.(new Event('open'));
  }

  emitJson(payload: unknown) {
    this.onmessage?.(new MessageEvent('message', { data: JSON.stringify(payload) }));
  }

  emitUnexpectedClose() {
    this.readyState = MockWebSocket.CLOSED;
    this.onclose?.(new CloseEvent('close', { wasClean: false, code: 1006 }));
  }
}

const sampleMatch: MatchDetail = {
  id: 'demo',
  name: 'Demo T20',
  venue: 'Wankhede Virtual Arena',
  status: 'live',
  team_a: { id: 'mum', name: 'Mumbai Mavericks', short_name: 'MUM' },
  team_b: { id: 'blr', name: 'Bengaluru Blazers', short_name: 'BLR' },
  current_innings: 1,
  score: 0,
  wickets: 0,
  legal_balls: 0,
  overs: '0.0',
  extras: 0,
  run_rate: 0,
  overs_limit: 20,
  last_seq: 0,
  updated_at: '2026-12-21T16:00:00Z',
  target: null,
  innings: [
    {
      innings_number: 1,
      batting_team: 'mum',
      bowling_team: 'blr',
      runs: 0,
      wickets: 0,
      legal_balls: 0,
      overs: '0.0',
      extras: 0,
      run_rate: 0,
      status: 'live',
    },
  ],
  current_innings_summary: {
    innings_number: 1,
    batting_team: 'mum',
    bowling_team: 'blr',
    runs: 0,
    wickets: 0,
    legal_balls: 0,
    overs: '0.0',
    extras: 0,
    run_rate: 0,
    status: 'live',
  },
};

function makeBall(seq: number, runs: number, score: number, legalBalls: number): WsBallEvent {
  return {
    type: 'ball',
    seq,
    match_id: 'demo',
    innings_id: 1,
    innings_number: 1,
    over_number: Math.floor((legalBalls - 1) / 6),
    ball_number: ((legalBalls - 1) % 6) + 1,
    batter: 'Rohan Deshmukh',
    bowler: 'Kabir Khanna',
    runs_batter: runs,
    extras: 0,
    total_runs: runs,
    extra_type: null,
    is_legal: true,
    wicket: false,
    dismissal_type: null,
    created_at: '2026-12-21T16:00:03Z',
    score,
    wickets: 0,
    legal_balls: legalBalls,
    innings_extras: 0,
    overs: `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`,
    run_rate: Number((score / (legalBalls / 6)).toFixed(2)),
  };
}

function renderLivePage() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <AuthProvider>
        <MemoryRouter>
          <LiveMatchCentrePage />
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  );
}

describe('LiveMatchCentre WebSocket streaming', () => {
  beforeEach(() => {
    MockWebSocket.instances = [];
    vi.stubGlobal('WebSocket', MockWebSocket);
    vi.mocked(matchService.fetchMatchDetail).mockResolvedValue(sampleMatch);
    vi.mocked(matchService.fetchMatchBalls).mockResolvedValue({ balls: [] });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it('connects, transitions to Live, updates scoreboard on balls, and ignores duplicates/out-of-order', async () => {
    renderLivePage();

    await waitFor(() => expect(MockWebSocket.instances).toHaveLength(1));
    const ws = MockWebSocket.instances[0];
    expect(ws.url).toContain('matchId=demo');
    expect(ws.url).toContain('since=0');

    act(() => ws.emitOpen());
    expect(await screen.findByTestId('ws-status-badge')).toHaveTextContent(/live/i);

    act(() => ws.emitJson(makeBall(1, 4, 4, 1)));
    expect(screen.getByTestId('live-score')).toHaveTextContent('4/0');
    expect(screen.getByTestId('live-overs')).toHaveTextContent('(0.1 ov)');

    act(() => ws.emitJson(makeBall(2, 6, 10, 2)));
    expect(screen.getByTestId('live-score')).toHaveTextContent('10/0');

    // Duplicate seq=2 and out-of-order seq=1 must be ignored.
    act(() => ws.emitJson(makeBall(2, 6, 99, 2)));
    act(() => ws.emitJson(makeBall(1, 4, 77, 1)));
    expect(screen.getByTestId('live-score')).toHaveTextContent('10/0');
  });

  it('reconnects automatically with exponential backoff and preserves last seq', async () => {
    renderLivePage();
    await waitFor(() => expect(MockWebSocket.instances).toHaveLength(1));

    const firstWs = MockWebSocket.instances[0];
    act(() => {
      firstWs.emitOpen();
      firstWs.emitJson(makeBall(1, 4, 4, 1));
      firstWs.emitJson(makeBall(2, 1, 5, 2));
    });
    expect(screen.getByTestId('live-score')).toHaveTextContent('5/0');

    vi.useFakeTimers();
    act(() => firstWs.emitUnexpectedClose());
    expect(screen.getByTestId('ws-status-badge')).toHaveTextContent(/reconnecting/i);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_050);
    });

    expect(MockWebSocket.instances).toHaveLength(2);
    const secondWs = MockWebSocket.instances[1];
    expect(secondWs.url).toContain('matchId=demo');
    expect(secondWs.url).toContain('since=2');

    act(() => {
      secondWs.emitOpen();
      secondWs.emitJson(makeBall(3, 6, 11, 3));
    });
    expect(screen.getByTestId('ws-status-badge')).toHaveTextContent(/live/i);
    expect(screen.getByTestId('live-score')).toHaveTextContent('11/0');
  });

  it('closes WebSocket cleanly on unmount', async () => {
    const { unmount } = renderLivePage();
    await waitFor(() => expect(MockWebSocket.instances).toHaveLength(1));
    const ws = MockWebSocket.instances[0];
    act(() => ws.emitOpen());

    unmount();
    expect(ws.readyState).toBe(MockWebSocket.CLOSED);
  });
});
