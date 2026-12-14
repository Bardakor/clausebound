"""Fixed window rate limits kept in Postgres, so they hold across server instances."""

import hashlib
import hmac
from datetime import UTC, datetime, timedelta

from sqlalchemy import delete, func
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from clausebound.config import settings
from clausebound.db import RateLimit
from clausebound.services.errors import ServiceError


def visitor_key(address: str) -> str:
    """A keyed hash, so stored keys cannot be turned back into addresses."""
    secret = settings().secret.get_secret_value().encode()
    return hmac.new(secret, address.encode(), hashlib.sha256).hexdigest()[:32]


async def consume(session: AsyncSession, key: str, *, limit: int, window: timedelta) -> None:
    """Count one use of `key` and refuse it once the window is full. The caller commits."""
    seconds = int(window.total_seconds())
    now = datetime.now(UTC)
    start = datetime.fromtimestamp(now.timestamp() // seconds * seconds, UTC)
    used = await session.scalar(
        insert(RateLimit)
        .values(key=key, window_start=start, count=1)
        .on_conflict_do_update(
            index_elements=[RateLimit.key, RateLimit.window_start], set_={"count": RateLimit.count + 1}
        )
        .returning(RateLimit.count)
    )
    if used is not None and used > limit:
        minutes = max(1, int((start + window - now).total_seconds() // 60))
        raise ServiceError(429, "rate_limited", f"Too many requests. Try again in {minutes} min.")


async def forget_old_windows(session: AsyncSession) -> None:
    await session.execute(delete(RateLimit).where(RateLimit.window_start < func.now() - timedelta(days=2)))
