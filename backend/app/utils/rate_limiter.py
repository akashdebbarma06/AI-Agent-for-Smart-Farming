"""
KrishiMitra AI — In-memory Sliding-Window Rate Limiter.

Protects IBM watsonx.ai quota by limiting requests per verified user ID
(or per client IP when anonymous) over a sliding time window.
"""

from __future__ import annotations

import math
import threading
import time
from collections import defaultdict, deque
from typing import Callable, Deque, Dict, Tuple


class SlidingWindowRateLimiter:
    """Thread-safe in-memory sliding-window rate limiter."""

    def __init__(
        self,
        max_requests: int = 20,
        window_seconds: int = 600,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        if max_requests < 1:
            raise ValueError("max_requests must be >= 1")
        if window_seconds < 1:
            raise ValueError("window_seconds must be >= 1")

        self._max_requests = max_requests
        self._window_seconds = window_seconds
        self._clock = clock
        self._lock = threading.Lock()
        self._buckets: Dict[str, Deque[float]] = defaultdict(deque)

    @property
    def max_requests(self) -> int:
        return self._max_requests

    @property
    def window_seconds(self) -> int:
        return self._window_seconds

    def _evict_expired(self, bucket: Deque[float], cutoff: float) -> None:
        while bucket and bucket[0] <= cutoff:
            bucket.popleft()

    def _prune_stale_keys(self, cutoff: float) -> None:
        stale = [
            key
            for key, bucket in self._buckets.items()
            if not bucket or bucket[-1] <= cutoff
        ]
        for key in stale:
            del self._buckets[key]

    def check(self, key: str) -> Tuple[bool, int]:
        """Record a request for *key* if within limit.

        Returns:
            ``(allowed, retry_after_seconds)``. When ``allowed`` is False,
            the request is NOT recorded and ``retry_after_seconds`` is >= 1.
        """
        now = self._clock()
        cutoff = now - self._window_seconds

        with self._lock:
            if len(self._buckets) > 1000:
                self._prune_stale_keys(cutoff)

            bucket = self._buckets[key]
            self._evict_expired(bucket, cutoff)

            if len(bucket) >= self._max_requests:
                retry_after = max(1, math.ceil((bucket[0] + self._window_seconds) - now))
                return False, retry_after

            bucket.append(now)
            return True, 0
