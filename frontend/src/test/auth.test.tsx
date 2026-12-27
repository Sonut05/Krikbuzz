import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { AuthProvider } from '@/context/AuthContext';
import { AdminPage } from '@/pages/AdminPage';
import { LoginPage } from '@/pages/LoginPage';
import { ProfilePage } from '@/pages/ProfilePage';
import { SignupPage } from '@/pages/SignupPage';
import * as authService from '@/services/authService';
import { getStoredToken, setStoredToken } from '@/utils/tokenStorage';

vi.mock('@/services/authService', async () => {
  const actual = await vi.importActual<typeof authService>('@/services/authService');
  return {
    ...actual,
    signupRequest: vi.fn(),
    loginRequest: vi.fn(),
    fetchCurrentUser: vi.fn(),
    logoutRequest: vi.fn(),
    fetchAdminStatus: vi.fn(),
  };
});

function renderWithAuth(initialEntry: string) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <AuthProvider>
        <MemoryRouter initialEntries={[initialEntry]}>
          <Routes>
            <Route path="/" element={<div>Home View</div>} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/signup" element={<SignupPage />} />
            <Route
              path="/profile"
              element={
                <ProtectedRoute>
                  <ProfilePage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin"
              element={
                <ProtectedRoute allowedRoles={['admin']}>
                  <AdminPage />
                </ProtectedRoute>
              }
            />
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>,
  );
}

describe('Authentication UI & Protected Routes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    sessionStorage.clear();
  });

  it('validates signup form inputs inline before calling API', async () => {
    const user = userEvent.setup();
    renderWithAuth('/signup');

    await user.click(screen.getByRole('button', { name: /sign up/i }));

    expect(await screen.findByText(/full name is required/i)).toBeInTheDocument();
    expect(screen.getByText(/email address is required/i)).toBeInTheDocument();
    expect(screen.getByText(/password is required/i)).toBeInTheDocument();
    expect(screen.getByText(/accept the terms/i)).toBeInTheDocument();
    expect(authService.signupRequest).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText(/full name/i), 'Sonu');
    await user.type(screen.getByLabelText(/email address/i), 'bad-email');
    await user.type(screen.getByLabelText(/^password$/i), 'weak');
    await user.type(screen.getByLabelText(/^confirm password$/i), 'different');
    await user.click(screen.getByRole('button', { name: /sign up/i }));

    expect(await screen.findByText(/enter a valid email/i)).toBeInTheDocument();
    expect(screen.getByText(/at least 8 characters/i)).toBeInTheDocument();
    expect(screen.getByText(/passwords do not match/i)).toBeInTheDocument();
  });

  it('validates login form and signs user in with auth context state', async () => {
    const user = userEvent.setup();
    vi.mocked(authService.loginRequest).mockResolvedValueOnce({
      token: 'jwt-fan-token',
      user: {
        id: '11111111-1111-1111-1111-111111111111',
        name: 'Sonu',
        email: 'sonu@example.com',
        role: 'fan',
      },
    });

    renderWithAuth('/login');

    await user.click(screen.getByRole('button', { name: /^login$/i }));
    expect(await screen.findByText(/email address is required/i)).toBeInTheDocument();
    expect(screen.getByText(/password is required/i)).toBeInTheDocument();

    await user.type(screen.getByLabelText(/email address/i), 'SONU@example.com');
    await user.type(screen.getByLabelText(/^password$/i), 'SecurePassword123');
    await user.click(screen.getByRole('button', { name: /^login$/i }));

    await waitFor(() => {
      expect(authService.loginRequest).toHaveBeenCalledWith({
        email: 'sonu@example.com',
        password: 'SecurePassword123',
      });
    });

    expect(await screen.findByText('Sonu')).toBeInTheDocument();
    expect(getStoredToken()).toBe('jwt-fan-token');
  });

  it('redirects unauthenticated visitors from protected routes to login', async () => {
    renderWithAuth('/profile');
    expect(await screen.findByRole('heading', { name: /welcome back/i })).toBeInTheDocument();
  });

  it('restores session, blocks fan from admin route, and logs out cleanly', async () => {
    const user = userEvent.setup();
    setStoredToken('existing-fan-token', true);
    vi.mocked(authService.fetchCurrentUser).mockResolvedValue({
      id: '22222222-2222-2222-2222-222222222222',
      name: 'Fan User',
      email: 'fan@krikbuzz.live',
      role: 'fan',
      is_active: true,
    });
    vi.mocked(authService.logoutRequest).mockResolvedValue({
      status: 'ok',
      message: 'Logged out successfully.',
    });

    renderWithAuth('/admin');
    expect(await screen.findByText(/403 forbidden/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /view profile/i }));
    expect(await screen.findByText('Fan User')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /logout/i }));
    await waitFor(() => {
      expect(authService.logoutRequest).toHaveBeenCalledTimes(1);
    });
    expect(getStoredToken()).toBeNull();
    expect(await screen.findByRole('heading', { name: /welcome back/i })).toBeInTheDocument();
  });

  it('allows admin user into admin route and verifies backend status', async () => {
    setStoredToken('existing-admin-token', true);
    vi.mocked(authService.fetchCurrentUser).mockResolvedValue({
      id: '33333333-3333-3333-3333-333333333333',
      name: 'Admin User',
      email: 'admin@krikbuzz.live',
      role: 'admin',
      is_active: true,
    });
    vi.mocked(authService.fetchAdminStatus).mockResolvedValue({
      status: 'ok',
      role: 'admin',
      scope: 'admin',
      message: 'Admin access verified.',
    });

    renderWithAuth('/admin');
    expect(await screen.findByText(/admin access verified/i)).toBeInTheDocument();
  });

  it('clears invalid stored session when /api/auth/me rejects on restore', async () => {
    setStoredToken('expired-token', true);
    vi.mocked(authService.fetchCurrentUser).mockRejectedValueOnce(new Error('Expired'));

    renderWithAuth('/profile');

    expect(await screen.findByRole('heading', { name: /welcome back/i })).toBeInTheDocument();
    expect(getStoredToken()).toBeNull();
  });
});
