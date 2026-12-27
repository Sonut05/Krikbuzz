import threading
import time
from collections import defaultdict, deque

from fastapi import status

from app.core.config import settings
from app.core.errors import AppError


class SlidingWindowRateLimiter:
    """Thread-safe in-memory sliding-window rate limiter.

    Suitable for single-process development and tests; can be swapped with a
    Redis-backed implementation in multi-replica production deployments.
    """

    def __init__(self) -> None:
        self._events: dict[str, deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()

    def check(self, key: str, max_attempts: int, window_seconds: int) -> None:
        """Record an attempt and raise HTTP 429 if the window limit is exceeded."""
        now = time.monotonic()
        cutoff = now - window_seconds

        with self._lock:
            bucket = self._events[key]
            while bucket and bucket[0] <= cutoff:
                bucket.popleft()

            if len(bucket) >= max_attempts:
                retry_after = max(1, int(window_seconds - (now - bucket[0])))
                raise AppError(
                    message=f"Too many login attempts. Please wait {retry_after} seconds and try again.",
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    code="rate_limit_exceeded",
                    details={"retry_after_seconds": retry_after},
                )

            bucket.append(now)

    def reset(self, key: str | None = None) -> None:
        """Clear rate-limit history for a single key or all keys."""
        with self._lock:
            if key is None:
                self._events.clear()
            else:
                self._events.pop(key, None)


login_rate_limiter = SlidingWindowRateLimiter()


def enforce_login_rate_limit(client_ip: str, email: str) -> None:
    """Apply sensible per-IP+email and per-IP login rate limits."""
    window = settings.login_rate_limit_window_seconds
    limit = settings.login_rate_limit_attempts

    login_rate_limiter.check(f"login:{client_ip}:{email}", max_attempts=limit, window_seconds=window)
    login_rate_limiter.check(f"login_ip:{client_ip}", max_attempts=limit * 4, window_seconds=window)
