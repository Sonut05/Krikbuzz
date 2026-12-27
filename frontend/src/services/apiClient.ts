import axios, { AxiosError, type AxiosInstance } from 'axios';
import type { ApiErrorPayload } from '@/types/api';
import { clearStoredToken, getStoredToken } from '@/utils/tokenStorage';

const baseURL = import.meta.env.VITE_API_BASE_URL || '/api';

type UnauthorizedListener = () => void;

const unauthorizedListeners = new Set<UnauthorizedListener>();

export function onUnauthorized(listener: UnauthorizedListener): () => void {
  unauthorizedListeners.add(listener);
  return () => {
    unauthorizedListeners.delete(listener);
  };
}

function notifyUnauthorized(): void {
  clearStoredToken();
  unauthorizedListeners.forEach((listener) => listener());
}

export class ApiClientError extends Error {
  status?: number;
  code?: string;

  constructor(message: string, status?: number, code?: string) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
  }
}

export const apiClient: AxiosInstance = axios.create({
  baseURL,
  timeout: 12_000,
  headers: {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  },
});

apiClient.interceptors.request.use((config) => {
  const token = getStoredToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  (error: AxiosError<ApiErrorPayload>) => {
    const status = error.response?.status;
    const requestUrl = error.config?.url ?? '';
    const isAuthAttempt =
      requestUrl.includes('/auth/login') || requestUrl.includes('/auth/signup');

    if (status === 401 && !isAuthAttempt && getStoredToken()) {
      notifyUnauthorized();
    }

    const payload = error.response?.data?.error;
    if (payload?.message) {
      return Promise.reject(new ApiClientError(payload.message, status, payload.code));
    }
    return Promise.reject(
      new ApiClientError(error.message || 'Request failed. Please try again.', status),
    );
  },
);

export default apiClient;
