import re
import uuid
from collections import defaultdict
from datetime import UTC, date, datetime, timedelta

from fastapi import status
from sqlalchemy import case, func, or_, select
from sqlalchemy.orm import Session, selectinload

from app.core.errors import AppError
from app.models.match import (
    Ball,
    Innings,
    InningsStatus,
    Match,
    MatchFormat,
    MatchStatus,
    Player,
    Team,
)
from app.models.prediction import Prediction, PredictionStatus
from app.models.user import User, UserRole
from app.schemas.admin import (
    AdminAnalyticsResponse,
    AdminBallResponse,
    AdminDashboardResponse,
    AdminInningsResponse,
    AdminMatchCreateRequest,
    AdminMatchDetailResponse,
    AdminMatchListResponse,
    AdminMatchSummaryResponse,
    AdminMatchUpdateRequest,
    AdminPredictionItemResponse,
    AdminPredictionsResponse,
    AdminPredictionSummaryStats,
    AdminTeamInput,
    AdminTeamResponse,
    AdminUserDetailResponse,
    AdminUserListResponse,
    AdminUserPredictionItem,
    AdminUserSummaryResponse,
    MatchParticipationStat,
    RecentActivityItem,
    TrendPoint,
    UserAnalyticsStat,
)
from app.services.scoring import calculate_run_rate, format_overs
from app.simulator.generator import DEMO_MATCH_ID
from app.simulator.manager import demo_simulator

_SLUG_RE = re.compile(r"[^a-z0-9]+")

_FORMAT_DEFAULT_OVERS: dict[str, int] = {
    MatchFormat.T20.value: 20,
    MatchFormat.ODI.value: 50,
    MatchFormat.TEST.value: 90,
}


def _slugify(value: str, fallback: str = "item") -> str:
    slug = _SLUG_RE.sub("-", value.strip().lower()).strip("-")
    return (slug[:48] or fallback)


def _utc_now() -> datetime:
    return datetime.now(UTC)


def _ensure_team(db: Session, team_input: AdminTeamInput) -> Team:
    """Find an existing team by short_name or name, or create a new one."""
    existing = db.scalar(
        select(Team).where(
            or_(
                func.lower(Team.short_name) == team_input.short_name.lower(),
                func.lower(Team.name) == team_input.name.lower(),
            )
        )
    )
    if existing is not None:
        if team_input.logo_url is not None:
            existing.logo_url = team_input.logo_url
        return existing

    base_id = _slugify(team_input.short_name, fallback="team")
    team_id = base_id
    suffix = 1
    while db.get(Team, team_id) is not None:
        suffix += 1
        team_id = f"{base_id}-{suffix}"

    team = Team(
        id=team_id,
        name=team_input.name,
        short_name=team_input.short_name.upper(),
        logo_url=team_input.logo_url,
    )
    db.add(team)
    db.flush()

    # Seed lightweight placeholder squad so simulation works smoothly on new matches.
    roles = ["Batter", "Batter", "All-Rounder", "Bowler", "Bowler"]
    for idx, role in enumerate(roles, start=1):
        pid = f"{team.id}-p{idx}"
        if db.get(Player, pid) is None:
            db.add(
                Player(
                    id=pid,
                    team_id=team.id,
                    name=f"{team.short_name} Player {idx}",
                    role=role,
                )
            )
    db.flush()
    return team


def _current_innings_for(match: Match) -> Innings | None:
    if not match.innings:
        return None
    for inn in match.innings:
        if inn.innings_number == match.current_innings:
            return inn
    return match.innings[-1]


def _team_response(team_id: str, teams_map: dict[str, Team]) -> AdminTeamResponse:
    team = teams_map.get(team_id)
    if team is None:
        return AdminTeamResponse(id=team_id, name=team_id.upper(), short_name=team_id[:3].upper())
    return AdminTeamResponse(
        id=team.id,
        name=team.name,
        short_name=team.short_name,
        logo_url=team.logo_url,
    )


def _match_summary_from(
    match: Match,
    teams_map: dict[str, Team],
    last_seq: int,
    total_predictions: int,
) -> AdminMatchSummaryResponse:
    current = _current_innings_for(match)
    runs = current.runs if current else 0
    wickets = current.wickets if current else 0
    legal_balls = current.legal_balls if current else 0
    extras = current.extras if current else 0

    return AdminMatchSummaryResponse(
        id=match.id,
        name=match.name,
        venue=match.venue,
        status=match.status,
        match_format=match.match_format,
        scheduled_at=match.scheduled_at,
        is_archived=match.is_archived,
        team_a=_team_response(match.team_a, teams_map),
        team_b=_team_response(match.team_b, teams_map),
        current_innings=match.current_innings,
        overs_limit=match.overs_limit,
        score=runs,
        wickets=wickets,
        legal_balls=legal_balls,
        overs=format_overs(legal_balls),
        extras=extras,
        run_rate=calculate_run_rate(runs, legal_balls),
        last_seq=last_seq,
        simulator_state=demo_simulator.get_match_state(match.id),  # type: ignore[arg-type]
        total_predictions=total_predictions,
        created_at=match.created_at,
        updated_at=match.updated_at,
    )


def get_dashboard_overview(db: Session) -> AdminDashboardResponse:
    total_users = int(db.scalar(select(func.count(User.id))) or 0)
    active_users = int(
        db.scalar(select(func.count(User.id)).where(User.is_active.is_(True))) or 0
    )

    total_matches = int(
        db.scalar(select(func.count(Match.id)).where(Match.is_archived.is_(False))) or 0
    )
    status_rows = db.execute(
        select(Match.status, func.count(Match.id))
        .where(Match.is_archived.is_(False))
        .group_by(Match.status)
    ).all()
    status_counts = {row[0]: int(row[1]) for row in status_rows}

    total_predictions = int(db.scalar(select(func.count(Prediction.id))) or 0)
    scored_predictions = int(
        db.scalar(
            select(func.count(Prediction.id)).where(
                Prediction.status == PredictionStatus.SCORED
            )
        )
        or 0
    )
    total_prediction_points = int(
        db.scalar(select(func.coalesce(func.sum(Prediction.points), 0))) or 0
    )

    activities: list[RecentActivityItem] = []

    recent_users = list(db.scalars(select(User).order_by(User.created_at.desc()).limit(5)).all())
    for u in recent_users:
        activities.append(
            RecentActivityItem(
                id=f"user-{u.id}",
                kind="user_registered",
                title=f"New {u.role.value} joined",
                subtitle=u.name,
                timestamp=u.created_at,
            )
        )

    recent_preds = list(
        db.execute(
            select(Prediction, User.name)
            .join(User, Prediction.user_id == User.id)
            .order_by(Prediction.created_at.desc())
            .limit(5)
        ).all()
    )
    for pred, uname in recent_preds:
        activities.append(
            RecentActivityItem(
                id=f"pred-{pred.id}",
                kind="prediction_submitted",
                title=f"{uname} picked {pred.predicted_bucket}",
                subtitle=f"Match {pred.match_id} • Inn {pred.innings_number} Over {pred.over_number + 1} ({pred.status.value})",
                timestamp=pred.created_at,
            )
        )

    recent_balls = list(
        db.scalars(select(Ball).order_by(Ball.created_at.desc()).limit(5)).all()
    )
    for b in recent_balls:
        activities.append(
            RecentActivityItem(
                id=f"ball-{b.match_id}-{b.seq}",
                kind="ball_bowled",
                title=f"Ball #{b.seq} on {b.match_id}",
                subtitle=f"{b.bowler} to {b.batter} • {b.total_runs} run(s){' • WICKET' if b.wicket else ''}",
                timestamp=b.created_at,
            )
        )

    activities.sort(key=lambda item: item.timestamp, reverse=True)

    return AdminDashboardResponse(
        total_users=total_users,
        active_users=active_users,
        total_matches=total_matches,
        live_matches=status_counts.get(MatchStatus.LIVE, 0),
        upcoming_matches=status_counts.get(MatchStatus.UPCOMING, 0),
        completed_matches=status_counts.get(MatchStatus.COMPLETED, 0),
        cancelled_matches=status_counts.get(MatchStatus.CANCELLED, 0),
        total_predictions=total_predictions,
        scored_predictions=scored_predictions,
        total_prediction_points=total_prediction_points,
        recent_activity=activities[:10],
    )


def list_admin_matches(
    db: Session,
    *,
    status_filter: MatchStatus | None = None,
    search: str | None = None,
    include_archived: bool = False,
) -> AdminMatchListResponse:
    stmt = select(Match).options(selectinload(Match.innings)).order_by(Match.created_at.desc())
    if not include_archived:
        stmt = stmt.where(Match.is_archived.is_(False))
    if status_filter is not None:
        stmt = stmt.where(Match.status == status_filter)

    matches = list(db.scalars(stmt).all())
    team_ids = {tid for m in matches for tid in (m.team_a, m.team_b)}
    teams_map = (
        {t.id: t for t in db.scalars(select(Team).where(Team.id.in_(team_ids))).all()}
        if team_ids
        else {}
    )

    if search and search.strip():
        q = search.strip().lower()
        matches = [
            m
            for m in matches
            if q in m.id.lower()
            or q in m.name.lower()
            or q in m.venue.lower()
            or q in m.match_format.lower()
            or q in teams_map.get(m.team_a, Team(name="", short_name="")).name.lower()
            or q in teams_map.get(m.team_a, Team(name="", short_name="")).short_name.lower()
            or q in teams_map.get(m.team_b, Team(name="", short_name="")).name.lower()
            or q in teams_map.get(m.team_b, Team(name="", short_name="")).short_name.lower()
        ]

    match_ids = [m.id for m in matches]
    last_seqs: dict[str, int] = {}
    pred_counts: dict[str, int] = {}
    if match_ids:
        for mid, seq in db.execute(
            select(Ball.match_id, func.max(Ball.seq))
            .where(Ball.match_id.in_(match_ids))
            .group_by(Ball.match_id)
        ).all():
            last_seqs[str(mid)] = int(seq or 0)

        for mid, cnt in db.execute(
            select(Prediction.match_id, func.count(Prediction.id))
            .where(Prediction.match_id.in_(match_ids))
            .group_by(Prediction.match_id)
        ).all():
            pred_counts[str(mid)] = int(cnt or 0)

    summaries = [
        _match_summary_from(m, teams_map, last_seqs.get(m.id, 0), pred_counts.get(m.id, 0))
        for m in matches
    ]
    return AdminMatchListResponse(matches=summaries, total=len(summaries))


def get_admin_match_detail(db: Session, match_id: str) -> AdminMatchDetailResponse:
    match = db.scalar(
        select(Match).where(Match.id == match_id).options(selectinload(Match.innings))
    )
    if match is None:
        raise AppError(
            message=f"Match '{match_id}' was not found.",
            status_code=status.HTTP_404_NOT_FOUND,
            code="match_not_found",
        )

    teams_map = {
        t.id: t
        for t in db.scalars(select(Team).where(Team.id.in_({match.team_a, match.team_b}))).all()
    }
    last_seq = int(db.scalar(select(func.max(Ball.seq)).where(Ball.match_id == match.id)) or 0)
    total_preds = int(
        db.scalar(select(func.count(Prediction.id)).where(Prediction.match_id == match.id)) or 0
    )

    summary = _match_summary_from(match, teams_map, last_seq, total_preds)
    innings_list = [
        AdminInningsResponse(
            innings_number=inn.innings_number,
            batting_team=inn.batting_team,
            bowling_team=inn.bowling_team,
            runs=inn.runs,
            wickets=inn.wickets,
            legal_balls=inn.legal_balls,
            overs=format_overs(inn.legal_balls),
            extras=inn.extras,
            run_rate=calculate_run_rate(inn.runs, inn.legal_balls),
            status=inn.status,
        )
        for inn in match.innings
    ]
    recent_balls = list(
        db.scalars(
            select(Ball)
            .where(Ball.match_id == match.id)
            .order_by(Ball.seq.desc())
            .limit(20)
        ).all()
    )

    return AdminMatchDetailResponse(
        **summary.model_dump(),
        innings=innings_list,
        recent_balls=[
            AdminBallResponse(
                seq=b.seq,
                innings_id=b.innings_id,
                over_number=b.over_number,
                ball_number=b.ball_number,
                batter=b.batter,
                bowler=b.bowler,
                runs_batter=b.runs_batter,
                extras=b.extras,
                total_runs=b.total_runs,
                extra_type=b.extra_type,
                is_legal=b.is_legal,
                wicket=b.wicket,
                dismissal_type=b.dismissal_type,
                created_at=b.created_at,
            )
            for b in recent_balls
        ],
    )


def create_admin_match(db: Session, payload: AdminMatchCreateRequest) -> AdminMatchDetailResponse:
    team_a = _ensure_team(db, payload.team_a)
    team_b = _ensure_team(db, payload.team_b)

    if payload.id:
        match_id = payload.id.lower()
        if db.get(Match, match_id) is not None:
            raise AppError(
                message=f"Match ID '{match_id}' already exists.",
                status_code=status.HTTP_409_CONFLICT,
                code="match_id_exists",
            )
    else:
        base = _slugify(f"{team_a.short_name}-vs-{team_b.short_name}", fallback="match")
        match_id = f"{base}-{uuid.uuid4().hex[:6]}"

    fmt = payload.match_format.value
    overs_limit = payload.overs_limit or _FORMAT_DEFAULT_OVERS.get(fmt, 20)
    match_name = payload.name or f"{team_a.name} vs {team_b.name} ({fmt})"
    now = _utc_now()

    match = Match(
        id=match_id,
        name=match_name,
        team_a=team_a.id,
        team_b=team_b.id,
        venue=payload.venue,
        status=payload.status,
        current_innings=1,
        overs_limit=overs_limit,
        match_format=fmt,
        scheduled_at=payload.scheduled_at,
        is_archived=False,
        created_at=now,
        updated_at=now,
    )
    db.add(match)
    db.flush()

    innings_status = (
        InningsStatus.LIVE if payload.status == MatchStatus.LIVE else InningsStatus.UPCOMING
    )
    db.add(
        Innings(
            match_id=match.id,
            innings_number=1,
            batting_team=team_a.id,
            bowling_team=team_b.id,
            status=innings_status,
            started_at=now if innings_status == InningsStatus.LIVE else None,
        )
    )
    db.commit()
    return get_admin_match_detail(db, match.id)


def update_admin_match(
    db: Session, match_id: str, payload: AdminMatchUpdateRequest
) -> AdminMatchDetailResponse:
    match = db.get(Match, match_id)
    if match is None:
        raise AppError(
            message=f"Match '{match_id}' was not found.",
            status_code=status.HTTP_404_NOT_FOUND,
            code="match_not_found",
        )

    if payload.team_a is not None:
        team_a = _ensure_team(db, payload.team_a)
        match.team_a = team_a.id
    if payload.team_b is not None:
        team_b = _ensure_team(db, payload.team_b)
        match.team_b = team_b.id
    if match.team_a == match.team_b:
        raise AppError(
            message="Team 1 and Team 2 must be different teams.",
            status_code=status.HTTP_400_BAD_REQUEST,
            code="invalid_teams",
        )

    if payload.name is not None:
        match.name = payload.name
    if payload.venue is not None:
        match.venue = payload.venue
    if payload.scheduled_at is not None:
        match.scheduled_at = payload.scheduled_at
    if payload.match_format is not None:
        match.match_format = payload.match_format.value
    if payload.overs_limit is not None:
        match.overs_limit = payload.overs_limit
    if payload.status is not None:
        match.status = payload.status

    match.updated_at = _utc_now()
    db.commit()
    return get_admin_match_detail(db, match.id)


async def archive_or_delete_admin_match(
    db: Session, match_id: str, *, permanent: bool = False
) -> dict[str, str]:
    match = db.get(Match, match_id)
    if match is None:
        raise AppError(
            message=f"Match '{match_id}' was not found.",
            status_code=status.HTTP_404_NOT_FOUND,
            code="match_not_found",
        )

    if permanent and match.id == DEMO_MATCH_ID:
        raise AppError(
            message="The primary 'demo' match cannot be permanently deleted. Archive it instead.",
            status_code=status.HTTP_409_CONFLICT,
            code="cannot_delete_demo",
        )

    await demo_simulator.stop_match(match_id)

    if permanent:
        db.delete(match)
        db.commit()
        return {"status": "ok", "action": "deleted", "match_id": match_id}

    match.is_archived = True
    if match.status == MatchStatus.LIVE:
        match.status = MatchStatus.CANCELLED
    match.updated_at = _utc_now()
    db.commit()
    return {"status": "ok", "action": "archived", "match_id": match_id}


def list_admin_users(
    db: Session,
    *,
    search: str | None = None,
    role: UserRole | None = None,
    is_active: bool | None = None,
    limit: int = 20,
    offset: int = 0,
) -> AdminUserListResponse:
    stmt = select(User).order_by(User.created_at.desc())
    if role is not None:
        stmt = stmt.where(User.role == role)
    if is_active is not None:
        stmt = stmt.where(User.is_active.is_(is_active))
    if search and search.strip():
        pattern = f"%{search.strip().lower()}%"
        stmt = stmt.where(
            or_(func.lower(User.name).like(pattern), func.lower(User.email).like(pattern))
        )

    all_users = list(db.scalars(stmt).all())
    total = len(all_users)
    page_users = all_users[offset : offset + limit]

    stats_map: dict[uuid.UUID, tuple[int, int, int]] = {}
    if page_users:
        uids = [u.id for u in page_users]
        correct_expr = func.sum(case((Prediction.points == 10, 1), else_=0))
        rows = db.execute(
            select(
                Prediction.user_id,
                func.count(Prediction.id),
                correct_expr,
                func.coalesce(func.sum(Prediction.points), 0),
            )
            .where(Prediction.user_id.in_(uids))
            .group_by(Prediction.user_id)
        ).all()
        for uid, cnt, corr, pts in rows:
            stats_map[uid] = (int(cnt or 0), int(corr or 0), int(pts or 0))

    items = [
        AdminUserSummaryResponse(
            id=u.id,
            name=u.name,
            email=u.email,
            role=u.role,
            is_active=u.is_active,
            created_at=u.created_at,
            updated_at=u.updated_at,
            total_predictions=stats_map.get(u.id, (0, 0, 0))[0],
            correct_predictions=stats_map.get(u.id, (0, 0, 0))[1],
            total_points=stats_map.get(u.id, (0, 0, 0))[2],
        )
        for u in page_users
    ]
    return AdminUserListResponse(users=items, total=total, limit=limit, offset=offset)


def get_admin_user_detail(db: Session, user_id: uuid.UUID) -> AdminUserDetailResponse:
    user = db.get(User, user_id)
    if user is None:
        raise AppError(
            message="User not found.",
            status_code=status.HTTP_404_NOT_FOUND,
            code="user_not_found",
        )

    correct_expr = func.sum(case((Prediction.points == 10, 1), else_=0))
    row = db.execute(
        select(
            func.count(Prediction.id),
            correct_expr,
            func.coalesce(func.sum(Prediction.points), 0),
        ).where(Prediction.user_id == user.id)
    ).one()

    recent_preds = list(
        db.scalars(
            select(Prediction)
            .where(Prediction.user_id == user.id)
            .order_by(Prediction.created_at.desc())
            .limit(20)
        ).all()
    )

    return AdminUserDetailResponse(
        id=user.id,
        name=user.name,
        email=user.email,
        role=user.role,
        is_active=user.is_active,
        created_at=user.created_at,
        updated_at=user.updated_at,
        total_predictions=int(row[0] or 0),
        correct_predictions=int(row[1] or 0),
        total_points=int(row[2] or 0),
        recent_predictions=[
            AdminUserPredictionItem(
                id=p.id,
                match_id=p.match_id,
                innings_number=p.innings_number,
                over_number=p.over_number,
                predicted_bucket=p.predicted_bucket,
                actual_runs=p.actual_runs,
                points=p.points,
                status=p.status,
                created_at=p.created_at,
            )
            for p in recent_preds
        ],
    )


def update_admin_user_status(
    db: Session,
    *,
    target_user_id: uuid.UUID,
    is_active: bool,
    actor_user: User,
) -> AdminUserSummaryResponse:
    if target_user_id == actor_user.id and not is_active:
        raise AppError(
            message="Administrators cannot deactivate their own account.",
            status_code=status.HTTP_400_BAD_REQUEST,
            code="cannot_deactivate_self",
        )
    user = db.get(User, target_user_id)
    if user is None:
        raise AppError(
            message="User not found.",
            status_code=status.HTTP_404_NOT_FOUND,
            code="user_not_found",
        )
    user.is_active = is_active
    user.updated_at = _utc_now()
    db.commit()
    db.refresh(user)
    detail = get_admin_user_detail(db, user.id)
    return AdminUserSummaryResponse(**detail.model_dump(exclude={"recent_predictions"}))


def update_admin_user_role(
    db: Session,
    *,
    target_user_id: uuid.UUID,
    role: UserRole,
    actor_user: User,
) -> AdminUserSummaryResponse:
    if target_user_id == actor_user.id and role != UserRole.ADMIN:
        raise AppError(
            message="Administrators cannot remove their own admin role.",
            status_code=status.HTTP_400_BAD_REQUEST,
            code="cannot_demote_self",
        )
    user = db.get(User, target_user_id)
    if user is None:
        raise AppError(
            message="User not found.",
            status_code=status.HTTP_404_NOT_FOUND,
            code="user_not_found",
        )
    user.role = role
    user.updated_at = _utc_now()
    db.commit()
    db.refresh(user)
    detail = get_admin_user_detail(db, user.id)
    return AdminUserSummaryResponse(**detail.model_dump(exclude={"recent_predictions"}))


def list_admin_predictions(
    db: Session,
    *,
    match_id: str | None = None,
    user_id: uuid.UUID | None = None,
    status_filter: PredictionStatus | None = None,
    limit: int = 25,
    offset: int = 0,
) -> AdminPredictionsResponse:
    base_filters = []
    if match_id:
        base_filters.append(Prediction.match_id == match_id)
    if user_id:
        base_filters.append(Prediction.user_id == user_id)

    summary_stmt = select(
        func.count(Prediction.id),
        func.sum(case((Prediction.status == PredictionStatus.PENDING, 1), else_=0)),
        func.sum(case((Prediction.status == PredictionStatus.LOCKED, 1), else_=0)),
        func.sum(case((Prediction.status == PredictionStatus.SCORED, 1), else_=0)),
        func.sum(case((Prediction.points == 10, 1), else_=0)),
        func.coalesce(func.sum(Prediction.points), 0),
    )
    if base_filters:
        summary_stmt = summary_stmt.where(*base_filters)
    s_row = db.execute(summary_stmt).one()
    summary = AdminPredictionSummaryStats(
        total=int(s_row[0] or 0),
        pending=int(s_row[1] or 0),
        locked=int(s_row[2] or 0),
        scored=int(s_row[3] or 0),
        correct=int(s_row[4] or 0),
        total_points_awarded=int(s_row[5] or 0),
    )

    row_stmt = (
        select(Prediction, User.name, User.email, Match.name)
        .join(User, Prediction.user_id == User.id)
        .join(Match, Prediction.match_id == Match.id)
        .order_by(Prediction.created_at.desc())
    )
    all_filters = list(base_filters)
    if status_filter is not None:
        all_filters.append(Prediction.status == status_filter)
    if all_filters:
        row_stmt = row_stmt.where(*all_filters)

    all_rows = db.execute(row_stmt).all()
    total = len(all_rows)
    page_rows = all_rows[offset : offset + limit]

    items = [
        AdminPredictionItemResponse(
            id=pred.id,
            user_id=pred.user_id,
            user_name=uname,
            user_email=uemail,
            match_id=pred.match_id,
            match_name=mname,
            innings_number=pred.innings_number,
            over_number=pred.over_number,
            predicted_bucket=pred.predicted_bucket,
            actual_runs=pred.actual_runs,
            points=pred.points,
            status=pred.status,
            created_at=pred.created_at,
            updated_at=pred.updated_at,
        )
        for pred, uname, uemail, mname in page_rows
    ]

    return AdminPredictionsResponse(
        summary=summary,
        predictions=items,
        total=total,
        limit=limit,
        offset=offset,
    )


def get_admin_analytics(
    db: Session,
    *,
    days: int = 30,
    start_date: date | None = None,
    end_date: date | None = None,
) -> AdminAnalyticsResponse:
    today = _utc_now().date()
    end = end_date or today
    start = start_date or (end - timedelta(days=max(1, days) - 1))
    if start > end:
        raise AppError(
            message="start_date must be on or before end_date.",
            status_code=status.HTTP_400_BAD_REQUEST,
            code="invalid_date_range",
        )

    start_dt = datetime.combine(start, datetime.min.time(), tzinfo=UTC)
    end_dt = datetime.combine(end, datetime.max.time(), tzinfo=UTC)

    # User registration trends grouped in Python for cross-dialect (Postgres + SQLite) safety.
    reg_buckets: dict[str, int] = defaultdict(int)
    for created_at in db.scalars(
        select(User.created_at).where(User.created_at >= start_dt, User.created_at <= end_dt)
    ).all():
        key = created_at.date().isoformat()
        reg_buckets[key] += 1

    # Prediction activity trends.
    pred_buckets: dict[str, list[int]] = defaultdict(lambda: [0, 0])
    for created_at, pts in db.execute(
        select(Prediction.created_at, Prediction.points).where(
            Prediction.created_at >= start_dt, Prediction.created_at <= end_dt
        )
    ).all():
        key = created_at.date().isoformat()
        pred_buckets[key][0] += 1
        pred_buckets[key][1] += int(pts or 0)

    span_days = (end - start).days + 1
    user_trends: list[TrendPoint] = []
    pred_trends: list[TrendPoint] = []
    for i in range(min(span_days, 90)):
        d = (start + timedelta(days=i)).isoformat()
        user_trends.append(TrendPoint(date=d, count=reg_buckets.get(d, 0)))
        pc, pp = pred_buckets.get(d, [0, 0])
        pred_trends.append(TrendPoint(date=d, count=pc, points=pp))

    # Match-wise participation stats.
    part_rows = db.execute(
        select(
            Match.id,
            Match.name,
            Match.status,
            func.count(Prediction.id),
            func.count(func.distinct(Prediction.user_id)),
            func.coalesce(func.sum(Prediction.points), 0),
        )
        .outerjoin(Prediction, Match.id == Prediction.match_id)
        .where(Match.is_archived.is_(False))
        .group_by(Match.id, Match.name, Match.status)
        .order_by(func.count(Prediction.id).desc())
    ).all()
    match_participation = [
        MatchParticipationStat(
            match_id=row[0],
            match_name=row[1],
            status=row[2],
            total_predictions=int(row[3] or 0),
            unique_users=int(row[4] or 0),
            points_awarded=int(row[5] or 0),
        )
        for row in part_rows
    ]

    # Top active and top performing users.
    correct_expr = func.sum(case((Prediction.points == 10, 1), else_=0))
    user_rows = db.execute(
        select(
            User.id,
            User.name,
            User.role,
            func.count(Prediction.id).label("pred_cnt"),
            correct_expr.label("corr_cnt"),
            func.coalesce(func.sum(Prediction.points), 0).label("pts"),
        )
        .join(Prediction, User.id == Prediction.user_id)
        .group_by(User.id, User.name, User.role)
    ).all()

    all_user_stats = [
        UserAnalyticsStat(
            user_id=r[0],
            display_name=r[1],
            role=r[2],
            total_predictions=int(r[3] or 0),
            correct_predictions=int(r[4] or 0),
            total_points=int(r[5] or 0),
        )
        for r in user_rows
    ]
    most_active = sorted(
        all_user_stats, key=lambda x: (-x.total_predictions, -x.total_points, x.display_name)
    )[:10]
    top_performing = sorted(
        all_user_stats, key=lambda x: (-x.total_points, -x.correct_predictions, x.display_name)
    )[:10]

    return AdminAnalyticsResponse(
        days=span_days,
        start_date=start.isoformat(),
        end_date=end.isoformat(),
        user_registration_trends=user_trends,
        prediction_activity_trends=pred_trends,
        match_participation=match_participation,
        most_active_users=most_active,
        top_performing_users=top_performing,
    )
