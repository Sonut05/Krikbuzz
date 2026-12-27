import { Badge } from '@/components/ui';
import { useHealthCheck } from '@/hooks/useHealthCheck';

export function ApiStatusBadge() {
  const { data, isLoading, isError } = useHealthCheck();

  if (isLoading) {
    return (
      <Badge variant="neutral" pulse>
        API Checking
      </Badge>
    );
  }

  if (isError || data?.status !== 'ok') {
    return (
      <Badge variant="live">
        API Offline
      </Badge>
    );
  }

  return (
    <Badge variant="success" pulse>
      API Ready
    </Badge>
  );
}
