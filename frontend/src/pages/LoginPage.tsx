import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Eye, EyeOff, Loader2, Lock, Mail } from 'lucide-react';
import { AuthLayout } from '@/components/auth/AuthLayout';
import { Button, Input } from '@/components/ui';
import { useAuth } from '@/hooks/useAuth';
import { normalizeEmail, validateEmail } from '@/utils/validation';

interface LocationState {
  from?: { pathname?: string };
}

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectTo = (location.state as LocationState | null)?.from?.pathname || '/profile';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [showForgotInfo, setShowForgotInfo] = useState(false);

  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    setSuccessMessage(null);

    const emailError = validateEmail(email);
    const passwordError = password ? undefined : 'Password is required.';
    if (emailError || passwordError) {
      setFieldErrors({
        email: emailError ?? undefined,
        password: passwordError,
      });
      return;
    }

    setFieldErrors({});
    setIsSubmitting(true);

    try {
      const response = await login(
        { email: normalizeEmail(email), password },
        rememberMe,
      );
      setSuccessMessage(`Welcome back, ${response.user.name}! Redirecting...`);
      navigate(redirectTo, { replace: true });
    } catch (error: unknown) {
      setFormError(
        error instanceof Error ? error.message : 'Unable to sign in. Please try again.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AuthLayout
      badge="Sign In"
      badgeVariant="electric"
      title="Welcome back"
      subtitle="Access live match rooms, predictions, and your Krikbuzz Live profile."
      footer={
        <>
          New to Krikbuzz Live?{' '}
          <Link to="/signup" className="font-semibold text-[#e2b779] hover:text-[#ffe399]">
            Create an account
          </Link>
        </>
      }
    >
      <form className="space-y-4" onSubmit={handleSubmit} noValidate>
        {formError && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border border-[#d7372f]/40 bg-[#d7372f]/12 px-3.5 py-3 text-xs text-[#f9a8aa]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{formError}</span>
          </div>
        )}

        {successMessage && (
          <div
            role="status"
            className="flex items-start gap-2.5 rounded-xl border border-[#ffc933]/35 bg-[#ffc933]/12 px-3.5 py-3 text-xs text-[#ffecb3]"
          >
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{successMessage}</span>
          </div>
        )}

        <Input
          id="login-email"
          type="email"
          label="Email Address"
          placeholder="fan@krikbuzz.live"
          value={email}
          onChange={(event) => {
            setEmail(event.target.value);
            if (fieldErrors.email) setFieldErrors((prev) => ({ ...prev, email: undefined }));
          }}
          error={fieldErrors.email}
          leftIcon={<Mail className="h-4 w-4" />}
          autoComplete="email"
          disabled={isSubmitting}
        />

        <Input
          id="login-password"
          type={showPassword ? 'text' : 'password'}
          label="Password"
          placeholder="Enter your password"
          value={password}
          onChange={(event) => {
            setPassword(event.target.value);
            if (fieldErrors.password) setFieldErrors((prev) => ({ ...prev, password: undefined }));
          }}
          error={fieldErrors.password}
          leftIcon={<Lock className="h-4 w-4" />}
          rightElement={
            <button
              type="button"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              onClick={() => setShowPassword((prev) => !prev)}
              className="rounded-lg p-1.5 text-[#93a596] transition hover:bg-white/6 hover:text-white"
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          }
          autoComplete="current-password"
          disabled={isSubmitting}
        />

        <div className="flex items-center justify-between gap-2 pt-0.5">
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[#d9d5c3]">
            <input
              type="checkbox"
              checked={rememberMe}
              onChange={(event) => setRememberMe(event.target.checked)}
              className="h-4 w-4 rounded border-[#e9dfc7]/35 bg-[#10241b] accent-[#ffc933]"
            />
            Remember me
          </label>
          <button
            type="button"
            onClick={() => setShowForgotInfo((prev) => !prev)}
            className="text-xs font-semibold text-[#e9dfc7] transition hover:text-[#e2b779]"
          >
            Forgot password?
          </button>
        </div>

        {showForgotInfo && (
          <div className="rounded-xl border border-[#ffd75e]/25 bg-[#ffc933]/10 px-3.5 py-2.5 text-xs text-[#e2decd]">
            Self-service password reset will be enabled with email delivery in a future step.
            Contact an administrator if you need help accessing your account.
          </div>
        )}

        <Button
          type="submit"
          fullWidth
          size="lg"
          disabled={isSubmitting}
          leftIcon={isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : undefined}
        >
          {isSubmitting ? 'Signing In...' : 'Login'}
        </Button>
      </form>
    </AuthLayout>
  );
}
