import apiClient from '@/services/apiClient';
import type {
  AuthResponse,
  AuthUser,
  LoginPayload,
  LogoutResponse,
  SignupPayload,
} from '@/types/auth';

export interface AdminStatusResponse {
  status: string;
  role: string;
  scope: string;
  message: string;
}

export async function signupRequest(payload: SignupPayload): Promise<AuthResponse> {
  const { data } = await apiClient.post<AuthResponse>('/auth/signup', payload);
  return data;
}

export async function loginRequest(payload: LoginPayload): Promise<AuthResponse> {
  const { data } = await apiClient.post<AuthResponse>('/auth/login', payload);
  return data;
}

export async function fetchCurrentUser(): Promise<AuthUser> {
  const { data } = await apiClient.get<AuthUser>('/auth/me');
  return data;
}

export async function logoutRequest(): Promise<LogoutResponse> {
  const { data } = await apiClient.post<LogoutResponse>('/auth/logout');
  return data;
}

export async function fetchAdminStatus(): Promise<AdminStatusResponse> {
  const { data } = await apiClient.get<AdminStatusResponse>('/admin/status');
  return data;
}
