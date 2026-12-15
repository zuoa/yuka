from typing import Any

from app.providers.base import AccountContext, BaseVideoProvider, NormalizedVideo


class DouyuProvider(BaseVideoProvider):
    """Reserved extension entry for Douyu video / VOD aggregation."""

    platform_id = "douyu"
    display_name = "斗鱼视频"
    brand_color = "#ff5d23"
    description = "预留扩展入口：斗鱼鱼吧视频、主播录播与精彩时刻聚合"
    implemented = False
    capabilities = frozenset({"search", "qr_login", "auto_refresh"})

    async def search_videos(
        self,
        query: str,
        page: int = 1,
        order: str = "pubdate",
        account: AccountContext | None = None,
    ) -> list[NormalizedVideo]:
        raise NotImplementedError("Douyu video provider is reserved for Phase 3 extension")

    def build_deep_link(
        self,
        platform_video_id: str,
        platform_meta: dict[str, Any] | None = None,
        seconds: int | None = None,
    ) -> str:
        base = f"https://v.douyu.com/show/{platform_video_id}"
        if seconds is not None and seconds > 0:
            return f"{base}?t={int(seconds)}"
        return base
