from datetime import datetime

from sqlalchemy import (
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, BigIntPK, JSONColumn


class Topic(Base):
    __tablename__ = "topics"

    id: Mapped[int] = mapped_column(BigIntPK, primary_key=True, autoincrement=True)
    slug: Mapped[str] = mapped_column(String(80), unique=True, nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="", nullable=False)
    icon: Mapped[str] = mapped_column(String(32), default="film", nullable=False)
    accent_color: Mapped[str] = mapped_column(String(24), default="#b42344", nullable=False)
    rule_config: Mapped[dict] = mapped_column(JSONColumn, default=dict, nullable=False)
    ai_prompt_override: Mapped[str] = mapped_column(Text, default="", nullable=False)
    sync_interval_min: Mapped[int] = mapped_column(Integer, default=30, nullable=False)
    enabled: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    sort_order: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    last_synced_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    video_links: Mapped[list["TopicVideo"]] = relationship(
        back_populates="topic", cascade="all, delete-orphan"
    )


class TopicVideo(Base):
    __tablename__ = "topic_videos"

    topic_id: Mapped[int] = mapped_column(
        BigIntPK, ForeignKey("topics.id", ondelete="CASCADE"), primary_key=True
    )
    video_id: Mapped[int] = mapped_column(
        BigIntPK, ForeignKey("videos.id", ondelete="CASCADE"), primary_key=True
    )
    match_source: Mapped[str] = mapped_column(String(32), default="search", nullable=False)
    match_detail: Mapped[dict] = mapped_column(JSONColumn, default=dict, nullable=False)
    is_excluded: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    exclude_reason: Mapped[str] = mapped_column(String(255), default="", nullable=False)
    is_pinned: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    manual_override: Mapped[str] = mapped_column(String(24), default="none", nullable=False)
    relevance_score: Mapped[float] = mapped_column(Float, default=1.0, nullable=False)
    added_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    topic: Mapped["Topic"] = relationship(back_populates="video_links")
    video: Mapped["Video"] = relationship(back_populates="topic_links")

    __table_args__ = (
        Index("idx_topic_videos_topic_excluded_pinned", "topic_id", "is_excluded", "is_pinned"),
        Index("idx_topic_videos_video_excluded", "video_id", "is_excluded"),
    )
