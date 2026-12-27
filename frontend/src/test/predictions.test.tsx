import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '@/context/AuthContext';
import { LeaderboardPage } from '@/pages/LeaderboardPage';
import { PredictionsPage } from '@/pages/PredictionsPage';
import * as authService from '@/services/authService';
import * as matchService from '@/services/matchService';
import * as predictionService from '@/services/predictionService';
import type { MatchDetail } from '@/types/match';
import { setStoredToken } from '@/utils/tokenStorage';

vi.mock('@/services/authService', async () => {
  const actual = await vi.importActual<typeof authService>('@/services/authService');
  return { ...actual, fetchCurrentUser: vi.fn() };
});

vi.mock('@/services/matchService', async () => {
  const actual = await vi.importActual<typeof matchService>('@/services/matchService');
  return { ...actual, fetchMatchDetail: vi.fn(), fetchMatchBalls: vi.fn() };
});

vi.mock('@/services/predictionService', async () => {
  const actual = await vi.importActual<typeof predictionService>('@/services/predictionService');
  return {
    ...actual,
    submitPrediction: vi.fn(),
    fetchMyPredictions: vi.fn(),
    fetchLeaderboard: vi.fn(),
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
  onclose: ((ev: CloseEvent) => void) | null = null;
  onerror: ((ev: Event) => void) | null = null;

  constructor(url: string) {
    this.url = url;
    MockWebSocket.instances.push(this);
  }
  send() {}
  close() {
    this.readyState = MockWebSocket.CLOSED;
  }
  emitJson(payload: unknown) {
    this.onmessage?.(new MessageEvent('message', { data: JSON.stringify(payload) }));
  }
}

const mockMatch: MatchDetail = {
  id: 'demo',
  name: 'Demo T20',
  venue: 'Wankhede Virtual Arena',
  status: 'live',
  team_a: { id: 'mum', name: 'Mumbai Mavericks', short_name: 'MUM' },
  team_b: { id: 'blr', name: 'Bengaluru Blazers', short_name: 'BLR' },
  current_innings: 1,
  score: 12,
  wickets: 1,
  legal_balls: 6,
  overs: '1.0',
  extras: 1,
  run_rate: 12,
  overs_limit: 20,
  last_seq: 6,
  updated_at: '2026-12-21T16:15:00Z',
  target: null,
  innings: [],
  current_innings_summary: {
    innings_number: 1,
    batting_team: 'mum',
    bowling_team: 'blr',
    runs: 12,
    wickets: 1,
    legal_balls: 6,
    overs: '1.0',
    extras: 1,
    run_rate: 12,
    status: 'live',
  },
};

function renderPage(ui: React.ReactElement) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <AuthProvider>
        <MemoryRouter>{ui}</MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  );
}

describe('Predictions & Leaderboard UI', () => {
  beforeEach(() => {
    MockWebSocket.instances = [];
    vi.stubGlobal('WebSocket', MockWebSocket);
    setStoredToken('fan-token', true);
    vi.mocked(authService.fetchCurrentUser).mockResolvedValue({
      id: 'user-1',
      name: 'Sonu',
      email: 'sonu@example.com',
      role: 'fan',
      is_active: true,
    });
    vi.mocked(matchService.fetchMatchDetail).mockResolvedValue(mockMatch);
    vi.mocked(matchService.fetchMatchBalls).mockResolvedValue({ balls: [] });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
    localStorage.clear();
  });

  it('validates bucket selection, submits prediction, and shows history', async () => {
    const user = userEvent.setup();
    vi.mocked(predictionService.fetchMyPredictions).mockResolvedValue({ predictions: [] });
    vi.mocked(predictionService.submitPrediction).mockResolvedValueOnce({
      id: 'pred-1',
      user_id: 'user-1',
      match_id: 'demo',
      innings_number: 1,
      over_number: 2,
      predicted_bucket: '6-10',
      actual_runs: null,
      points: 0,
      status: 'pending',
      created_at: '2026-12-21T16:15:00Z',
      updated_at: '2026-12-21T16:15:00Z',
    });

    renderPage(<PredictionsPage />);

    // Submitting without selecting bucket shows inline validation error.
    await user.click(await screen.findByRole('button', { name: /submit prediction/i }));
    expect(await screen.findByText(/select a run bucket/i)).toBeInTheDocument();

    // Select 6-10 and submit.
    await user.click(screen.getByRole('radio', { name: /6–10 runs/i }));
    await user.click(screen.getByRole('button', { name: /submit prediction/i }));

    await waitFor(() => {
      expect(predictionService.submitPrediction).toHaveBeenCalledWith('demo', {
        innings: 1,
        over: 2,
        bucket: '6-10',
      });
    });

    expect(await screen.findByText(/locked in 6-10 runs/i)).toBeInTheDocument();
  });

  it('shows locked state when prediction already submitted and displays earned points', async () => {
    vi.mocked(predictionService.fetchMyPredictions).mockResolvedValue({
      predictions: [
        {
          id: 'pred-existing',
          user_id: 'user-1',
          match_id: 'demo',
          innings_number: 1,
          over_number: 2,
          predicted_bucket: '11+',
          actual_runs: null,
          points: 0,
          status: 'pending',
          created_at: '2026-12-21T16:15:00Z',
          updated_at: '2026-12-21T16:15:00Z',
        },
        {
          id: 'pred-old',
          user_id: 'user-1',
          match_id: 'demo',
          innings_number: 1,
          over_number: 0,
          predicted_bucket: '0-5',
          actual_runs: 4,
          points: 10,
          status: 'scored',
          created_at: '2026-12-21T16:10:00Z',
          updated_at: '2026-12-21T16:11:00Z',
        },
      ],
    });

    renderPage(<PredictionsPage />);

    await waitFor(() => {
      expect(screen.getByTestId('prediction-lock-badge')).toHaveTextContent(/submitted/i);
    });
    expect(screen.getByRole('button', { name: /predicted: 11\+/i })).toBeDisabled();
    expect(screen.getByText(/\+10/)).toBeInTheDocument();
    expect(screen.getByText(/actual: 4 runs/i)).toBeInTheDocument();
  });

  it('renders leaderboard rankings, highlights current user, and refreshes on prediction_scored WS event', async () => {
    const fetchLb = vi.mocked(predictionService.fetchLeaderboard);
    fetchLb.mockResolvedValue({
      entries: [
        {
          rank: 1,
          user_id: 'user-top',
          display_name: 'Aria',
          total_points: 20,
          correct_predictions: 2,
          total_predictions: 2,
        },
        {
          rank: 2,
          user_id: 'user-1',
          display_name: 'Sonu',
          total_points: 13,
          correct_predictions: 1,
          total_predictions: 2,
        },
      ],
      total: 2,
      limit: 20,
      offset: 0,
    });

    renderPage(<LeaderboardPage />);

    expect((await screen.findAllByText('Aria')).length).toBeGreaterThanOrEqual(2);
    const myRow = await screen.findByTestId('leaderboard-current-user');
    expect(myRow).toHaveTextContent('Sonu');
    expect(myRow).toHaveTextContent('You');

    const initialCalls = fetchLb.mock.calls.length;
    await waitFor(() => expect(MockWebSocket.instances).toHaveLength(1));

    act(() => {
      MockWebSocket.instances[0].emitJson({
        type: 'prediction_scored',
        match_id: 'demo',
        innings_number: 1,
        over_number: 0,
      });
    });

    await waitFor(() => {
      expect(fetchLb.mock.calls.length).toBeGreaterThan(initialCalls);
    });
  });
});
