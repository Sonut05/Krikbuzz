from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.models.match import Ball, Innings, Match, Team


class MatchRepository:
    """Read helpers for matches, teams, innings, and balls."""

    def __init__(self, db: Session) -> None:
        self.db = db

    def list_matches(self) -> list[Match]:
        stmt = (
            select(Match)
            .where(Match.is_archived.is_(False))
            .options(selectinload(Match.innings))
            .order_by(Match.created_at.desc())
        )
        return list(self.db.scalars(stmt).all())

    def get_match(self, match_id: str) -> Match | None:
        stmt = (
            select(Match)
            .where(Match.id == match_id)
            .options(selectinload(Match.innings))
        )
        return self.db.scalar(stmt)

    def get_teams_map(self, team_ids: set[str]) -> dict[str, Team]:
        if not team_ids:
            return {}
        stmt = select(Team).where(Team.id.in_(team_ids))
        teams = list(self.db.scalars(stmt).all())
        return {team.id: team for team in teams}

    def get_last_seq(self, match_id: str) -> int:
        stmt = select(func.max(Ball.seq)).where(Ball.match_id == match_id)
        return int(self.db.scalar(stmt) or 0)

    def get_last_seqs_for_matches(self, match_ids: list[str]) -> dict[str, int]:
        if not match_ids:
            return {}
        stmt = (
            select(Ball.match_id, func.max(Ball.seq))
            .where(Ball.match_id.in_(match_ids))
            .group_by(Ball.match_id)
        )
        rows = self.db.execute(stmt).all()
        return {str(mid): int(seq or 0) for mid, seq in rows}

    def list_balls_since(
        self,
        match_id: str,
        *,
        since: int = 0,
        limit: int = 100,
    ) -> list[tuple[Ball, int]]:
        """Return (Ball, innings_number) rows with seq > since in ascending seq order."""
        stmt = (
            select(Ball, Innings.innings_number)
            .join(Innings, Ball.innings_id == Innings.id)
            .where(Ball.match_id == match_id, Ball.seq > since)
            .order_by(Ball.seq.asc())
            .limit(limit)
        )
        return [(row[0], int(row[1])) for row in self.db.execute(stmt).all()]
