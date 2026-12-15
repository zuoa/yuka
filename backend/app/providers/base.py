from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any


@dataclass(slots=True)
class AccountContext:
    account_id: int | None = None
    platform: str = ""
    cookies: dict[str, str] = field(default_factory=dict)
    refresh_token: str = ""
    extra: dict[str, Any] = field(default_factory=dict)


@dataclass(slots=True)
class NormalizedVideo:
    platform: str
    platform_video_id: str
    title: str
    description: str = ""
    author_name: str = ""
    author_id: str = ""
    author_avatar: str = ""
    cover_url: str = ""
    video_url: str = ""
    duration_sec: int = 0
    view_count: int = 0
    like_count: int = 0
    danmaku_count: int = 0
    favorite_count: int = 0
    published_at: datetime | None = None
    tags: list[str] = field(default_factory=list)
    platform_meta: dict[str, Any] = field(default_factory=dict)


@dataclass(slots=True)
class TranscriptSegment:
    start_sec: float
    end_sec: float
    text: str

    def to_dict(self) -> dict[str, Any]:
        return {
            "start": round(self.start_sec, 2),
            "end": round(self.end_sec, 2),
            "text": self.text,
        }


@dataclass(slots=True)
class SubtitleResult:
    # fetched | no_subtitle | pending | failed
    status: str
    source: str = ""
    lang: str = ""
    segments: list[TranscriptSegment] = field(default_factory=list)
    plain_text: str = ""
    platform_meta_patch: dict[str, Any] = field(default_factory=dict)
    error: str = ""


@dataclass(slots=True)
class QRSession:
    session_key: str
    qr_url: str
    qr_image_data_uri: str


@dataclass(slots=True)
class QRPollResult:
    # waiting | scanned | expired | success | error
    state: str
    message: str = ""
    cookies: dict[str, str] = field(default_factory=dict)
    refresh_token: str = ""
    platform_uid: str = ""
    nickname: str = ""
    avatar_url: str = ""


@dataclass(slots=True)
class AuthHealth:
    valid: bool
    needs_refresh: bool = False
    timestamp_ms: int | None = None
    message: str = ""


@dataclass(slots=True)
class RefreshResult:
    # ok | refreshed | no_cookie | no_refresh_token | failed
    status: str
    message: str = ""
    cookies: dict[str, str] = field(default_factory=dict)
    refresh_token: str = ""


class BaseVideoProvider(ABC):
    """Abstract base contract for all video source platforms."""

    platform_id: str = ""
    display_name: str = ""
    brand_color: str = "#6366f1"
    description: str = ""
    implemented: bool = True
    capabilities: frozenset[str] = frozenset()

    def metadata(self) -> dict[str, Any]:
        return {
            "platform_id": self.platform_id,
            "display_name": self.display_name,
            "brand_color": self.brand_color,
            "description": self.description,
            "implemented": self.implemented,
            "capabilities": sorted(self.capabilities),
        }

    @abstractmethod
    async def search_videos(
        self,
        query: str,
        page: int = 1,
        order: str = "pubdate",
        account: AccountContext | None = None,
    ) -> list[NormalizedVideo]:
        """Search videos by keyword and return standardized video items."""

    @abstractmethod
    def build_deep_link(
        self,
        platform_video_id: str,
        platform_meta: dict[str, Any] | None = None,
        seconds: int | None = None,
    ) -> str:
        """Build a direct URL to the video (optionally jumping to a timestamp)."""

    def build_embed_url(
        self,
        platform_video_id: str,
        platform_meta: dict[str, Any] | None = None,
        seconds: int | None = None,
    ) -> str | None:
        return None

    async def fetch_subtitle(
        self,
        platform_video_id: str,
        platform_meta: dict[str, Any] | None = None,
        account: AccountContext | None = None,
    ) -> SubtitleResult:
        return SubtitleResult(status="no_subtitle", error="Platform does not support subtitle fetching")

    async def create_qr_login(self) -> QRSession:
        raise NotImplementedError(f"{self.platform_id} does not support QR login")

    async def poll_qr_login(self, session_key: str) -> QRPollResult:
        raise NotImplementedError(f"{self.platform_id} does not support QR login")

    async def check_auth_status(self, account: AccountContext) -> AuthHealth:
        return AuthHealth(valid=bool(account.cookies), message="Basic cookie presence check")

    async def refresh_auth(self, account: AccountContext) -> RefreshResult:
        return RefreshResult(status="ok", message="Auto-refresh not configured for this platform")

    def parse_cookie_input(self, raw: str) -> dict[str, str]:
        cookies: dict[str, str] = {}
        for part in (raw or "").split(";"):
            if "=" not in part:
                continue
            key, value = part.split("=", 1)
            key, value = key.strip(), value.strip()
            if key and value:
                cookies[key] = value
        return cookies
