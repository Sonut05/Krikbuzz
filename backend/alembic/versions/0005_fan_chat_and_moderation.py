"""Create fan chat and AI moderation tables.

Revision ID: 0005_fan_chat_and_moderation
Revises: 0004_admin_match_fields
Create Date: 2026-12-23 14:30:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0005_fan_chat_and_moderation"
down_revision: str | None = "0004_admin_match_fields"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


moderation_status_enum = sa.Enum(
    "APPROVED", "FLAGGED", "BLOCKED", name="chat_moderation_status", create_constraint=True
)
report_status_enum = sa.Enum(
    "PENDING", "ACTIONED", "DISMISSED", "APPROVED", name="chat_report_status", create_constraint=True
)
restriction_type_enum = sa.Enum(
    "WARNING", "MUTE", "SUSPENDED", name="chat_restriction_type", create_constraint=True
)


def upgrade() -> None:
    op.create_table(
        "chat_rooms",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("match_id", sa.String(length=64), nullable=False),
        sa.Column("is_active", sa.Boolean(), server_default=sa.true(), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.ForeignKeyConstraint(
            ["match_id"], ["matches.id"], name=op.f("fk_chat_rooms_match_id_matches"), ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_chat_rooms")),
    )
    op.create_index(op.f("ix_chat_rooms_match_id"), "chat_rooms", ["match_id"], unique=True)

    op.create_table(
        "chat_messages",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("room_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("user_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("reply_to_id", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column("client_msg_id", sa.String(length=64), nullable=True),
        sa.Column("seq", sa.Integer(), nullable=False),
        sa.Column("content", sa.Text(), nullable=False),
        sa.Column("moderation_status", moderation_status_enum, server_default="APPROVED", nullable=False),
        sa.Column("is_deleted", sa.Boolean(), server_default=sa.false(), nullable=False),
        sa.Column("deleted_by_id", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.ForeignKeyConstraint(
            ["room_id"], ["chat_rooms.id"], name=op.f("fk_chat_messages_room_id_chat_rooms"), ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], name=op.f("fk_chat_messages_user_id_users"), ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["reply_to_id"],
            ["chat_messages.id"],
            name=op.f("fk_chat_messages_reply_to_id_chat_messages"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["deleted_by_id"],
            ["users.id"],
            name=op.f("fk_chat_messages_deleted_by_id_users"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_chat_messages")),
        sa.UniqueConstraint("room_id", "seq", name="uq_chat_messages_room_seq"),
        sa.UniqueConstraint("room_id", "user_id", "client_msg_id", name="uq_chat_messages_client_id"),
    )
    op.create_index(op.f("ix_chat_messages_room_id"), "chat_messages", ["room_id"], unique=False)
    op.create_index(op.f("ix_chat_messages_user_id"), "chat_messages", ["user_id"], unique=False)
    op.create_index(
        op.f("ix_chat_messages_moderation_status"), "chat_messages", ["moderation_status"], unique=False
    )
    op.create_index(
        "ix_chat_messages_room_status_seq",
        "chat_messages",
        ["room_id", "moderation_status", "seq"],
        unique=False,
    )

    op.create_table(
        "chat_message_reactions",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("message_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("user_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("emoji", sa.String(length=16), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.ForeignKeyConstraint(
            ["message_id"],
            ["chat_messages.id"],
            name=op.f("fk_chat_message_reactions_message_id_chat_messages"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name=op.f("fk_chat_message_reactions_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_chat_message_reactions")),
        sa.UniqueConstraint("message_id", "user_id", "emoji", name="uq_chat_reaction_msg_user_emoji"),
    )
    op.create_index(
        op.f("ix_chat_message_reactions_message_id"),
        "chat_message_reactions",
        ["message_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_chat_message_reactions_user_id"),
        "chat_message_reactions",
        ["user_id"],
        unique=False,
    )

    op.create_table(
        "chat_reports",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("message_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("reporter_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("category", sa.String(length=40), nullable=False),
        sa.Column("details", sa.Text(), nullable=True),
        sa.Column("status", report_status_enum, server_default="PENDING", nullable=False),
        sa.Column("reviewed_by_id", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column("resolution_note", sa.Text(), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.ForeignKeyConstraint(
            ["message_id"],
            ["chat_messages.id"],
            name=op.f("fk_chat_reports_message_id_chat_messages"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["reporter_id"],
            ["users.id"],
            name=op.f("fk_chat_reports_reporter_id_users"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["reviewed_by_id"],
            ["users.id"],
            name=op.f("fk_chat_reports_reviewed_by_id_users"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_chat_reports")),
        sa.UniqueConstraint("message_id", "reporter_id", name="uq_chat_reports_msg_reporter"),
    )
    op.create_index(op.f("ix_chat_reports_message_id"), "chat_reports", ["message_id"], unique=False)
    op.create_index(op.f("ix_chat_reports_reporter_id"), "chat_reports", ["reporter_id"], unique=False)
    op.create_index(op.f("ix_chat_reports_status"), "chat_reports", ["status"], unique=False)
    op.create_index(
        "ix_chat_reports_status_category", "chat_reports", ["status", "category"], unique=False
    )

    op.create_table(
        "chat_moderation_logs",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("message_id", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column("user_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("actor_id", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column("source", sa.String(length=24), nullable=False),
        sa.Column("moderation_status", sa.String(length=24), nullable=False),
        sa.Column("category", sa.String(length=64), nullable=False),
        sa.Column("toxicity_score", sa.Float(), server_default="0", nullable=False),
        sa.Column("confidence_score", sa.Float(), server_default="1", nullable=False),
        sa.Column("reason", sa.Text(), nullable=False),
        sa.Column("recommended_action", sa.String(length=32), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.ForeignKeyConstraint(
            ["message_id"],
            ["chat_messages.id"],
            name=op.f("fk_chat_moderation_logs_message_id_chat_messages"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name=op.f("fk_chat_moderation_logs_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["actor_id"],
            ["users.id"],
            name=op.f("fk_chat_moderation_logs_actor_id_users"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_chat_moderation_logs")),
    )
    op.create_index(
        op.f("ix_chat_moderation_logs_message_id"),
        "chat_moderation_logs",
        ["message_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_chat_moderation_logs_user_id"), "chat_moderation_logs", ["user_id"], unique=False
    )
    op.create_index(
        "ix_chat_mod_logs_created_at", "chat_moderation_logs", ["created_at"], unique=False
    )

    op.create_table(
        "chat_user_restrictions",
        sa.Column("id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("user_id", sa.Uuid(as_uuid=True), nullable=False),
        sa.Column("restriction_type", restriction_type_enum, nullable=False),
        sa.Column("reason", sa.Text(), nullable=False),
        sa.Column("issued_by_id", sa.Uuid(as_uuid=True), nullable=True),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("is_active", sa.Boolean(), server_default=sa.true(), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name=op.f("fk_chat_user_restrictions_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["issued_by_id"],
            ["users.id"],
            name=op.f("fk_chat_user_restrictions_issued_by_id_users"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_chat_user_restrictions")),
    )
    op.create_index(
        op.f("ix_chat_user_restrictions_user_id"), "chat_user_restrictions", ["user_id"], unique=False
    )
    op.create_index(
        op.f("ix_chat_user_restrictions_restriction_type"),
        "chat_user_restrictions",
        ["restriction_type"],
        unique=False,
    )
    op.create_index(
        "ix_chat_restrictions_user_active",
        "chat_user_restrictions",
        ["user_id", "is_active"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index("ix_chat_restrictions_user_active", table_name="chat_user_restrictions")
    op.drop_index(op.f("ix_chat_user_restrictions_restriction_type"), table_name="chat_user_restrictions")
    op.drop_index(op.f("ix_chat_user_restrictions_user_id"), table_name="chat_user_restrictions")
    op.drop_table("chat_user_restrictions")

    op.drop_index("ix_chat_mod_logs_created_at", table_name="chat_moderation_logs")
    op.drop_index(op.f("ix_chat_moderation_logs_user_id"), table_name="chat_moderation_logs")
    op.drop_index(op.f("ix_chat_moderation_logs_message_id"), table_name="chat_moderation_logs")
    op.drop_table("chat_moderation_logs")

    op.drop_index("ix_chat_reports_status_category", table_name="chat_reports")
    op.drop_index(op.f("ix_chat_reports_status"), table_name="chat_reports")
    op.drop_index(op.f("ix_chat_reports_reporter_id"), table_name="chat_reports")
    op.drop_index(op.f("ix_chat_reports_message_id"), table_name="chat_reports")
    op.drop_table("chat_reports")

    op.drop_index(op.f("ix_chat_message_reactions_user_id"), table_name="chat_message_reactions")
    op.drop_index(op.f("ix_chat_message_reactions_message_id"), table_name="chat_message_reactions")
    op.drop_table("chat_message_reactions")

    op.drop_index("ix_chat_messages_room_status_seq", table_name="chat_messages")
    op.drop_index(op.f("ix_chat_messages_moderation_status"), table_name="chat_messages")
    op.drop_index(op.f("ix_chat_messages_user_id"), table_name="chat_messages")
    op.drop_index(op.f("ix_chat_messages_room_id"), table_name="chat_messages")
    op.drop_table("chat_messages")

    op.drop_index(op.f("ix_chat_rooms_match_id"), table_name="chat_rooms")
    op.drop_table("chat_rooms")

    sa.Enum(name="chat_restriction_type").drop(op.get_bind(), checkfirst=True)
    sa.Enum(name="chat_report_status").drop(op.get_bind(), checkfirst=True)
    sa.Enum(name="chat_moderation_status").drop(op.get_bind(), checkfirst=True)
