from datetime import datetime

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from lensdock.core.db import Base


class ModelCatalog(Base):
    __tablename__ = "model_catalog"

    code: Mapped[str] = mapped_column(String(50), primary_key=True)
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    provider_model: Mapped[str] = mapped_column(String(100), nullable=False)
    postprocessor: Mapped[str | None] = mapped_column(String(30), nullable=True)
    max_pixels: Mapped[int] = mapped_column(Integer, nullable=False)
    enabled: Mapped[bool] = mapped_column(Boolean, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False)


class AnalysisJob(Base):
    __tablename__ = "analysis_job"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    job_no: Mapped[str] = mapped_column(String(24), unique=True, nullable=False)
    client_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("client_app.id"), nullable=False
    )
    image_id: Mapped[str] = mapped_column(
        String(32), ForeignKey("image_asset.id"), nullable=False
    )
    model_code: Mapped[str] = mapped_column(String(50), nullable=False)
    # status: Q=queued, R=running, D=done, F=failed, C=completed
    status: Mapped[str] = mapped_column(String(1), nullable=False)
    priority: Mapped[int] = mapped_column(Integer, nullable=False)
    attempt: Mapped[int] = mapped_column(Integer, nullable=False)
    error_code: Mapped[str | None] = mapped_column(String(30), nullable=True)
    error_message: Mapped[str | None] = mapped_column(String(300), nullable=True)
    external_ref: Mapped[str | None] = mapped_column(String(64), nullable=True)
    callback_state: Mapped[str] = mapped_column(String(1), nullable=False)
    retry_of: Mapped[int | None] = mapped_column(Integer, nullable=True)
    requested_at: Mapped[datetime] = mapped_column(DateTime, nullable=False)
    started_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    finished_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)


class AnalysisResult(Base):
    __tablename__ = "analysis_result"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    job_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("analysis_job.id"), nullable=False
    )
    rank: Mapped[int] = mapped_column(Integer, nullable=False)
    label: Mapped[str] = mapped_column(String(100), nullable=False)
    score: Mapped[float] = mapped_column(Float, nullable=False)
    bbox: Mapped[str | None] = mapped_column(String(100), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, nullable=False)
