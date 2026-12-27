"""Create AI commentary and Ask the Match conversation tables.

Revision ID: 0006_ai_commentary_and_ask
Revises: 0005_fan_chat_and_moderation
Create Date: 2026-12-23 14:36:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0006_ai_commentary_and_ask"
down_revision: str | None = "0005_fan_chat_and_moderation"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "ai_commentaries",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("match_id", sa.String(length=64), nullable=False),
        sa.Column("innings_id", sa.Integer(), nullable=True),
        sa.Column("ball_sequence", sa.Integer(), nullable=False),
        sa.Column("commentary_text", sa.Text(), nullable=False),
        sa.Column("commentary_type", sa.String(length=24), nullable=False),
        sa.Column("event_type", sa.String(length=32), nullable=False),
        sa.Column("source", sa.String(length=24), nullable=False),
        sa.Column("over_number", sa.Integer(), server_default="0", nullable=False),
        sa.Column("ball_number", sa.Integer(), server_default="0", nullable=False),
        sa.Column("batter", sa.String(length=120), nullable=True),
        sa.Column("bowler", sa.String(length=120), nullable=True),
        sa.Column("score_snapshot", sa.String(length=48), nullable=True),
        sa.Column("is_important", sa.Boolean(), server_default=sa.false(), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.ForeignKeyConstraint(
            ["innings_id"],
            ["innings.id"],
            name=op.f("fk_ai_commentaries_innings_id_innings"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["match_id"],
            ["matches.id"],
            name=op.f("fk_ai_commentaries_match_id_matches"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_ai_commentaries")),
        sa.UniqueConstraint("match_id", "ball_sequence", name="uq_ai_commentary_match_seq"),
    )
    op.create_index(op.f("ix_ai_commentaries_match_id"), "ai_commentaries", ["match_id"], unique=False)
    op.create_index(op.f("ix_ai_commentaries_innings_id"), "ai_commentaries", ["innings_id"], unique=False)
    op.create_index(
        "ix_ai_commentary_match_seq", "ai_commentaries", ["match_id", "ball_sequence"], unique=False
    )
    op.create_index(
        "ix_ai_commentary_match_important",
        "ai_commentaries",
        ["match_id", "is_important"],
        unique=False,
    )

    op.create_table(
        "ai_match_conversations",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("user_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("match_id", sa.String(length=64), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.ForeignKeyConstraint(
            ["match_id"],
            ["matches.id"],
            name=op.f("fk_ai_match_conversations_match_id_matches"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name=op.f("fk_ai_match_conversations_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_ai_match_conversations")),
    )
    op.create_index(
        op.f("ix_ai_match_conversations_user_id"), "ai_match_conversations", ["user_id"], unique=False
    )
    op.create_index(
        op.f("ix_ai_match_conversations_match_id"), "ai_match_conversations", ["match_id"], unique=False
    )
    op.create_index(
        "ix_ai_conv_user_match", "ai_match_conversations", ["user_id", "match_id"], unique=False
    )

    op.create_table(
        "ai_match_messages",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("conversation_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("role", sa.String(length=16), nullable=False),
        sa.Column("message", sa.Text(), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.ForeignKeyConstraint(
            ["conversation_id"],
            ["ai_match_conversations.id"],
            name=op.f("fk_ai_match_messages_conversation_id_ai_match_conversations"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_ai_match_messages")),
    )
    op.create_index(
        op.f("ix_ai_match_messages_conversation_id"),
        "ai_match_messages",
        ["conversation_id"],
        unique=False,
    )
    op.create_index(
        "ix_ai_msg_conv_created", "ai_match_messages", ["conversation_id", "created_at"], unique=False
    )


def downgrade() -> None:
    op.drop_index("ix_ai_msg_conv_created", table_name="ai_match_messages")
    op.drop_index(op.f("ix_ai_match_messages_conversation_id"), table_name="ai_match_messages")
    op.drop_table("ai_match_messages")

    op.drop_index("ix_ai_conv_user_match", table_name="ai_match_conversations")
    op.drop_index(op.f("ix_ai_match_conversations_match_id"), table_name="ai_match_conversations")
    op.drop_index(op.f("ix_ai_match_conversations_user_id"), table_name="ai_match_conversations")
    op.drop_table("ai_match_conversations")

    op.drop_index("ix_ai_commentary_match_important", table_name="ai_commentaries")
    op.drop_index("ix_ai_commentary_match_seq", table_name="ai_commentaries")
    op.drop_index(op.f("ix_ai_commentaries_innings_id"), table_name="ai_commentaries")
    op.drop_index(op.f("ix_ai_commentaries_match_id"), table_name="ai_commentaries")
    op.drop_table("ai_commentaries")
