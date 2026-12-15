from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Index, String, Text, func
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, BigIntPK, JSONColumn


class SyncRun(Base):
    __tablename__ = "sync_runs"

    id: Mapped[int] = mapped_column(BigIntPK, primary_key=True, autoincrement=True)
    topic_id: Mapped[int | None] = mapped_column(
        BigIntPK, ForeignKey("topics.id", ondelete="SET NULL"), nullable=True
    )
    account_id: Mapped[int | None] = mapped_column(
        BigIntPK, ForeignKey("platform_accounts.id", ondelete="SET NULL"), nullable=True
    )
    # sync | subtitle | summary | auth_refresh
    task_type: Mapped[str] = mapped_column(String(32), nullable=False)
    # running | success | partial | failed
    status: Mapped[str] = mapped_column(String(24), default="running", nullable=False)
    stats: Mapped[dict] = mapped_column(JSONColumn, default=dict, nullable=False)
    error_message: Mapped[str] = mapped_column(Text, default="", nullable=False)
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    __table_args__ = (Index("idx_sync_runs_started_at", started_at.desc()),)
