"""Create teams, players, matches, innings, and balls tables.

Revision ID: 0002_match_models
Revises: 0001_auth_users
Create Date: 2026-12-21 21:35:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0002_match_models"
down_revision: str | None = "0001_auth_users"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


match_status_enum = sa.Enum(
    "upcoming", "live", "completed", name="match_status", create_constraint=True
)
innings_status_enum = sa.Enum(
    "upcoming", "live", "completed", name="innings_status", create_constraint=True
)


def upgrade() -> None:
    op.create_table(
        "teams",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("short_name", sa.String(length=12), nullable=False),
        sa.Column("logo_url", sa.String(length=512), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_teams")),
        sa.UniqueConstraint("name", name=op.f("uq_teams_name")),
        sa.UniqueConstraint("short_name", name=op.f("uq_teams_short_name")),
    )

    op.create_table(
        "players",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("team_id", sa.String(length=64), nullable=False),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("role", sa.String(length=60), nullable=False),
        sa.Column("batting_style", sa.String(length=60), nullable=True),
        sa.Column("bowling_style", sa.String(length=60), nullable=True),
        sa.ForeignKeyConstraint(
            ["team_id"],
            ["teams.id"],
            name=op.f("fk_players_team_id_teams"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_players")),
    )
    op.create_index(op.f("ix_players_team_id"), "players", ["team_id"], unique=False)

    op.create_table(
        "matches",
        sa.Column("id", sa.String(length=64), nullable=False),
        sa.Column("name", sa.String(length=180), nullable=False),
        sa.Column("team_a", sa.String(length=64), nullable=False),
        sa.Column("team_b", sa.String(length=64), nullable=False),
        sa.Column("venue", sa.String(length=180), nullable=False),
        sa.Column("status", match_status_enum, server_default="upcoming", nullable=False),
        sa.Column("current_innings", sa.Integer(), server_default="1", nullable=False),
        sa.Column("overs_limit", sa.Integer(), server_default="20", nullable=False),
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
        sa.ForeignKeyConstraint(
            ["team_a"], ["teams.id"], name=op.f("fk_matches_team_a_teams"), ondelete="RESTRICT"
        ),
        sa.ForeignKeyConstraint(
            ["team_b"], ["teams.id"], name=op.f("fk_matches_team_b_teams"), ondelete="RESTRICT"
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_matches")),
    )
    op.create_index(op.f("ix_matches_status"), "matches", ["status"], unique=False)

    op.create_table(
        "innings",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("match_id", sa.String(length=64), nullable=False),
        sa.Column("innings_number", sa.Integer(), nullable=False),
        sa.Column("batting_team", sa.String(length=64), nullable=False),
        sa.Column("bowling_team", sa.String(length=64), nullable=False),
        sa.Column("runs", sa.Integer(), server_default="0", nullable=False),
        sa.Column("wickets", sa.Integer(), server_default="0", nullable=False),
        sa.Column("legal_balls", sa.Integer(), server_default="0", nullable=False),
        sa.Column("extras", sa.Integer(), server_default="0", nullable=False),
        sa.Column("status", innings_status_enum, server_default="upcoming", nullable=False),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(
            ["match_id"],
            ["matches.id"],
            name=op.f("fk_innings_match_id_matches"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["batting_team"],
            ["teams.id"],
            name=op.f("fk_innings_batting_team_teams"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["bowling_team"],
            ["teams.id"],
            name=op.f("fk_innings_bowling_team_teams"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_innings")),
        sa.UniqueConstraint("match_id", "innings_number", name="uq_innings_match_number"),
    )
    op.create_index(op.f("ix_innings_match_id"), "innings", ["match_id"], unique=False)

    op.create_table(
        "balls",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("match_id", sa.String(length=64), nullable=False),
        sa.Column("innings_id", sa.Integer(), nullable=False),
        sa.Column("seq", sa.Integer(), nullable=False),
        sa.Column("over_number", sa.Integer(), nullable=False),
        sa.Column("ball_number", sa.Integer(), nullable=False),
        sa.Column("batter", sa.String(length=120), nullable=False),
        sa.Column("bowler", sa.String(length=120), nullable=False),
        sa.Column("runs_batter", sa.Integer(), server_default="0", nullable=False),
        sa.Column("extras", sa.Integer(), server_default="0", nullable=False),
        sa.Column("total_runs", sa.Integer(), server_default="0", nullable=False),
        sa.Column("extra_type", sa.String(length=24), nullable=True),
        sa.Column("is_legal", sa.Boolean(), server_default=sa.true(), nullable=False),
        sa.Column("wicket", sa.Boolean(), server_default=sa.false(), nullable=False),
        sa.Column("dismissal_type", sa.String(length=40), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["match_id"],
            ["matches.id"],
            name=op.f("fk_balls_match_id_matches"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["innings_id"],
            ["innings.id"],
            name=op.f("fk_balls_innings_id_innings"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_balls")),
        sa.UniqueConstraint("match_id", "seq", name="uq_balls_match_id_seq"),
    )
    op.create_index(op.f("ix_balls_match_id"), "balls", ["match_id"], unique=False)
    op.create_index(op.f("ix_balls_innings_id"), "balls", ["innings_id"], unique=False)
    op.create_index("ix_balls_match_id_seq", "balls", ["match_id", "seq"], unique=False)


def downgrade() -> None:
    op.drop_index("ix_balls_match_id_seq", table_name="balls")
    op.drop_index(op.f("ix_balls_innings_id"), table_name="balls")
    op.drop_index(op.f("ix_balls_match_id"), table_name="balls")
    op.drop_table("balls")

    op.drop_index(op.f("ix_innings_match_id"), table_name="innings")
    op.drop_table("innings")

    op.drop_index(op.f("ix_matches_status"), table_name="matches")
    op.drop_table("matches")

    op.drop_index(op.f("ix_players_team_id"), table_name="players")
    op.drop_table("players")

    op.drop_table("teams")

    sa.Enum(name="innings_status").drop(op.get_bind(), checkfirst=True)
    sa.Enum(name="match_status").drop(op.get_bind(), checkfirst=True)
