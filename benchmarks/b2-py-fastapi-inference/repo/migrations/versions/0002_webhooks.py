"""webhooks and client contact_email

Revision ID: 0002_webhooks
Revises: 0001_initial
Create Date: 2025-02-01 00:00:00
"""
from alembic import op
import sqlalchemy as sa

revision = "0002_webhooks"
down_revision = "0001_initial"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "webhook_subscription",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("client_id", sa.Integer(), sa.ForeignKey("client_app.id"), nullable=False),
        sa.Column("target_url", sa.String(500), nullable=False),
        sa.Column("secret", sa.String(64), nullable=False),
        sa.Column("events", sa.String(200), nullable=False),
        sa.Column("status", sa.String(1), nullable=False),
        sa.Column("fail_count", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), nullable=True),
    )
    op.create_table(
        "webhook_delivery",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column(
            "subscription_id",
            sa.Integer(),
            sa.ForeignKey("webhook_subscription.id"),
            nullable=False,
        ),
        sa.Column("job_id", sa.Integer(), sa.ForeignKey("analysis_job.id"), nullable=True),
        sa.Column("event", sa.String(40), nullable=False),
        sa.Column("payload", sa.Text(), nullable=False),
        sa.Column("status", sa.String(1), nullable=False),
        sa.Column("attempt", sa.Integer(), nullable=False),
        sa.Column("response_code", sa.Integer(), nullable=True),
        sa.Column("last_error", sa.String(200), nullable=True),
        sa.Column("next_retry_at", sa.DateTime(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("delivered_at", sa.DateTime(), nullable=True),
    )
    op.add_column("client_app", sa.Column("contact_email", sa.String(200), nullable=True))


def downgrade() -> None:
    op.drop_column("client_app", "contact_email")
    op.drop_table("webhook_delivery")
    op.drop_table("webhook_subscription")
