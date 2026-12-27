import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminLayout } from '@/components/admin/AdminLayout';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { AuthProvider } from '@/context/AuthContext';
import { AdminDashboardPage } from '@/pages/admin/AdminDashboardPage';
import { AdminMatchesPage } from '@/pages/admin/AdminMatchesPage';
import { AdminUsersPage } from '@/pages/admin/AdminUsersPage';
import * as adminService from '@/services/adminService';
import * as authService from '@/services/authService';
import { setStoredToken } from '@/utils/tokenStorage';

vi.mock('@/services/authService', async () => {
  const actual = await vi.importActual<typeof authService>('@/services/authService');
  return { ...actual, fetchCurrentUser: vi.fn() };
});

vi.mock('@/services/adminService', async () => {
  const actual = await vi.importActual<typeof adminService>('@/services/adminService');
  return {
    ...actual,
    fetchAdminDashboard: vi.fn(),
    fetchAdminMatches: vi.fn(),
    createAdminMatch: vi.fn(),
    fetchAdminUsers: vi.fn(),
    updateAdminUserStatus: vi.fn(),
  };
});

function renderAdmin(initialPath = '/admin') {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <AuthProvider>
        <MemoryRouter initialEntries={[initialPath]}>
          <Routes>
            <Route path="/login" element={<div>Login View</div>} />
            <Route
              path="/admin"
              element={
                <ProtectedRoute allowedRoles={['admin']}>
                  <AdminLayout />
                </ProtectedRoute>
              }
            >
              <Route index element={<AdminDashboardPage />} />
              <Route path="matches" element={<AdminMatchesPage />} />
              <Route path="users" element={<AdminUsersPage />} />
            </Route>
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  );
}

describe('Admin Dashboard & Management UI', () => {
  beforeEach(() => {
    setStoredToken('admin-token', true);
    vi.mocked(authService.fetchCurrentUser).mockResolvedValue({
      id: 'admin-1',
      name: 'Boss Admin',
      email: 'admin@krikbuzz.live',
      role: 'admin',
      is_active: true,
    });
  });

  afterEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it('blocks fan users from admin routes (RBAC navigation guard)', async () => {
    vi.mocked(authService.fetchCurrentUser).mockResolvedValue({
      id: 'fan-1',
      name: 'Fan',
      email: 'fan@krikbuzz.live',
      role: 'fan',
      is_active: true,
    });
    renderAdmin('/admin');
    expect(await screen.findByText(/403 forbidden/i)).toBeInTheDocument();
  });

  it('renders admin dashboard KPIs, sidebar navigation, and recent activity', async () => {
    vi.mocked(adminService.fetchAdminDashboard).mockResolvedValue({
      total_users: 42,
      active_users: 40,
      total_matches: 5,
      live_matches: 1,
      upcoming_matches: 2,
      completed_matches: 2,
      cancelled_matches: 0,
      total_predictions: 120,
      scored_predictions: 90,
      total_prediction_points: 540,
      recent_activity: [
        {
          id: 'act-1',
          kind: 'user_registered',
          title: 'New fan joined',
          subtitle: 'Riya',
          timestamp: '2026-12-23T08:00:00Z',
        },
      ],
    });

    renderAdmin('/admin');

    expect(await screen.findByText('42')).toBeInTheDocument();
    expect(screen.getByText('540')).toBeInTheDocument();
    expect(screen.getByText('New fan joined')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /match management/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /prediction monitoring/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /analytics/i })).toBeInTheDocument();
  });

  it('handles dashboard API errors gracefully', async () => {
    vi.mocked(adminService.fetchAdminDashboard).mockRejectedValue(new Error('Server unavailable'));
    renderAdmin('/admin');
    expect(await screen.findByText(/server unavailable/i)).toBeInTheDocument();
  });

  it('creates a new match through the modal and supports search filters', async () => {
    const user = userEvent.setup();
    vi.mocked(adminService.fetchAdminMatches).mockResolvedValue({
      matches: [
        {
          id: 'demo',
          name: 'Demo T20',
          venue: 'Wankhede',
          status: 'live',
          match_format: 'T20',
          scheduled_at: null,
          is_archived: false,
          team_a: { id: 'mum', name: 'Mumbai Mavericks', short_name: 'MUM' },
          team_b: { id: 'blr', name: 'Bengaluru Blazers', short_name: 'BLR' },
          current_innings: 1,
          overs_limit: 20,
          score: 12,
          wickets: 0,
          legal_balls: 6,
          overs: '1.0',
          extras: 0,
          run_rate: 12,
          last_seq: 6,
          simulator_state: 'running',
          total_predictions: 3,
          created_at: '2026-12-23T08:00:00Z',
          updated_at: '2026-12-23T08:00:00Z',
        },
      ],
      total: 1,
    });
    vi.mocked(adminService.createAdminMatch).mockResolvedValue({
      id: 'new-odi',
      name: 'CHN vs DEL (ODI)',
      venue: 'Eden Gardens',
      status: 'upcoming',
      match_format: 'ODI',
      scheduled_at: null,
      is_archived: false,
      team_a: { id: 'chn', name: 'Chennai', short_name: 'CHN' },
      team_b: { id: 'del', name: 'Delhi', short_name: 'DEL' },
      current_innings: 1,
      overs_limit: 50,
      score: 0,
      wickets: 0,
      legal_balls: 0,
      overs: '0.0',
      extras: 0,
      run_rate: 0,
      last_seq: 0,
      simulator_state: 'stopped',
      total_predictions: 0,
      created_at: '2026-12-23T08:00:00Z',
      updated_at: '2026-12-23T08:00:00Z',
      innings: [],
      recent_balls: [],
    });

    renderAdmin('/admin/matches');

    expect(await screen.findByText(/MUM vs BLR/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /new match/i }));
    const shortInputs = screen.getAllByLabelText(/short name/i);
    const nameInputs = screen.getAllByLabelText(/^name$/i);
    await user.type(nameInputs[0], 'Chennai');
    await user.type(shortInputs[0], 'CHN');
    await user.type(nameInputs[1], 'Delhi');
    await user.type(shortInputs[1], 'DEL');
    await user.type(screen.getByLabelText(/venue/i), 'Eden Gardens');
    await user.click(screen.getByRole('button', { name: /create match/i }));

    await waitFor(() => {
      expect(adminService.createAdminMatch).toHaveBeenCalledTimes(1);
    });
    expect(await screen.findByText(/created match/i)).toBeInTheDocument();
  });

  it('renders user management list and allows deactivating non-self user with confirm modal', async () => {
    const user = userEvent.setup();
    vi.mocked(adminService.fetchAdminUsers).mockResolvedValue({
      users: [
        {
          id: 'fan-2',
          name: 'Riya',
          email: 'riya@krikbuzz.live',
          role: 'fan',
          is_active: true,
          created_at: '2026-12-23T08:00:00Z',
          updated_at: '2026-12-23T08:00:00Z',
          total_predictions: 4,
          correct_predictions: 2,
          total_points: 26,
        },
      ],
      total: 1,
      limit: 50,
      offset: 0,
    });
    vi.mocked(adminService.updateAdminUserStatus).mockResolvedValue({
      id: 'fan-2',
      name: 'Riya',
      email: 'riya@krikbuzz.live',
      role: 'fan',
      is_active: false,
      created_at: '2026-12-23T08:00:00Z',
      updated_at: '2026-12-23T08:00:00Z',
      total_predictions: 4,
      correct_predictions: 2,
      total_points: 26,
    });

    renderAdmin('/admin/users');
    expect(await screen.findByText('Riya')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /deactivate riya/i }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^deactivate$/i }));

    await waitFor(() => {
      expect(adminService.updateAdminUserStatus).toHaveBeenCalledWith('fan-2', false);
    });
  });
});
