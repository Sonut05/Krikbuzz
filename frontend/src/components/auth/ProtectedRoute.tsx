import type { ReactNode } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import { Badge, Button, Card, Skeleton } from '@/components/ui';
import { useAuth } from '@/hooks/useAuth';
import type { UserRole } from '@/types/auth';

interface ProtectedRouteProps {
  children: ReactNode;
  allowedRoles?: UserRole[];
}

export function ProtectedRoute({ children, allowedRoles }: ProtectedRouteProps) {
  const { user, isAuthenticated, isLoading } = useAuth();
  const location = useLocation();

  if (isLoading) {
    return (
      <div className="mx-auto max-w-3xl space-y-4 py-12" role="status" aria-label="Restoring session">
        <Skeleton className="h-8 w-48" rounded="md" />
        <Card className="space-y-4">
          <Skeleton className="h-6 w-2/3" rounded="sm" />
          <Skeleton className="h-24 w-full" rounded="md" />
        </Card>
      </div>
    );
  }

  if (!isAuthenticated || !user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return (
      <div className="mx-auto flex min-h-[60vh] max-w-lg items-center justify-center py-10">
        <Card variant="accent" className="w-full space-y-5 p-8 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-[#d7372f]/40 bg-[#d7372f]/14 text-[#f47d80]">
            <ShieldAlert className="h-7 w-7" />
          </div>
          <div className="space-y-2">
            <Badge variant="live">403 Forbidden</Badge>
            <h1 className="text-2xl font-bold text-white">Restricted Area</h1>
            <p className="text-sm text-[#d9d5c3]">
              Your account role (<strong className="text-white uppercase">{user.role}</strong>) does
              not have permission to access this section.
            </p>
          </div>
          <div className="flex justify-center gap-3">
            <Link to="/">
              <Button variant="secondary">Return Home</Button>
            </Link>
            <Link to="/profile">
              <Button>View Profile</Button>
            </Link>
          </div>
        </Card>
      </div>
    );
  }

  return <>{children}</>;
}
