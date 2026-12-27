import uuid
from datetime import date

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.api.deps import require_admin
from app.core.errors import AppError
from app.database.session import get_db
from app.models.match import Match, MatchStatus
from app.models.prediction import PredictionStatus
from app.models.user import User, UserRole
from app.schemas.admin import (
    AdminAnalyticsResponse,
    AdminDashboardResponse,
    AdminMatchCreateRequest,
    AdminMatchDetailResponse,
    AdminMatchListResponse,
    AdminMatchUpdateRequest,
    AdminPredictionsResponse,
    AdminSimulatorControlResponse,
    AdminUserDetailResponse,
    AdminUserListResponse,
    AdminUserRoleUpdateRequest,
    AdminUserStatusUpdateRequest,
    AdminUserSummaryResponse,
)
from app.services.admin_service import (
    archive_or_delete_admin_match,
    create_admin_match,
    get_admin_analytics,
    get_admin_match_detail,
    get_admin_user_detail,
    get_dashboard_overview,
    list_admin_matches,
    list_admin_predictions,
    list_admin_users,
    update_admin_match,
    update_admin_user_role,
    update_admin_user_status,
)
from app.simulator.manager import demo_simulator

router = APIRouter(
    prefix="/admin",
    tags=["admin"],
    dependencies=[Depends(require_admin)],
)


@router.get("/dashboard", response_model=AdminDashboardResponse, summary="Admin KPI overview")
def admin_dashboard(db: Session = Depends(get_db)) -> AdminDashboardResponse:
    return get_dashboard_overview(db)


@router.get("/matches", response_model=AdminMatchListResponse, summary="List all matches")
def admin_list_matches(
    status_filter: MatchStatus | None = Query(default=None, alias="status"),
    search: str | None = Query(default=None),
    include_archived: bool = Query(default=False),
    db: Session = Depends(get_db),
) -> AdminMatchListResponse:
    return list_admin_matches(
        db,
        status_filter=status_filter,
        search=search,
        include_archived=include_archived,
    )


@router.post(
    "/matches",
    response_model=AdminMatchDetailResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a new match",
)
def admin_create_match(
    payload: AdminMatchCreateRequest,
    db: Session = Depends(get_db),
) -> AdminMatchDetailResponse:
    return create_admin_match(db, payload)


@router.get(
    "/matches/{match_id}",
    response_model=AdminMatchDetailResponse,
    summary="Get match detail for admin",
)
def admin_get_match(
    match_id: str,
    db: Session = Depends(get_db),
) -> AdminMatchDetailResponse:
    return get_admin_match_detail(db, match_id)


@router.put(
    "/matches/{match_id}",
    response_model=AdminMatchDetailResponse,
    summary="Update match details",
)
def admin_update_match(
    match_id: str,
    payload: AdminMatchUpdateRequest,
    db: Session = Depends(get_db),
) -> AdminMatchDetailResponse:
    return update_admin_match(db, match_id, payload)


@router.delete(
    "/matches/{match_id}",
    summary="Archive (or permanently delete) a match safely",
)
async def admin_delete_match(
    match_id: str,
    permanent: bool = Query(default=False),
    db: Session = Depends(get_db),
) -> dict[str, str]:
    return await archive_or_delete_admin_match(db, match_id, permanent=permanent)


@router.post(
    "/matches/{match_id}/start",
    response_model=AdminSimulatorControlResponse,
    summary="Start match simulation",
)
async def admin_start_match(
    match_id: str,
    db: Session = Depends(get_db),
) -> AdminSimulatorControlResponse:
    match = db.get(Match, match_id)
    if match is None:
        raise AppError(
            message=f"Match '{match_id}' was not found.",
            status_code=status.HTTP_404_NOT_FOUND,
            code="match_not_found",
        )
    if match.is_archived or match.status in (MatchStatus.CANCELLED, MatchStatus.COMPLETED):
        raise AppError(
            message=f"Cannot start simulation for a {match.status.value} or archived match.",
            status_code=status.HTTP_409_CONFLICT,
            code="invalid_match_state",
        )
    match.status = MatchStatus.LIVE
    db.commit()
    sim_state = await demo_simulator.start_match(match_id)
    return AdminSimulatorControlResponse(
        match_id=match_id,
        match_status=match.status,
        simulator_state=sim_state,  # type: ignore[arg-type]
        message=f"Simulation started for match '{match_id}'.",
    )


@router.post(
    "/matches/{match_id}/pause",
    response_model=AdminSimulatorControlResponse,
    summary="Pause match simulation",
)
def admin_pause_match(
    match_id: str,
    db: Session = Depends(get_db),
) -> AdminSimulatorControlResponse:
    match = db.get(Match, match_id)
    if match is None:
        raise AppError(
            message=f"Match '{match_id}' was not found.",
            status_code=status.HTTP_404_NOT_FOUND,
            code="match_not_found",
        )
    sim_state = demo_simulator.pause_match(match_id)
    return AdminSimulatorControlResponse(
        match_id=match_id,
        match_status=match.status,
        simulator_state=sim_state,  # type: ignore[arg-type]
        message=f"Simulation state is now '{sim_state}' for match '{match_id}'.",
    )


@router.post(
    "/matches/{match_id}/resume",
    response_model=AdminSimulatorControlResponse,
    summary="Resume match simulation",
)
def admin_resume_match(
    match_id: str,
    db: Session = Depends(get_db),
) -> AdminSimulatorControlResponse:
    match = db.get(Match, match_id)
    if match is None:
        raise AppError(
            message=f"Match '{match_id}' was not found.",
            status_code=status.HTTP_404_NOT_FOUND,
            code="match_not_found",
        )
    sim_state = demo_simulator.resume_match(match_id)
    return AdminSimulatorControlResponse(
        match_id=match_id,
        match_status=match.status,
        simulator_state=sim_state,  # type: ignore[arg-type]
        message=f"Simulation state is now '{sim_state}' for match '{match_id}'.",
    )


@router.post(
    "/matches/{match_id}/stop",
    response_model=AdminSimulatorControlResponse,
    summary="Stop match simulation safely",
)
async def admin_stop_match(
    match_id: str,
    db: Session = Depends(get_db),
) -> AdminSimulatorControlResponse:
    match = db.get(Match, match_id)
    if match is None:
        raise AppError(
            message=f"Match '{match_id}' was not found.",
            status_code=status.HTTP_404_NOT_FOUND,
            code="match_not_found",
        )
    sim_state = await demo_simulator.stop_match(match_id)
    return AdminSimulatorControlResponse(
        match_id=match_id,
        match_status=match.status,
        simulator_state=sim_state,  # type: ignore[arg-type]
        message=f"Simulation stopped safely for match '{match_id}'.",
    )


@router.get("/users", response_model=AdminUserListResponse, summary="List users with stats")
def admin_list_users(
    search: str | None = Query(default=None),
    role: UserRole | None = Query(default=None),
    is_active: bool | None = Query(default=None),
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> AdminUserListResponse:
    return list_admin_users(
        db,
        search=search,
        role=role,
        is_active=is_active,
        limit=limit,
        offset=offset,
    )


@router.get("/users/{user_id}", response_model=AdminUserDetailResponse, summary="Get user detail")
def admin_get_user(
    user_id: uuid.UUID,
    db: Session = Depends(get_db),
) -> AdminUserDetailResponse:
    return get_admin_user_detail(db, user_id)


@router.patch(
    "/users/{user_id}/status",
    response_model=AdminUserSummaryResponse,
    summary="Activate or deactivate a user account",
)
def admin_update_user_status(
    user_id: uuid.UUID,
    payload: AdminUserStatusUpdateRequest,
    actor: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> AdminUserSummaryResponse:
    return update_admin_user_status(
        db,
        target_user_id=user_id,
        is_active=payload.is_active,
        actor_user=actor,
    )


@router.patch(
    "/users/{user_id}/role",
    response_model=AdminUserSummaryResponse,
    summary="Change a user's RBAC role",
)
def admin_update_user_role(
    user_id: uuid.UUID,
    payload: AdminUserRoleUpdateRequest,
    actor: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> AdminUserSummaryResponse:
    return update_admin_user_role(
        db,
        target_user_id=user_id,
        role=payload.role,
        actor_user=actor,
    )


@router.get(
    "/predictions",
    response_model=AdminPredictionsResponse,
    summary="Monitor predictions and scoring results",
)
def admin_list_predictions(
    match_id: str | None = Query(default=None),
    user_id: uuid.UUID | None = Query(default=None),
    status_filter: PredictionStatus | None = Query(default=None, alias="status"),
    limit: int = Query(default=25, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
) -> AdminPredictionsResponse:
    return list_admin_predictions(
        db,
        match_id=match_id,
        user_id=user_id,
        status_filter=status_filter,
        limit=limit,
        offset=offset,
    )


@router.get(
    "/analytics",
    response_model=AdminAnalyticsResponse,
    summary="Platform analytics and trends",
)
def admin_analytics(
    days: int = Query(default=30, ge=1, le=90),
    start_date: date | None = Query(default=None),
    end_date: date | None = Query(default=None),
    db: Session = Depends(get_db),
) -> AdminAnalyticsResponse:
    return get_admin_analytics(
        db,
        days=days,
        start_date=start_date,
        end_date=end_date,
    )
