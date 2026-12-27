import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Navbar } from '@/components/layout/Navbar';
import { AuthProvider } from '@/context/AuthContext';
import { HomePage } from '@/pages/HomePage';
import { LiveMatchCentrePage } from '@/pages/LiveMatchCentrePage';
import { ProfilePage } from '@/pages/ProfilePage';
import * as aiService from '@/services/aiService';
import * as authService from '@/services/authService';
import * as healthService from '@/services/healthService';
import * as matchService from '@/services/matchService';
import * as predictionService from '@/services/predictionService';
import { clearStoredToken, setStoredToken } from '@/utils/tokenStorage';

vi.mock('@/services/authService', async () => {
  const actual = await vi.importActual<typeof authService>('@/services/authService');
  return { ...actual, fetchCurrentUser: vi.fn() };
});

vi.mock('@/services/healthService', async () => {
  const actual = await vi.importActual<typeof healthService>('@/services/healthService');
  return { ...actual, fetchHealthStatus: vi.fn() };
});

vi.mock('@/services/matchService', async () => {
  const actual = await vi.importActual<typeof matchService>('@/services/matchService');
  return {
    ...actual,
    fetchMatches: vi.fn(),
    fetchMatchDetail: vi.fn(),
    fetchMatchScorecard: vi.fn(),
  };
});

vi.mock('@/services/aiService', async () => {
  const actual = await vi.importActual<typeof aiService>('@/services/aiService');
  return {
    ...actual,
    fetchMatchInsights: vi.fn(),
    fetchMatchSummary: vi.fn(),
    fetchMatchCommentary: vi.fn(),
  };
});

vi.mock('@/services/predictionService', async () => {
  const actual = await vi.importActual<typeof predictionService>('@/services/predictionService');
  return {
    ...actual,
    fetchMyPredictions: vi.fn(),
    fetchLeaderboard: vi.fn(),
  };
});

function wrap(ui: React.ReactElement, initialEntries = ['/']) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <AuthProvider>
        <MemoryRouter initialEntries={initialEntries}>{ui}</MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  );
}

const demoMatch = {
  id: 'demo',
  name: 'Mumbai Mavericks vs Bengaluru Blazers',
  venue: 'Wankhede Virtual Arena',
  status: 'live' as const,
  team_a: { id: 'mum', name: 'Mumbai Mavericks', short_name: 'MUM' },
  team_b: { id: 'blr', name: 'Bengaluru Blazers', short_name: 'BLR' },
  current_innings: 1,
  score: 64,
  wickets: 2,
  legal_balls: 42,
  overs: '7.0',
  extras: 4,
  run_rate: 9.14,
  overs_limit: 20,
  last_seq: 42,
  updated_at: '2026-12-23T09:00:00Z',
};

describe('Phase 9 UI Polish, Scorecard Tabs & Dashboard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearStoredToken();
    vi.mocked(healthService.fetchHealthStatus).mockResolvedValue({ status: 'ok' });
    vi.mocked(matchService.fetchMatches).mockResolvedValue([demoMatch]);
    vi.mocked(matchService.fetchMatchDetail).mockResolvedValue({
      ...demoMatch,
      target: null,
      innings: [
        {
          innings_number: 1,
          batting_team: 'mum',
          bowling_team: 'blr',
          runs: 64,
          wickets: 2,
          legal_balls: 42,
          overs: '7.0',
          extras: 4,
          run_rate: 9.14,
          status: 'live',
        },
      ],
      current_innings_summary: {
        innings_number: 1,
        batting_team: 'mum',
        bowling_team: 'blr',
        runs: 64,
        wickets: 2,
        legal_balls: 42,
        overs: '7.0',
        extras: 4,
        run_rate: 9.14,
        status: 'live',
      },
    });
    vi.mocked(matchService.fetchMatchScorecard).mockResolvedValue({
      match_id: 'demo',
      innings: [
        {
          innings_number: 1,
          batting_team: 'mum',
          bowling_team: 'blr',
          runs: 64,
          wickets: 2,
          overs: '7.0',
          run_rate: 9.14,
          status: 'live',
          extras: { wides: 2, no_balls: 1, byes: 1, leg_byes: 0, total: 4 },
          batting: [
            {
              name: 'Surya Nair',
              runs: 34,
              balls: 20,
              fours: 4,
              sixes: 2,
              strike_rate: 170.0,
              is_out: false,
              dismissal: null,
            },
          ],
          bowling: [
            {
              name: 'Deepak Chawla',
              overs: '2.0',
              legal_balls: 12,
              maidens: 1,
              runs: 10,
              wickets: 1,
              economy: 5.0,
            },
          ],
          fall_of_wickets: [{ wicket_number: 1, batter: 'Rohan', score: 22, overs: '2.4' }],
        },
      ],
    });
    vi.mocked(aiService.fetchMatchInsights).mockResolvedValue({
      match_id: 'demo',
      score_line: 'MUM 64/2 (7.0 ov)',
      batting_momentum: 'High batting momentum',
      bowling_pressure: 'Batting side holding wickets in hand',
      required_rate_analysis: 'First innings pace is 9.14 runs per over.',
      partnership_impact: 'Current unbroken stand: 42 run(s) off 26 ball(s).',
      recent_trend: 'Last overs: Ov 7 (10/0w)',
      estimated_win_probability: {
        batting_team: 'MUM',
        batting_pct: 64,
        bowling_team: 'BLR',
        bowling_pct: 36,
        label: 'Estimated probability (not official odds)',
      },
      factors: ['Strong run rate'],
      disclaimer: 'Estimated from live match statistics only — not official betting odds.',
      source: 'FALLBACK',
      updated_at: '2026-12-23T09:00:00Z',
    });
    vi.mocked(aiService.fetchMatchSummary).mockResolvedValue({
      match_id: 'demo',
      mode: 'short',
      title: 'MUM vs BLR — Innings 1',
      summary: 'MUM are 64/2 after 7.0 overs.',
      score_line: 'MUM 64/2 (7.0 ov)',
      top_batters: [],
      best_bowlers: [],
      turning_points: [],
      source: 'FALLBACK',
      updated_at: '2026-12-23T09:00:00Z',
    });
    vi.mocked(aiService.fetchMatchCommentary).mockResolvedValue({
      match_id: 'demo',
      items: [],
      has_more: false,
    });
  });

  it('renders live backend match data and AI insights on the redesigned Home page', async () => {
    wrap(<HomePage />);
    const scores = await screen.findAllByText('64/2');
    expect(scores.length).toBeGreaterThanOrEqual(1);
    expect(await screen.findByText('High batting momentum')).toBeInTheDocument();
    expect(screen.getByText(/1 live match now/i)).toBeInTheDocument();
  });

  it('switches to Scorecard tab on Live Match Centre and renders real batting/bowling tables', async () => {
    const user = userEvent.setup();
    class StubWS {
      static OPEN = 1;
      static CONNECTING = 0;
      readyState = 1;
      onopen: (() => void) | null = null;
      onmessage: (() => void) | null = null;
      onerror: (() => void) | null = null;
      onclose: (() => void) | null = null;
      send() {}
      close() {}
    }
    vi.stubGlobal('WebSocket', StubWS);

    wrap(<LiveMatchCentrePage />, ['/live?matchId=demo']);
    expect(await screen.findByTestId('live-score')).toHaveTextContent('64/2');

    await user.click(screen.getByRole('tab', { name: /scorecard/i }));
    await waitFor(() => {
      expect(screen.getByText('Surya Nair')).toBeInTheDocument();
    });
    expect(screen.getByText('Deepak Chawla')).toBeInTheDocument();
    expect(screen.getByText('22-1')).toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  it('displays personalized prediction stats and leaderboard rank on Profile dashboard', async () => {
    setStoredToken('fan-jwt', true);
    vi.mocked(authService.fetchCurrentUser).mockResolvedValue({
      id: 'u1',
      name: 'Sonu',
      email: 'sonu@example.com',
      role: 'fan',
      is_active: true,
    });
    vi.mocked(predictionService.fetchMyPredictions).mockResolvedValue({
      predictions: [
        {
          id: 'p1',
          match_id: 'demo',
          user_id: 'u1',
          innings_number: 1,
          over_number: 2,
          predicted_bucket: '6-10',
          actual_runs: 8,
          points: 10,
          status: 'scored',
          created_at: '2026-12-23T09:00:00Z',
          updated_at: '2026-12-23T09:00:00Z',
        },
      ],
    });
    vi.mocked(predictionService.fetchLeaderboard).mockResolvedValue({
      total: 1,
      limit: 50,
      offset: 0,
      entries: [
        {
          rank: 1,
          user_id: 'u1',
          display_name: 'Sonu',
          total_points: 10,
          correct_predictions: 1,
          total_predictions: 1,
        },
      ],
    });

    wrap(<ProfilePage />, ['/profile']);
    expect(await screen.findByText(/welcome back, sonu/i)).toBeInTheDocument();
    expect(await screen.findByText('#1')).toBeInTheDocument();
    expect(screen.getByText('10')).toBeInTheDocument();
  });

  it('renders sticky Navbar search and live notifications dropdown cleanly', async () => {
    const user = userEvent.setup();
    wrap(<Navbar />);
    await user.click(screen.getByRole('button', { name: /live notifications/i }));
    expect(await screen.findByText(/MUM vs BLR/i)).toBeInTheDocument();
  });
});
