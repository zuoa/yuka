import os

import pytest
from httpx import ASGITransport, AsyncClient

os.environ["YUKA_DATABASE_URL"] = "sqlite+aiosqlite:///:memory:"
os.environ["YUKA_ADMIN_PASSWORD"] = "test-admin-pass"
os.environ["YUKA_SECRET_KEY"] = "test-secret-key-for-unit-tests-123456"
os.environ["YUKA_REDIS_URL"] = "redis://127.0.0.1:6399/15"

from app.config import get_settings  # noqa: E402
from app.core.db import get_engine, init_db, reset_db_state  # noqa: E402
from app.core.redis import reset_memory_cache  # noqa: E402
from app.main import create_app  # noqa: E402
from app.providers.registry import register_default_providers  # noqa: E402


@pytest.fixture
async def app_client():
    get_settings.cache_clear()
    reset_db_state()
    reset_memory_cache()
    register_default_providers()
    await init_db()

    app = create_app()
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        yield client
    await get_engine().dispose()
    reset_db_state()
