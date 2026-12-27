import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LiveCommentaryFeed } from '@/components/match/LiveCommentaryFeed';
import { AuthProvider } from '@/context/AuthContext';
import { AskTheMatchPage } from '@/pages/AskTheMatchPage';
import * as aiService from '@/services/aiService';
import * as authService from '@/services/authService';
import * as matchService from '@/services/matchService';
import { clearStoredToken, setStoredToken } from '@/utils/tokenStorage';

vi.mock('@/services/authService', async () => {
  const actual = await vi.importActual<typeof authService>('@/services/authService');
  return { ...actual, fetchCurrentUser: vi.fn() };
});

vi.mock('@/services/matchService', async () => {
  const actual = await vi.importActual<typeof matchService>('@/services/matchService');
  return { ...actual, fetchMatches: vi.fn() };
});

vi.mock('@/services/aiService', async () => {
  const actual = await vi.importActual<typeof aiService>('@/services/aiService');
  return {
    ...actual,
    fetchMatchCommentary: vi.fn(),
    fetchAiConversations: vi.fn(),
    fetchAiConversationDetail: vi.fn(),
    postAskMatch: vi.fn(),
    deleteAiConversation: vi.fn(),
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

describe('Phase 8 AI Commentary & Ask the Match UI', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearStoredToken();
    vi.mocked(matchService.fetchMatches).mockResolvedValue([
      {
        id: 'demo',
        name: 'Mumbai vs Bengaluru Demo',
        venue: 'Wankhede',
        status: 'live',
        team_a: { id: 'mum', name: 'Mumbai', short_name: 'MUM' },
        team_b: { id: 'blr', name: 'Bengaluru', short_name: 'BLR' },
        current_innings: 1,
        score: 54,
        wickets: 2,
        legal_balls: 36,
        overs: '6.0',
        extras: 3,
        run_rate: 9.0,
        overs_limit: 20,
        last_seq: 36,
        updated_at: '2026-01-01T00:00:00Z',
      },
    ]);
    vi.mocked(aiService.fetchMatchCommentary).mockImplementation(async (_matchId, filter) => {
      const all = [
        {
          id: 'c1',
          match_id: 'demo',
          innings_id: 1,
          ball_sequence: 1,
          commentary_text: 'Dot ball to open the over.',
          commentary_type: 'fallback',
          event_type: 'dot',
          source: 'FALLBACK',
          over_number: 0,
          ball_number: 1,
          batter: 'Rohit',
          bowler: 'Siraj',
          score_snapshot: '0/0 (0.1)',
          is_important: false,
          created_at: '2026-01-01T00:00:01Z',
        },
        {
          id: 'c2',
          match_id: 'demo',
          innings_id: 1,
          ball_sequence: 2,
          commentary_text: 'Towering SIX into the stands!',
          commentary_type: 'ai',
          event_type: 'six',
          source: 'GEMINI',
          over_number: 0,
          ball_number: 2,
          batter: 'Rohit',
          bowler: 'Siraj',
          score_snapshot: '6/0 (0.2)',
          is_important: true,
          created_at: '2026-01-01T00:00:04Z',
        },
      ];
      const items =
        filter === 'ai'
          ? all.filter((i) => i.commentary_type === 'ai')
          : filter === 'important'
            ? all.filter((i) => i.is_important)
            : all;
      return { match_id: 'demo', items, has_more: false };
    });
  });

  it('renders commentary feed tabs and merges live WebSocket commentary items', async () => {
    const user = userEvent.setup();
    wrap(
      <LiveCommentaryFeed
        matchId="demo"
        liveItems={[
          {
            id: 'c3',
            match_id: 'demo',
            innings_id: 1,
            ball_sequence: 3,
            commentary_text: 'FOUR through extra cover!',
            commentary_type: 'ai',
            event_type: 'four',
            source: 'GEMINI',
            over_number: 0,
            ball_number: 3,
            batter: 'Rohit',
            bowler: 'Siraj',
            score_snapshot: '10/0 (0.3)',
            is_important: true,
            created_at: '2026-01-01T00:00:07Z',
          },
        ]}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId('commentary-latest')).toHaveTextContent('FOUR through extra cover!');
    });
    expect(await screen.findByText('Dot ball to open the over.')).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: /ai commentary/i }));
    await waitFor(() => {
      expect(aiService.fetchMatchCommentary).toHaveBeenCalledWith('demo', 'ai', 40);
    });
    await waitFor(() => {
      expect(screen.queryByText('Dot ball to open the over.')).not.toBeInTheDocument();
    });
  });

  it('prompts unauthenticated users to log in on Ask the Match', async () => {
    wrap(<AskTheMatchPage />, ['/ask-match']);
    await waitFor(() => {
      expect(screen.getByText(/sign in to ask the match/i)).toBeInTheDocument();
    });
  });

  it('sends a quick prompt, supports follow-up, and clears conversation when authenticated', async () => {
    const user = userEvent.setup();
    setStoredToken('fan-jwt', true);
    vi.mocked(authService.fetchCurrentUser).mockResolvedValue({
      id: 'u1',
      name: 'Sonu',
      email: 'sonu@example.com',
      role: 'fan',
      is_active: true,
    });
    vi.mocked(aiService.fetchAiConversations).mockResolvedValue([]);
    vi.mocked(aiService.postAskMatch)
      .mockResolvedValueOnce({
        conversation_id: 'conv-1',
        match_id: 'demo',
        answer: 'Current run rate is 9.00.',
        source: 'FALLBACK',
        is_estimate: false,
        messages: [
          {
            id: 'm1',
            role: 'user',
            message: 'Explain the current match situation.',
            created_at: '2026-01-01T00:00:00Z',
          },
          {
            id: 'm2',
            role: 'assistant',
            message: 'Current run rate is 9.00.',
            created_at: '2026-01-01T00:00:01Z',
          },
        ],
      })
      .mockResolvedValueOnce({
        conversation_id: 'conv-1',
        match_id: 'demo',
        answer: 'Estimated 60% vs 40% based on live stats.',
        source: 'GEMINI',
        is_estimate: true,
        messages: [
          {
            id: 'm1',
            role: 'user',
            message: 'Explain the current match situation.',
            created_at: '2026-01-01T00:00:00Z',
          },
          {
            id: 'm2',
            role: 'assistant',
            message: 'Current run rate is 9.00.',
            created_at: '2026-01-01T00:00:01Z',
          },
          {
            id: 'm3',
            role: 'user',
            message: 'Who is likely to win?',
            created_at: '2026-01-01T00:00:02Z',
          },
          {
            id: 'm4',
            role: 'assistant',
            message: 'Estimated 60% vs 40% based on live stats.',
            created_at: '2026-01-01T00:00:03Z',
          },
        ],
      });
    vi.mocked(aiService.deleteAiConversation).mockResolvedValue({
      status: 'ok',
      deleted_id: 'conv-1',
    });

    wrap(<AskTheMatchPage />, ['/ask-match?matchId=demo']);

    const promptButtons = await screen.findAllByRole('button', {
      name: /explain the current match situation/i,
    });
    await user.click(promptButtons[0]);

    await waitFor(() => {
      expect(screen.getByText('Current run rate is 9.00.')).toBeInTheDocument();
    });

    await user.type(
      screen.getByPlaceholderText(/ask about run rate/i),
      'Who is likely to win?',
    );
    await user.click(screen.getByRole('button', { name: /^ask$/i }));

    await waitFor(() => {
      expect(screen.getByText('Estimated 60% vs 40% based on live stats.')).toBeInTheDocument();
    });
    expect(screen.getByText('Estimate')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /clear/i }));
    await waitFor(() => {
      expect(aiService.deleteAiConversation).toHaveBeenCalledWith('demo', 'conv-1');
    });
  });
});
