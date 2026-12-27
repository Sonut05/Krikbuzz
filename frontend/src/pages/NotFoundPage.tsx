import { Link } from 'react-router-dom';
import { Home } from 'lucide-react';
import { Badge, Button, Card } from '@/components/ui';

export function NotFoundPage() {
  return (
    <div className="mx-auto flex min-h-[60vh] max-w-lg items-center justify-center py-12">
      <Card variant="accent" className="w-full space-y-5 p-8 text-center">
        <Badge variant="live">404</Badge>
        <h1 className="text-3xl font-bold text-white">Page Out of Bounds</h1>
        <p className="text-sm text-[#d9d5c3]">
          The route you requested does not exist in Krikbuzz Live. Head back to the home screen to
          continue exploring.
        </p>
        <div className="flex justify-center">
          <Link to="/">
            <Button leftIcon={<Home className="h-4 w-4" />}>Back to Home</Button>
          </Link>
        </div>
      </Card>
    </div>
  );
}
