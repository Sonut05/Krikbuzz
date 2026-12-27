"""Extend matches table with format, scheduled_at, is_archived, and cancelled status.

Revision ID: 0004_admin_match_fields
Revises: 0003_predictions
Create Date: 2026-12-23 14:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0004_admin_match_fields"
down_revision: str | None = "0003_predictions"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        with op.get_context().autocommit_block():
            op.execute("ALTER TYPE match_status ADD VALUE IF NOT EXISTS 'cancelled'")

    op.add_column(
        "matches",
        sa.Column("match_format", sa.String(length=16), server_default="T20", nullable=False),
    )
    op.add_column(
        "matches",
        sa.Column("scheduled_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "matches",
        sa.Column("is_archived", sa.Boolean(), server_default=sa.false(), nullable=False),
    )
    op.create_check_constraint(
        op.f("ck_matches_valid_match_format"),
        "matches",
        "match_format IN ('T20', 'ODI', 'Test')",
    )
    op.create_index(op.f("ix_matches_is_archived"), "matches", ["is_archived"], unique=False)


def downgrade() -> None:
    op.drop_index(op.f("ix_matches_is_archived"), table_name="matches")
    op.drop_constraint(op.f("ck_matches_valid_match_format"), "matches", type_="check")
    op.drop_column("matches", "is_archived")
    op.drop_column("matches", "scheduled_at")
    op.drop_column("matches", "match_format")
    # Note: PostgreSQL does not support removing an enum value via ALTER TYPE without recreation.
