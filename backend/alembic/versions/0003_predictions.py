"""Create predictions table with uniqueness constraint and indexes.

Revision ID: 0003_predictions
Revises: 0002_match_models
Create Date: 2026-12-21 21:45:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0003_predictions"
down_revision: str | None = "0002_match_models"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


prediction_status_enum = sa.Enum(
    "pending", "locked", "scored", name="prediction_status", create_constraint=True
)


def upgrade() -> None:
    op.create_table(
        "predictions",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("user_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("match_id", sa.String(length=64), nullable=False),
        sa.Column("innings_number", sa.Integer(), nullable=False),
        sa.Column("over_number", sa.Integer(), nullable=False),
        sa.Column("predicted_bucket", sa.String(length=16), nullable=False),
        sa.Column("actual_runs", sa.Integer(), nullable=True),
        sa.Column("points", sa.Integer(), server_default="0", nullable=False),
        sa.Column("status", prediction_status_enum, server_default="pending", nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.CheckConstraint(
            "predicted_bucket IN ('0-5', '6-10', '11+')",
            name=op.f("ck_predictions_valid_bucket"),
        ),
        sa.ForeignKeyConstraint(
            ["match_id"],
            ["matches.id"],
            name=op.f("fk_predictions_match_id_matches"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name=op.f("fk_predictions_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_predictions")),
        sa.UniqueConstraint(
            "user_id",
            "match_id",
            "innings_number",
            "over_number",
            name="uq_predictions_user_match_inn_over",
        ),
    )
    op.create_index(op.f("ix_predictions_user_id"), "predictions", ["user_id"], unique=False)
    op.create_index(op.f("ix_predictions_match_id"), "predictions", ["match_id"], unique=False)
    op.create_index(op.f("ix_predictions_status"), "predictions", ["status"], unique=False)
    op.create_index(
        "ix_predictions_match_inn_over_status",
        "predictions",
        ["match_id", "innings_number", "over_number", "status"],
        unique=False,
    )
    op.create_index(
        "ix_predictions_match_user_points",
        "predictions",
        ["match_id", "user_id", "points"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index("ix_predictions_match_user_points", table_name="predictions")
    op.drop_index("ix_predictions_match_inn_over_status", table_name="predictions")
    op.drop_index(op.f("ix_predictions_status"), table_name="predictions")
    op.drop_index(op.f("ix_predictions_match_id"), table_name="predictions")
    op.drop_index(op.f("ix_predictions_user_id"), table_name="predictions")
    op.drop_table("predictions")
    sa.Enum(name="prediction_status").drop(op.get_bind(), checkfirst=True)
