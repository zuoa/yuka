import logging
from typing import Any

from arq import create_pool
from arq.connections import ArqRedis, RedisSettings

from app.config import get_settings

logger = logging.getLogger("yuka.services.queue")

_arq_pool: ArqRedis | None = None
_arq_available: bool | None = None


def parse_redis_settings() -> RedisSettings:
    return RedisSettings.from_dsn(get_settings().redis_url)


async def get_arq_pool() -> ArqRedis | None:
    global _arq_pool, _arq_available
    if _arq_available is False:
        return None
    if _arq_pool is None:
        try:
            _arq_pool = await create_pool(parse_redis_settings())
            await _arq_pool.ping()
            _arq_available = True
        except Exception as exc:
            logger.warning("ARQ Redis pool unavailable (%s), tasks will run inline in background", exc)
            _arq_available = False
            _arq_pool = None
            return None
    return _arq_pool


async def close_arq_pool() -> None:
    global _arq_pool, _arq_available
    if _arq_pool is not None:
        await _arq_pool.aclose()
        _arq_pool = None
    _arq_available = None


async def enqueue_job(function_name: str, *args: Any, job_id: str | None = None) -> bool:
    """Enqueue an ARQ background job; returns False if Redis queue is unavailable."""
    pool = await get_arq_pool()
    if pool is None:
        return False
    try:
        await pool.enqueue_job(function_name, *args, _job_id=job_id)
        return True
    except Exception as exc:
        logger.warning("Failed to enqueue ARQ job %s: %s", function_name, exc)
        return False
