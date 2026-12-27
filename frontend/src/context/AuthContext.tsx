import {
  createContext,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { onUnauthorized } from '@/services/apiClient';
import {
  fetchCurrentUser,
  loginRequest,
  logoutRequest,
  signupRequest,
} from '@/services/authService';
import type {
  AuthResponse,
  AuthState,
  AuthUser,
  LoginPayload,
  SignupPayload,
  UserRole,
} from '@/types/auth';
import {
  clearStoredToken,
  getStoredToken,
  setStoredToken,
} from '@/utils/tokenStorage';

export interface AuthContextValue extends AuthState {
  login: (payload: LoginPayload, rememberMe?: boolean) => Promise<AuthResponse>;
  signup: (payload: SignupPayload) => Promise<AuthResponse>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<AuthUser | null>;
  hasRole: (...roles: UserRole[]) => boolean;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

interface AuthProviderProps {
  children: ReactNode;
}

export function AuthProvider({ children }: AuthProviderProps) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [token, setToken] = useState<string | null>(() => getStoredToken());
  const [isLoading, setIsLoading] = useState<boolean>(() => Boolean(getStoredToken()));

  const clearSession = useCallback(() => {
    clearStoredToken();
    setToken(null);
    setUser(null);
  }, []);

  const refreshUser = useCallback(async (): Promise<AuthUser | null> => {
    const activeToken = getStoredToken();
    if (!activeToken) {
      clearSession();
      return null;
    }

    try {
      const profile = await fetchCurrentUser();
      setToken(activeToken);
      setUser(profile);
      return profile;
    } catch {
      clearSession();
      return null;
    }
  }, [clearSession]);

  // Restore session on initial mount if a stored token exists.
  useEffect(() => {
    let active = true;
    const storedToken = getStoredToken();

    if (!storedToken) {
      setIsLoading(false);
      return;
    }

    fetchCurrentUser()
      .then((profile) => {
        if (!active) return;
        setToken(storedToken);
        setUser(profile);
      })
      .catch(() => {
        if (!active) return;
        clearSession();
      })
      .finally(() => {
        if (!active) return;
        setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [clearSession]);

  // Clear local state automatically when any protected request returns 401.
  useEffect(() => {
    return onUnauthorized(() => {
      setToken(null);
      setUser(null);
    });
  }, []);

  const login = useCallback(
    async (payload: LoginPayload, rememberMe = true): Promise<AuthResponse> => {
      const data = await loginRequest(payload);
      setStoredToken(data.token, rememberMe);
      setToken(data.token);
      setUser(data.user);
      return data;
    },
    [],
  );

  const signup = useCallback(async (payload: SignupPayload): Promise<AuthResponse> => {
    const data = await signupRequest(payload);
    setStoredToken(data.token, true);
    setToken(data.token);
    setUser(data.user);
    return data;
  }, []);

  const logout = useCallback(async (): Promise<void> => {
    try {
      if (getStoredToken()) {
        await logoutRequest();
      }
    } catch {
      // Still clear client session even if token already expired or server is unreachable.
    } finally {
      clearSession();
    }
  }, [clearSession]);

  const hasRole = useCallback(
    (...roles: UserRole[]): boolean => {
      if (!user) return false;
      return roles.includes(user.role);
    },
    [user],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      token,
      isAuthenticated: Boolean(user && token),
      isLoading,
      login,
      signup,
      logout,
      refreshUser,
      hasRole,
    }),
    [user, token, isLoading, login, signup, logout, refreshUser, hasRole],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
