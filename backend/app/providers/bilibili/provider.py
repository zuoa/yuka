import logging
import re
from datetime import datetime, timezone
from typing import Any
from urllib.parse import urlencode

import httpx

from app.config import get_settings
from app.core.redis import platform_rate_limit
from app.providers.base import (
    AccountContext,
    AuthHealth,
    BaseVideoProvider,
    NormalizedVideo,
    QRPollResult,
    QRSession,
    RefreshResult,
    SubtitleResult,
    TranscriptSegment,
)
from app.providers.bilibili import auth as bili_auth
from app.providers.bilibili.wbi import (
    DEFAULT_UA,
    fetch_wbi_mixin_key,
    invalidate_wbi_cache,
    sign_wbi_params,
)

logger = logging.getLogger("yuka.providers.bilibili")


def parse_duration_to_seconds(value: str | int | float | None) -> int:
    if value is None:
        return 0
    if isinstance(value, (int, float)):
        return max(0, int(value))
    raw = str(value).strip()
    if not raw:
        return 0
    if raw.isdigit():
        return max(0, int(raw))
    parts = raw.split(":")
    try:
        nums = [int(p) for p in parts]
    except ValueError:
        return 0
    if len(nums) == 2:
        return max(0, nums[0] * 60 + nums[1])
    if len(nums) == 3:
        return max(0, nums[0] * 3600 + nums[1] * 60 + nums[2])
    return 0


def format_timestamp(seconds: float | int) -> str:
    total = max(0, int(seconds))
    hours, rem = divmod(total, 3600)
    minutes, secs = divmod(rem, 60)
    if hours:
        return f"{hours:02d}:{minutes:02d}:{secs:02d}"
    return f"{minutes:02d}:{secs:02d}"


def format_segments_to_timeline(segments: list[TranscriptSegment]) -> str:
    lines: list[str] = []
    for seg in segments:
        text = re.sub(r"\s+", " ", seg.text or "").strip()
        if not text:
            continue
        lines.append(f"[{format_timestamp(seg.start_sec)}] {text}")
    return "\n".join(lines)


class BilibiliProvider(BaseVideoProvider):
    platform_id = "bilibili"
    display_name = "哔哩哔哩"
    brand_color = "#fb7299"
    description = "B 站关键词搜索、WBI 签名防风控、Web 扫码登录自动续期与官方/AI 字幕抓取"
    implemented = True
    capabilities = frozenset(
        {"search", "subtitle", "qr_login", "auto_refresh", "embed", "cookie_import"}
    )

    def _headers(self) -> dict[str, str]:
        return {
            "User-Agent": DEFAULT_UA,
            "Referer": "https://www.bilibili.com/",
        }

    async def _rate_limit(self) -> None:
        interval = get_settings().bili_rate_limit_seconds
        await platform_rate_limit(self.platform_id, interval)

    async def search_videos(
        self,
        query: str,
        page: int = 1,
        order: str = "pubdate",
        account: AccountContext | None = None,
    ) -> list[NormalizedVideo]:
        cookies = account.cookies if account else {}
        async with httpx.AsyncClient(headers=self._headers(), follow_redirects=True) as client:
            for attempt in range(2):
                await self._rate_limit()
                mixin_key = await fetch_wbi_mixin_key(
                    client, cookies=cookies, force_refresh=(attempt > 0)
                )
                params = sign_wbi_params(
                    {
                        "search_type": "video",
                        "keyword": query,
                        "page": page,
                        "page_size": 42,
                        "order": order or "pubdate",
                        "from_source": "web_search",
                        "platform": "pc",
                    },
                    mixin_key,
                )
                resp = await client.get(
                    "https://api.bilibili.com/x/web-interface/wbi/search/type",
                    params=params,
                    cookies=cookies,
                    timeout=15.0,
                )
                data = resp.json()
                code = data.get("code")
                if code == -352 and attempt == 0:
                    logger.warning("Bilibili WBI signature rejected (-352), refreshing WBI keys")
                    await invalidate_wbi_cache()
                    continue
                if code != 0:
                    raise RuntimeError(
                        f"Bilibili search API error: code={code} msg={data.get('message')}"
                    )
                raw_results = (data.get("data") or {}).get("result") or []
                return [self._normalize_search_item(item) for item in raw_results if item.get("bvid")]
        return []

    def _normalize_search_item(self, item: dict[str, Any]) -> NormalizedVideo:
        bvid = str(item.get("bvid") or "").strip()
        title = re.sub(r"<[^>]+>", "", str(item.get("title") or "")).strip()
        pic = str(item.get("pic") or "").strip()
        if pic.startswith("//"):
            pic = "https:" + pic
        elif pic and not pic.startswith("http"):
            pic = "https://" + pic.lstrip("/")

        pubdate_ts = int(item.get("pubdate") or 0)
        published_at = (
            datetime.fromtimestamp(pubdate_ts, tz=timezone.utc) if pubdate_ts > 0 else None
        )
        raw_tags = str(item.get("tag") or "")
        tags = [t.strip() for t in raw_tags.split(",") if t.strip()]

        return NormalizedVideo(
            platform=self.platform_id,
            platform_video_id=bvid,
            title=title,
            description=str(item.get("description") or "").strip(),
            author_name=str(item.get("author") or "").strip(),
            author_id=str(item.get("mid") or "").strip(),
            author_avatar=str(item.get("upic") or "").strip(),
            cover_url=pic,
            video_url=self.build_deep_link(bvid, {"page_no": 1}),
            duration_sec=parse_duration_to_seconds(item.get("duration")),
            view_count=int(item.get("play") or 0),
            like_count=int(item.get("like") or 0),
            danmaku_count=int(item.get("video_review") or 0),
            favorite_count=int(item.get("favorites") or 0),
            published_at=published_at,
            tags=tags,
            platform_meta={
                "aid": item.get("aid"),
                "page_no": 1,
                "page_title": "",
                "bvid": bvid,
            },
        )

    async def _fetch_video_info(
        self, client: httpx.AsyncClient, bvid: str, cookies: dict[str, str]
    ) -> dict[str, Any] | None:
        await self._rate_limit()
        resp = await client.get(
            "https://api.bilibili.com/x/web-interface/view",
            params={"bvid": bvid},
            cookies=cookies,
            timeout=15.0,
        )
        data = resp.json()
        if data.get("code") != 0:
            logger.warning("Bilibili view API error for %s: code=%s", bvid, data.get("code"))
            return None
        return data.get("data") or {}

    async def fetch_subtitle(
        self,
        platform_video_id: str,
        platform_meta: dict[str, Any] | None = None,
        account: AccountContext | None = None,
    ) -> SubtitleResult:
        cookies = account.cookies if account else {}
        meta = dict(platform_meta or {})
        cid = meta.get("cid")
        page_no = int(meta.get("page_no") or 1)
        page_title = str(meta.get("page_title") or "")
        meta_patch: dict[str, Any] = {}

        async with httpx.AsyncClient(headers=self._headers(), follow_redirects=True) as client:
            if not cid:
                info = await self._fetch_video_info(client, platform_video_id, cookies)
                if not info:
                    return SubtitleResult(status="failed", error="获取视频分P信息失败")
                pages = info.get("pages") or []
                chosen_page = pages[0] if pages else {}
                for p in pages:
                    if int(p.get("page") or 1) == page_no:
                        chosen_page = p
                        break
                cid = chosen_page.get("cid") or info.get("cid")
                page_no = int(chosen_page.get("page") or page_no)
                page_title = str(chosen_page.get("part") or page_title)
                if cid:
                    meta_patch.update({"cid": cid, "page_no": page_no, "page_title": page_title})

            if not cid:
                return SubtitleResult(status="no_subtitle", platform_meta_patch=meta_patch)

            subtitles = None
            for attempt in range(2):
                await self._rate_limit()
                mixin_key = await fetch_wbi_mixin_key(
                    client, cookies=cookies, force_refresh=(attempt > 0)
                )
                params = sign_wbi_params({"bvid": platform_video_id, "cid": cid}, mixin_key)
                resp = await client.get(
                    "https://api.bilibili.com/x/player/wbi/v2",
                    params=params,
                    cookies=cookies,
                    timeout=15.0,
                )
                data = resp.json()
                code = data.get("code")
                if code == -352 and attempt == 0:
                    await invalidate_wbi_cache()
                    continue
                if code != 0:
                    return SubtitleResult(
                        status="pending",
                        platform_meta_patch=meta_patch,
                        error=f"播放器字幕接口异常 code={code}",
                    )
                subtitles = ((data.get("data") or {}).get("subtitle") or {}).get("subtitles") or []
                break

            if not subtitles:
                return SubtitleResult(status="no_subtitle", platform_meta_patch=meta_patch)

            preferred = next(
                (s for s in subtitles if str(s.get("lan") or "").startswith("zh")),
                subtitles[0],
            )
            sub_url = str(preferred.get("subtitle_url") or "")
            if not sub_url:
                return SubtitleResult(status="no_subtitle", platform_meta_patch=meta_patch)
            if sub_url.startswith("//"):
                sub_url = "https:" + sub_url

            await self._rate_limit()
            sub_resp = await client.get(sub_url, timeout=15.0)
            sub_resp.raise_for_status()
            body = sub_resp.json().get("body") or []

            segments: list[TranscriptSegment] = []
            for entry in body:
                content = re.sub(r"\s+", " ", str(entry.get("content") or "")).strip()
                if not content:
                    continue
                segments.append(
                    TranscriptSegment(
                        start_sec=float(entry.get("from") or 0.0),
                        end_sec=float(entry.get("to") or entry.get("from") or 0.0),
                        text=content,
                    )
                )

            if not segments:
                return SubtitleResult(status="no_subtitle", platform_meta_patch=meta_patch)

            lan = str(preferred.get("lan") or "zh")
            source = "platform_ai" if "ai" in lan.lower() else "platform_cc"
            return SubtitleResult(
                status="fetched",
                source=source,
                lang=lan,
                segments=segments,
                plain_text=format_segments_to_timeline(segments),
                platform_meta_patch=meta_patch,
            )

    def build_deep_link(
        self,
        platform_video_id: str,
        platform_meta: dict[str, Any] | None = None,
        seconds: int | None = None,
    ) -> str:
        url = f"https://www.bilibili.com/video/{platform_video_id}"
        params: dict[str, int] = {}
        page_no = int((platform_meta or {}).get("page_no") or 1)
        if page_no > 1:
            params["p"] = page_no
        if seconds is not None and seconds >= 0:
            params["t"] = int(seconds)
        return f"{url}?{urlencode(params)}" if params else url

    def build_embed_url(
        self,
        platform_video_id: str,
        platform_meta: dict[str, Any] | None = None,
        seconds: int | None = None,
    ) -> str:
        page_no = int((platform_meta or {}).get("page_no") or 1)
        params: dict[str, Any] = {
            "bvid": platform_video_id,
            "page": page_no,
            "high_quality": 1,
            "danmaku": 0,
            "autoplay": 0,
        }
        if seconds is not None and seconds >= 0:
            params["t"] = int(seconds)
        return f"https://player.bilibili.com/player.html?{urlencode(params)}"

    async def create_qr_login(self) -> QRSession:
        async with httpx.AsyncClient(follow_redirects=True) as client:
            return await bili_auth.create_qr_login(client)

    async def poll_qr_login(self, session_key: str) -> QRPollResult:
        async with httpx.AsyncClient(follow_redirects=True) as client:
            return await bili_auth.poll_qr_login(client, session_key)

    async def check_auth_status(self, account: AccountContext) -> AuthHealth:
        async with httpx.AsyncClient(follow_redirects=True) as client:
            return await bili_auth.check_cookie_status(client, account)

    async def refresh_auth(self, account: AccountContext) -> RefreshResult:
        async with httpx.AsyncClient(follow_redirects=True) as client:
            return await bili_auth.refresh_bili_cookie(client, account)

    def parse_cookie_input(self, raw: str) -> dict[str, str]:
        return bili_auth.parse_bili_cookie_input(raw)
