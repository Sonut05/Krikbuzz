import { useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Eye, EyeOff, Loader2, Lock, Mail, User } from 'lucide-react';
import { AuthLayout } from '@/components/auth/AuthLayout';
import { Button, Input } from '@/components/ui';
import { useAuth } from '@/hooks/useAuth';
import { cn } from '@/utils/cn';
import {
  getPasswordStrengthScore,
  normalizeEmail,
  validateEmail,
  validateName,
  validatePassword,
} from '@/utils/validation';

interface SignupErrors {
  name?: string;
  email?: string;
  password?: string;
  confirmPassword?: string;
  terms?: string;
}

export function SignupPage() {
  const { signup } = useAuth();
  const navigate = useNavigate();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [acceptedTerms, setAcceptedTerms] = useState(false);

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<SignupErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const strength = useMemo(() => getPasswordStrengthScore(password), [password]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    setSuccessMessage(null);

    const errors: SignupErrors = {
      name: validateName(name) ?? undefined,
      email: validateEmail(email) ?? undefined,
      password: validatePassword(password) ?? undefined,
      confirmPassword:
        confirmPassword !== password
          ? 'Passwords do not match.'
          : !confirmPassword
            ? 'Please confirm your password.'
            : undefined,
      terms: acceptedTerms ? undefined : 'You must accept the Terms of Use to continue.',
    };

    if (Object.values(errors).some(Boolean)) {
      setFieldErrors(errors);
      return;
    }

    setFieldErrors({});
    setIsSubmitting(true);

    try {
      const response = await signup({
        name: name.trim(),
        email: normalizeEmail(email),
        password,
      });
      setSuccessMessage(`Account created for ${response.user.name}! Redirecting...`);
      navigate('/profile', { replace: true });
    } catch (error: unknown) {
      setFormError(
        error instanceof Error ? error.message : 'Unable to create account. Please try again.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AuthLayout
      badge="Create Fan Account"
      badgeVariant="gold"
      title="Join Krikbuzz Live"
      subtitle="Every new account starts as a Fan with full access to live matches, predictions, and chat."
      footer={
        <>
          Already have an account?{' '}
          <Link to="/login" className="font-semibold text-[#e9dfc7] hover:text-white">
            Sign in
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
          id="signup-name"
          type="text"
          label="Full Name"
          placeholder="Sonu Sharma"
          value={name}
          onChange={(event) => {
            setName(event.target.value);
            if (fieldErrors.name) setFieldErrors((prev) => ({ ...prev, name: undefined }));
          }}
          error={fieldErrors.name}
          leftIcon={<User className="h-4 w-4" />}
          autoComplete="name"
          disabled={isSubmitting}
        />

        <Input
          id="signup-email"
          type="email"
          label="Email Address"
          placeholder="sonu@example.com"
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

        <div className="space-y-2">
          <Input
            id="signup-password"
            type={showPassword ? 'text' : 'password'}
            label="Password"
            placeholder="Min 8 chars, upper, lower & number"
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
            autoComplete="new-password"
            disabled={isSubmitting}
          />
          {password && (
            <div className="space-y-1">
              <div className="grid grid-cols-4 gap-1.5">
                {[1, 2, 3, 4].map((bar) => (
                  <span
                    key={bar}
                    className={cn(
                      'h-1.5 rounded-full transition-colors',
                      strength.score >= bar
                        ? strength.score <= 1
                          ? 'bg-[#d7372f]'
                          : strength.score === 2
                            ? 'bg-[#e8bd7a]'
                            : strength.score === 3
                              ? 'bg-[#ffd75e]'
                              : 'bg-[#ffc933]'
                        : 'bg-[#274a37]',
                    )}
                  />
                ))}
              </div>
              <p className="text-[11px] font-medium text-[#93a596]">
                Strength: <span className="text-white">{strength.label}</span>
              </p>
            </div>
          )}
        </div>

        <Input
          id="signup-confirm-password"
          type={showConfirmPassword ? 'text' : 'password'}
          label="Confirm Password"
          placeholder="Re-enter your password"
          value={confirmPassword}
          onChange={(event) => {
            setConfirmPassword(event.target.value);
            if (fieldErrors.confirmPassword) {
              setFieldErrors((prev) => ({ ...prev, confirmPassword: undefined }));
            }
          }}
          error={fieldErrors.confirmPassword}
          leftIcon={<Lock className="h-4 w-4" />}
          rightElement={
            <button
              type="button"
              aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
              onClick={() => setShowConfirmPassword((prev) => !prev)}
              className="rounded-lg p-1.5 text-[#93a596] transition hover:bg-white/6 hover:text-white"
            >
              {showConfirmPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          }
          autoComplete="new-password"
          disabled={isSubmitting}
        />

        <div className="space-y-1">
          <label className="flex cursor-pointer items-start gap-2.5 text-xs text-[#d9d5c3]">
            <input
              id="signup-terms"
              type="checkbox"
              checked={acceptedTerms}
              onChange={(event) => {
                setAcceptedTerms(event.target.checked);
                if (fieldErrors.terms) setFieldErrors((prev) => ({ ...prev, terms: undefined }));
              }}
              className="mt-0.5 h-4 w-4 rounded border-[#e9dfc7]/35 bg-[#10241b] accent-[#e8bd7a]"
              disabled={isSubmitting}
            />
            <span>
              I agree to the Krikbuzz Live Terms of Use and community fair-play guidelines.
            </span>
          </label>
          {fieldErrors.terms && (
            <p role="alert" className="text-xs text-[#f47d80]">
              {fieldErrors.terms}
            </p>
          )}
        </div>

        <Button
          type="submit"
          variant="gold"
          fullWidth
          size="lg"
          disabled={isSubmitting}
          leftIcon={isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : undefined}
        >
          {isSubmitting ? 'Creating Account...' : 'Sign Up'}
        </Button>
      </form>
    </AuthLayout>
  );
}
