from datetime import datetime

from pydantic import BaseModel, Field


class AccountOut(BaseModel):
    id: int
    platform: str
    label: str
    platform_uid: str = ""
    nickname: str = ""
    avatar_url: str = ""
    auth_type: str
    status: str
    has_cookie: bool = False
    has_refresh_token: bool = False
    expires_at: datetime | None = None
    last_checked_at: datetime | None = None
    last_refreshed_at: datetime | None = None
    last_error: str = ""
    created_at: datetime | None = None


class CookieImportRequest(BaseModel):
    platform: str = "bilibili"
    label: str = "默认账号"
    cookie: str = Field(..., min_length=1)
    refresh_token: str = ""


class QRCreateOut(BaseModel):
    session_key: str
    qr_url: str
    qr_image_data_uri: str


class QRPollOut(BaseModel):
    state: str
    message: str
    account: AccountOut | None = None


class SyncRunOut(BaseModel):
    id: int
    topic_id: int | None = None
    account_id: int | None = None
    task_type: str
    status: str
    stats: dict = Field(default_factory=dict)
    error_message: str = ""
    started_at: datetime | None = None
    finished_at: datetime | None = None
