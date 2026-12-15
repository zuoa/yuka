import asyncio
import logging
import time
from typing import Any

from redis.asyncio import Redis

from app.config import get_settings

logger = logging.getLogger("yuka.redis")

_redis_client: Redis | None = None
_redis_available: bool | None = None
_memory_kv: dict[str, tuple[str, float | None]] = {}
_memory_rate_locks: dict[str, float] = {}


async def get_redis() -> Redis | None:
    global _redis_client, _redis_available
    if _redis_available is False:
        return None
    if _redis_client is None:
        settings = get_settings()
        client = Redis.from_url(settings.redis_url, decode_responses=True, socket_connect_timeout=1.5)
        try:
            await client.ping()
            _redis_client = client
            _redis_available = True
        except Exception as exc:
            logger.warning("Redis unavailable (%s), falling back to in-process cache", exc)
            await client.aclose()
            _redis_available = False
            return None
    return _redis_client


async def close_redis() -> None:
    global _redis_client, _redis_available
    if _redis_client is not None:
        await _redis_client.aclose()
        _redis_client = None
    _redis_available = None


async def cache_get(key: str) -> str | None:
    client = await get_redis()
    if client is not None:
        try:
            return await client.get(key)
        except Exception:
            pass
    item = _memory_kv.get(key)
    if not item:
        return None
    value, expires_at = item
    if expires_at is not None and time.time() > expires_at:
        _memory_kv.pop(key, None)
        return None
    return value


async def cache_set(key: str, value: str, ttl_seconds: int | None = None) -> None:
    client = await get_redis()
    if client is not None:
        try:
            await client.set(key, value, ex=ttl_seconds)
            return
        except Exception:
            pass
    expires_at = time.time() + ttl_seconds if ttl_seconds else None
    _memory_kv[key] = (value, expires_at)


async def cache_delete(key: str) -> None:
    client = await get_redis()
    if client is not None:
        try:
            await client.delete(key)
        except Exception:
            pass
    _memory_kv.pop(key, None)


async def cache_incr(key: str) -> int:
    client = await get_redis()
    if client is not None:
        try:
            return int(await client.incr(key))
        except Exception:
            pass
    current = await cache_get(key)
    nxt = int(current or 0) + 1
    _memory_kv[key] = (str(nxt), None)
    return nxt


async def platform_rate_limit(platform: str, min_interval_seconds: float) -> None:
    """Enforce a minimum interval between outgoing requests for a platform."""
    if min_interval_seconds <= 0:
        return
    now = time.monotonic()
    last = _memory_rate_locks.get(platform, 0.0)
    wait = min_interval_seconds - (now - last)
    if wait > 0:
        await asyncio.sleep(wait)
    _memory_rate_locks[platform] = time.monotonic()


def reset_memory_cache() -> None:
    _memory_kv.clear()
    _memory_rate_locks.clear()
