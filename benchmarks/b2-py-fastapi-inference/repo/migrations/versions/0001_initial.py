"""initial tables

Revision ID: 0001_initial
Revises:
Create Date: 2025-01-10 00:00:00
"""
from alembic import op
import sqlalchemy as sa

revision = "0001_initial"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "client_app",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("code", sa.String(12), nullable=False, unique=True),
        sa.Column("name", sa.String(100), nullable=False),
        sa.Column("api_key_hash", sa.String(64), nullable=False, unique=True),
        sa.Column("status", sa.String(1), nullable=False),
        sa.Column("plan", sa.String(1), nullable=False),
        sa.Column("monthly_quota", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), nullable=True),
    )
    op.create_table(
        "image_asset",
        sa.Column("id", sa.String(32), primary_key=True),
        sa.Column("client_id", sa.Integer(), sa.ForeignKey("client_app.id"), nullable=False),
        sa.Column("object_key", sa.String(300), nullable=False),
        sa.Column("thumb_key", sa.String(300), nullable=True),
        sa.Column("original_name", sa.String(255), nullable=True),
        sa.Column("label", sa.String(100), nullable=True),
        sa.Column("content_type", sa.String(50), nullable=False),
        sa.Column("size_bytes", sa.Integer(), nullable=False),
        sa.Column("width", sa.Integer(), nullable=True),
        sa.Column("height", sa.Integer(), nullable=True),
        sa.Column("sha256", sa.String(64), nullable=False),
        sa.Column("status", sa.String(1), nullable=False),
        sa.Column("expires_at", sa.DateTime(), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("deleted_at", sa.DateTime(), nullable=True),
    )
    op.create_table(
        "analysis_job",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("job_no", sa.String(24), nullable=False, unique=True),
        sa.Column("client_id", sa.Integer(), sa.ForeignKey("client_app.id"), nullable=False),
        sa.Column("image_id", sa.String(32), sa.ForeignKey("image_asset.id"), nullable=False),
        sa.Column("model_code", sa.String(50), nullable=False),
        sa.Column("status", sa.String(1), nullable=False),
        sa.Column("priority", sa.Integer(), nullable=False),
        sa.Column("attempt", sa.Integer(), nullable=False),
        sa.Column("error_code", sa.String(30), nullable=True),
        sa.Column("error_message", sa.String(300), nullable=True),
        sa.Column("external_ref", sa.String(64), nullable=True),
        sa.Column("callback_state", sa.String(1), nullable=False),
        sa.Column("requested_at", sa.DateTime(), nullable=False),
        sa.Column("started_at", sa.DateTime(), nullable=True),
        sa.Column("finished_at", sa.DateTime(), nullable=True),
    )
    op.create_table(
        "analysis_result",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("job_id", sa.Integer(), sa.ForeignKey("analysis_job.id"), nullable=False),
        sa.Column("rank", sa.Integer(), nullable=False),
        sa.Column("label", sa.String(100), nullable=False),
        sa.Column("score", sa.Float(), nullable=False),
        sa.Column("bbox", sa.String(100), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("analysis_result")
    op.drop_table("analysis_job")
    op.drop_table("image_asset")
    op.drop_table("client_app")
