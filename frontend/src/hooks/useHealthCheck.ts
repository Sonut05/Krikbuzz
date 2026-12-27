import { useQuery } from '@tanstack/react-query';
import { fetchHealthStatus } from '@/services/healthService';

export function useHealthCheck() {
  return useQuery({
    queryKey: ['system', 'health'],
    queryFn: fetchHealthStatus,
    staleTime: 30_000,
    retry: 1,
  });
}
