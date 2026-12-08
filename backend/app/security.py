from __future__ import annotations

import hashlib
import hmac
import secrets
import threading
import time

SCRYPT = {'n': 16384, 'r': 8, 'p': 1, 'maxmem': 64 * 1024 * 1024, 'dklen': 64}
TOKEN_PATTERN = r'^[A-Za-z0-9_-]{40,100}$'


def sha256(value: str) -> str:
    return hashlib.sha256(value.encode()).hexdigest()


def new_token() -> str:
    return secrets.token_urlsafe(32)


def hash_password(password: str) -> str:
    salt = secrets.token_urlsafe(16)
    derived = hashlib.scrypt(password.encode(), salt=salt.encode(), **SCRYPT)
    return f'scrypt${salt}${derived.hex()}'


def check_password(password: str, stored: str) -> bool:
    try:
        _, salt, expected = stored.split('$', 2)
    except ValueError:
        return False
    actual = hashlib.scrypt(password.encode(), salt=salt.encode(), **SCRYPT)
    return hmac.compare_digest(actual.hex(), expected)


# Spent on unknown emails so a miss costs the same as a wrong password.
DUMMY_HASH = hash_password(secrets.token_hex(32))


class RateLimiter:
    """In-process fixed-window limiter keyed by client address."""

    def __init__(self, limit: int, window_seconds: int, clock=time.monotonic):
        self.limit, self.window, self.clock = limit, window_seconds, clock
        self._hits: dict[str, tuple[int, float]] = {}
        self._lock = threading.Lock()

    def hit(self, key: str) -> bool:
        with self._lock:
            now = self.clock()
            count, until = self._hits.get(key, (0, 0.0))
            if until <= now:
                count, until = 0, now + self.window
            if count >= self.limit:
                return False
            self._hits[key] = (count + 1, until)
            if len(self._hits) > 5000:
                self._hits.pop(next(iter(self._hits)))
            return True

    def reset(self, key: str) -> None:
        with self._lock:
            self._hits.pop(key, None)
