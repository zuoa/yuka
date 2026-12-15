from datetime import datetime

from sqlalchemy import (
    BigInteger,
    DateTime,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, BigIntPK, JSONColumn


class Video(Base):
    __tablename__ = "videos"

    id: Mapped[int] = mapped_column(BigIntPK, primary_key=True, autoincrement=True)
    platform: Mapped[str] = mapped_column(String(32), nullable=False)
    platform_video_id: Mapped[str] = mapped_column(String(64), nullable=False)

    title: Mapped[str] = mapped_column(Text, nullable=False)
    description: Mapped[str] = mapped_column(Text, default="", nullable=False)
    author_name: Mapped[str] = mapped_column(String(160), default="", nullable=False)
    author_id: Mapped[str] = mapped_column(String(80), default="", nullable=False)
    author_avatar: Mapped[str] = mapped_column(Text, default="", nullable=False)
    cover_url: Mapped[str] = mapped_column(Text, default="", nullable=False)
    video_url: Mapped[str] = mapped_column(Text, default="", nullable=False)

    duration_sec: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    view_count: Mapped[int] = mapped_column(BigInteger, default=0, nullable=False)
    like_count: Mapped[int] = mapped_column(BigInteger, default=0, nullable=False)
    danmaku_count: Mapped[int] = mapped_column(BigInteger, default=0, nullable=False)
    favorite_count: Mapped[int] = mapped_column(BigInteger, default=0, nullable=False)
    click_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)

    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    tags: Mapped[list] = mapped_column(JSONColumn, default=list, nullable=False)
    platform_meta: Mapped[dict] = mapped_column(JSONColumn, default=dict, nullable=False)

    # Subtitle state machine: pending | fetching | fetched | no_subtitle | failed
    subtitle_status: Mapped[str] = mapped_column(String(24), default="pending", nullable=False)
    subtitle_source: Mapped[str] = mapped_column(String(32), default="", nullable=False)
    subtitle_lang: Mapped[str] = mapped_column(String(24), default="", nullable=False)
    subtitle_segments: Mapped[list] = mapped_column(JSONColumn, default=list, nullable=False)
    subtitle_plain: Mapped[str] = mapped_column(Text, default="", nullable=False)

    # Summary state machine: pending | summarizing | done | skipped | failed
    summary_status: Mapped[str] = mapped_column(String(24), default="pending", nullable=False)
    ai_teaser: Mapped[str] = mapped_column(Text, default="", nullable=False)
    ai_summary: Mapped[str] = mapped_column(Text, default="", nullable=False)
    ai_highlights: Mapped[list] = mapped_column(JSONColumn, default=list, nullable=False)
    ai_tags: Mapped[list] = mapped_column(JSONColumn, default=list, nullable=False)
    ai_model: Mapped[str] = mapped_column(String(80), default="", nullable=False)

    last_synced_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    topic_links: Mapped[list["TopicVideo"]] = relationship(
        back_populates="video", cascade="all, delete-orphan"
    )

    __table_args__ = (
        UniqueConstraint("platform", "platform_video_id", name="uq_videos_platform_vid"),
        Index("idx_videos_published_at", published_at.desc()),
        Index("idx_videos_platform_pub", "platform", published_at.desc()),
        Index("idx_videos_subtitle_status", "subtitle_status"),
        Index("idx_videos_summary_status", "summary_status"),
    )
