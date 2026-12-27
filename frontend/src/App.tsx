import { lazy, Suspense } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { AppShell } from '@/components/layout/AppShell';
import { Card, Skeleton, ToastProvider } from '@/components/ui';
import { AuthProvider } from '@/context/AuthContext';

// Route-level code splitting for faster initial load and smaller chunks.
const HomePage = lazy(() => import('@/pages/HomePage').then((m) => ({ default: m.HomePage })));
const MatchesPage = lazy(() => import('@/pages/MatchesPage').then((m) => ({ default: m.MatchesPage })));
const LiveMatchCentrePage = lazy(() =>
  import('@/pages/LiveMatchCentrePage').then((m) => ({ default: m.LiveMatchCentrePage })),
);
const PredictionsPage = lazy(() =>
  import('@/pages/PredictionsPage').then((m) => ({ default: m.PredictionsPage })),
);
const LeaderboardPage = lazy(() =>
  import('@/pages/LeaderboardPage').then((m) => ({ default: m.LeaderboardPage })),
);
const FanChatPage = lazy(() => import('@/pages/FanChatPage').then((m) => ({ default: m.FanChatPage })));
const AskTheMatchPage = lazy(() =>
  import('@/pages/AskTheMatchPage').then((m) => ({ default: m.AskTheMatchPage })),
);
const LoginPage = lazy(() => import('@/pages/LoginPage').then((m) => ({ default: m.LoginPage })));
const SignupPage = lazy(() => import('@/pages/SignupPage').then((m) => ({ default: m.SignupPage })));
const ProfilePage = lazy(() => import('@/pages/ProfilePage').then((m) => ({ default: m.ProfilePage })));
const NotFoundPage = lazy(() => import('@/pages/NotFoundPage').then((m) => ({ default: m.NotFoundPage })));

const AdminLayout = lazy(() =>
  import('@/components/admin/AdminLayout').then((m) => ({ default: m.AdminLayout })),
);
const AdminDashboardPage = lazy(() =>
  import('@/pages/admin/AdminDashboardPage').then((m) => ({ default: m.AdminDashboardPage })),
);
const AdminMatchesPage = lazy(() =>
  import('@/pages/admin/AdminMatchesPage').then((m) => ({ default: m.AdminMatchesPage })),
);
const AdminLiveControlPage = lazy(() =>
  import('@/pages/admin/AdminLiveControlPage').then((m) => ({ default: m.AdminLiveControlPage })),
);
const AdminUsersPage = lazy(() =>
  import('@/pages/admin/AdminUsersPage').then((m) => ({ default: m.AdminUsersPage })),
);
const AdminPredictionsPage = lazy(() =>
  import('@/pages/admin/AdminPredictionsPage').then((m) => ({ default: m.AdminPredictionsPage })),
);
const AdminModerationPage = lazy(() =>
  import('@/pages/admin/AdminModerationPage').then((m) => ({ default: m.AdminModerationPage })),
);
const AdminAnalyticsPage = lazy(() =>
  import('@/pages/admin/AdminAnalyticsPage').then((m) => ({ default: m.AdminAnalyticsPage })),
);
const AdminSettingsPage = lazy(() =>
  import('@/pages/admin/AdminSettingsPage').then((m) => ({ default: m.AdminSettingsPage })),
);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

function RouteFallback() {
  return (
    <Card className="space-y-4 p-6 sm:p-8" aria-busy="true" aria-label="Loading page">
      <Skeleton className="h-6 w-40" rounded="full" />
      <Skeleton className="h-10 w-72" rounded="md" />
      <Skeleton className="h-36 w-full" rounded="md" />
    </Card>
  );
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <ToastProvider>
          <BrowserRouter>
            <Suspense fallback={<RouteFallback />}>
              <Routes>
                <Route element={<AppShell />}>
                  <Route index element={<HomePage />} />
                  <Route path="matches" element={<MatchesPage />} />
                  <Route path="live" element={<LiveMatchCentrePage />} />
                  <Route path="predictions" element={<PredictionsPage />} />
                  <Route path="leaderboard" element={<LeaderboardPage />} />
                  <Route path="chat" element={<FanChatPage />} />
                  <Route path="ask-match" element={<AskTheMatchPage />} />
                  <Route path="login" element={<LoginPage />} />
                  <Route path="signup" element={<SignupPage />} />
                  <Route
                    path="profile"
                    element={
                      <ProtectedRoute>
                        <ProfilePage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="admin"
                    element={
                      <ProtectedRoute allowedRoles={['admin']}>
                        <AdminLayout />
                      </ProtectedRoute>
                    }
                  >
                    <Route index element={<AdminDashboardPage />} />
                    <Route path="matches" element={<AdminMatchesPage />} />
                    <Route path="live" element={<AdminLiveControlPage />} />
                    <Route path="users" element={<AdminUsersPage />} />
                    <Route path="predictions" element={<AdminPredictionsPage />} />
                    <Route path="moderation" element={<AdminModerationPage />} />
                    <Route path="analytics" element={<AdminAnalyticsPage />} />
                    <Route path="settings" element={<AdminSettingsPage />} />
                  </Route>
                  <Route path="*" element={<NotFoundPage />} />
                </Route>
              </Routes>
            </Suspense>
          </BrowserRouter>
        </ToastProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
}

export default App;
