import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MatchChatPanel } from '@/components/chat/MatchChatPanel';
import { AuthProvider } from '@/context/AuthContext';
import { AdminModerationPage } from '@/pages/admin/AdminModerationPage';
import * as authService from '@/services/authService';
import * as chatService from '@/services/chatService';
import { setStoredToken } from '@/utils/tokenStorage';

vi.mock('@/services/authService', async () => {
  const actual = await vi.importActual<typeof authService>('@/services/authService');
  return { ...actual, fetchCurrentUser: vi.fn() };
});

vi.mock('@/services/chatService', async () => {
  const actual = await vi.importActual<typeof chatService>('@/services/chatService');
  return {
    ...actual,
    fetchChatHistory: vi.fn(),
    fetchModerationOverview: vi.fn(),
    reviewChatReport: vi.fn(),
  };
});

class MockChatWS {
  static OPEN = 1;
  static CONNECTING = 0;
  static CLOSED = 3;
  static instances: MockChatWS[] = [];
  readyState = MockChatWS.CONNECTING;
  sent: string[] = [];
  onopen: ((e: Event) => void) | null = null;
  onmessage: ((e: MessageEvent) => void) | null = null;
  onclose: ((e: CloseEvent) => void) | null = null;

  constructor(_url: string) {
    MockChatWS.instances.push(this);
  }
  send(data: string) {
    this.sent.push(data);
  }
  close() {
    this.readyState = MockChatWS.CLOSED;
  }
  emitOpen() {
    this.readyState = MockChatWS.OPEN;
    this.onopen?.(new Event('open'));
  }
  emitJson(obj: unknown) {
    this.onmessage?.(new MessageEvent('message', { data: JSON.stringify(obj) }));
  }
}

function wrap(ui: React.ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <AuthProvider>
        <MemoryRouter>{ui}</MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  );
}

describe('Phase 7 Fan Chat & Admin Moderation UI', () => {
  beforeEach(() => {
    MockChatWS.instances = [];
    vi.stubGlobal('WebSocket', MockChatWS);
    setStoredToken('fan-jwt', true);
    vi.mocked(authService.fetchCurrentUser).mockResolvedValue({
      id: 'u1',
      name: 'Sonu',
      email: 'sonu@example.com',
      role: 'fan',
      is_active: true,
    });
    vi.mocked(chatService.fetchChatHistory).mockResolvedValue({
      match_id: 'demo',
      room_id: 'r1',
      messages: [
        {
          id: 'm1',
          room_id: 'r1',
          match_id: 'demo',
          seq: 1,
          user: { id: 'u2', name: 'Riya', role: 'fan' },
          content: 'What a cover drive!',
          moderation_status: 'APPROVED',
          is_deleted: false,
          reactions: [],
          created_at: '2026-12-23T08:00:00Z',
        },
      ],
      has_more: false,
      oldest_seq: 1,
      newest_seq: 1,
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
    localStorage.clear();
  });

  it('loads chat history, sends message over WS, displays warnings and online count', async () => {
    const user = userEvent.setup();
    wrap(<MatchChatPanel matchId="demo" />);

    expect(await screen.findByText('What a cover drive!')).toBeInTheDocument();
    await waitFor(() => expect(MockChatWS.instances).toHaveLength(1));

    const ws = MockChatWS.instances[0];
    act(() => {
      ws.emitOpen();
      ws.emitJson({ type: 'ONLINE_COUNT', match_id: 'demo', count: 5 });
    });
    expect(screen.getByTestId('chat-online-count')).toHaveTextContent('5');

    await user.type(screen.getByPlaceholderText(/share your take/i), 'Boom! Six runs!');
    await user.click(screen.getByRole('button', { name: /send/i }));

    expect(ws.sent.some((s) => s.includes('Boom! Six runs!'))).toBe(true);

    act(() => {
      ws.emitJson({ type: 'MODERATION_WARNING', message: 'Keep it friendly!' });
    });
    expect(await screen.findByText(/keep it friendly/i)).toBeInTheDocument();
  });

  it('renders admin moderation dashboard and processes report actions', async () => {
    const user = userEvent.setup();
    vi.mocked(chatService.fetchModerationOverview).mockResolvedValue({
      summary: {
        total_messages: 10,
        total_reports: 1,
        pending_reports: 1,
        blocked_messages: 2,
        flagged_messages: 0,
        active_muted_users: 0,
        recent_actions_count: 1,
      },
      reports: [
        {
          id: 'rep-1',
          message_id: 'm1',
          match_id: 'demo',
          message_content: 'Rude comment',
          message_deleted: false,
          message_moderation_status: 'APPROVED',
          author_id: 'u2',
          author_name: 'Riya',
          reporter_id: 'u3',
          reporter_name: 'Bob',
          category: 'Harassment',
          details: 'Mean message',
          status: 'PENDING',
          reviewed_by_id: null,
          resolution_note: null,
          created_at: '2026-12-23T08:00:00Z',
          updated_at: '2026-12-23T08:00:00Z',
        },
      ],
      flagged_messages: [],
      active_restrictions: [],
      recent_logs: [],
    });
    vi.mocked(chatService.reviewChatReport).mockResolvedValue({
      id: 'rep-1',
      message_id: 'm1',
      match_id: 'demo',
      message_content: 'Rude comment',
      message_deleted: true,
      message_moderation_status: 'BLOCKED',
      author_id: 'u2',
      author_name: 'Riya',
      reporter_id: 'u3',
      reporter_name: 'Bob',
      category: 'Harassment',
      details: 'Mean message',
      status: 'ACTIONED',
      reviewed_by_id: 'admin-1',
      resolution_note: 'Reviewed',
      created_at: '2026-12-23T08:00:00Z',
      updated_at: '2026-12-23T08:01:00Z',
    });

    wrap(<AdminModerationPage />);
    expect(await screen.findByText('Rude comment')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /delete & mute/i }));
    await waitFor(() => {
      expect(chatService.reviewChatReport).toHaveBeenCalledWith('rep-1', { action: 'MUTE_USER' });
    });
  });
});
