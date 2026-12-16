from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api import (
    accounts,
    auth,
    jobs,
    open_api,
    platforms,
    search,
    settings as settings_api,
    topics,
    videos,
)
from app.config import get_settings
from app.core.db import init_db
from app.core.redis import close_redis
from app.providers.registry import register_default_providers
from app.services.queue_service import close_arq_pool


@asynccontextmanager
async def lifespan(_: FastAPI):
    register_default_providers()
    await init_db()
    yield
    await close_arq_pool()
    await close_redis()


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title="Yuka API",
        description="多平台话题视频聚合、登录态保活与字幕 AI 分析平台",
        version="0.1.0",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.get("/api/health", tags=["system"])
    async def health() -> dict:
        return {"status": "ok", "service": "yuka-api"}

    app.include_router(auth.router)
    app.include_router(platforms.router)
    app.include_router(topics.router)
    app.include_router(videos.router)
    app.include_router(search.router)
    app.include_router(accounts.router)
    app.include_router(settings_api.router)
    app.include_router(jobs.router)
    app.include_router(open_api.router)

    return app


app = create_app()
