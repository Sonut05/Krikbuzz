/**
 * Browser storage strategy for the Bearer JWT API contract.
 *
 * The backend API issues signed Bearer JWTs (`Authorization: Bearer <token>`)
 * with server-side `jti` revocation on logout and configurable expiration.
 * - When "Remember me" is enabled, the token persists in `localStorage`.
 * - Otherwise, the token is kept in `sessionStorage` so it clears when the
 *   browser tab/session closes.
 *
 * Note: For pure cookie-based deployments where the API contract allows it,
 * HttpOnly + Secure + SameSite cookies are preferred to reduce XSS exposure.
 */

const TOKEN_KEY = 'krikbuzz_access_token';

function safeStorage(type: 'local' | 'session'): Storage | null {
  try {
    return type === 'local' ? window.localStorage : window.sessionStorage;
  } catch {
    return null;
  }
}

export function getStoredToken(): string | null {
  return safeStorage('local')?.getItem(TOKEN_KEY) ?? safeStorage('session')?.getItem(TOKEN_KEY) ?? null;
}

export function setStoredToken(token: string, rememberMe: boolean): void {
  clearStoredToken();
  const target = rememberMe ? safeStorage('local') : safeStorage('session');
  target?.setItem(TOKEN_KEY, token);
}

export function isTokenPersistent(): boolean {
  return Boolean(safeStorage('local')?.getItem(TOKEN_KEY));
}

export function clearStoredToken(): void {
  safeStorage('local')?.removeItem(TOKEN_KEY);
  safeStorage('session')?.removeItem(TOKEN_KEY);
}
