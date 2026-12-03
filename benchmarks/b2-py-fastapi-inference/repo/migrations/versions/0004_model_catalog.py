"""model catalog and image phash

Revision ID: 0004_model_catalog
Revises: 0003_sequence_audit
Create Date: 2025-04-01 00:00:00
"""
from alembic import op
import sqlalchemy as sa

revision = "0004_model_catalog"
down_revision = "0003_sequence_audit"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "model_catalog",
        sa.Column("code", sa.String(50), primary_key=True),
        sa.Column("name", sa.String(100), nullable=False),
        sa.Column("provider_model", sa.String(100), nullable=False),
        sa.Column("postprocessor", sa.String(30), nullable=True),
        sa.Column("max_pixels", sa.Integer(), nullable=False),
        sa.Column("enabled", sa.Boolean(), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
    )
    op.add_column("image_asset", sa.Column("phash", sa.String(16), nullable=True))


def downgrade() -> None:
    op.drop_column("image_asset", "phash")
    op.drop_table("model_catalog")
