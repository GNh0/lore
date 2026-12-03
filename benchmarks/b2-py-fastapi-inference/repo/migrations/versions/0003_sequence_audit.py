"""job sequence and audit log

Revision ID: 0003_sequence_audit
Revises: 0002_webhooks
Create Date: 2025-03-01 00:00:00
"""
from alembic import op
import sqlalchemy as sa

revision = "0003_sequence_audit"
down_revision = "0002_webhooks"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "job_sequence",
        sa.Column("seq_date", sa.String(8), primary_key=True),
        sa.Column("last_no", sa.Integer(), nullable=False),
    )
    op.create_table(
        "audit_log",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("actor", sa.String(50), nullable=False),
        sa.Column("action", sa.String(50), nullable=False),
        sa.Column("target_type", sa.String(30), nullable=False),
        sa.Column("target_id", sa.String(64), nullable=False),
        sa.Column("detail", sa.String(500), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("audit_log")
    op.drop_table("job_sequence")
