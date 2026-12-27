import apiClient from '@/services/apiClient';
import type { HealthResponse } from '@/types/api';

export async function fetchHealthStatus(): Promise<HealthResponse> {
  const { data } = await apiClient.get<HealthResponse>('/health');
  return data;
}
