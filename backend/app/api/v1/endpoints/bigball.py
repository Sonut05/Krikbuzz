from typing import Any

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.api.deps import require_admin
from app.database.session import get_db
from app.models.user import User
from app.services import bigball_service

router = APIRouter(prefix="/bigball", tags=["bigball"])


@router.get("/status", summary="Check whether BigBall Data API is enabled and configured")
def get_status() -> dict[str, Any]:
    return bigball_service.get_bigball_status()


@router.get("/series", summary="List real cricket series from BigBall Data API")
async def list_series() -> dict[str, Any]:
    return {"series": await bigball_service.fetch_series()}


@router.get("/matches", summary="List real cricket matches from BigBall Data API")
async def list_matches(
    status: str | None = Query(default=None),
    date: str | None = Query(default=None, description="YYYY-MM-DD, or 'all' for unfiltered feed"),
    series_id: str | None = Query(default=None),
) -> dict[str, Any]:
    result = await bigball_service.fetch_matches(
        status_filter=status,
        date=date,
        series_id=series_id,
    )
    return {"matches": result["matches"], "date": result["date"], "source": "bigball"}


@router.get("/matches/{match_id}", summary="Get real match details from BigBall Data API")
async def get_match(match_id: str) -> dict[str, Any]:
    return await bigball_service.fetch_match_detail(match_id)


@router.get("/matches/{match_id}/state", summary="Get live match state from BigBall Data API")
async def get_match_state(match_id: str) -> dict[str, Any]:
    return await bigball_service.fetch_match_state(match_id)


@router.get("/matches/{match_id}/scorecard", summary="Get full scorecard from BigBall Data API")
async def get_match_scorecard(match_id: str) -> dict[str, Any]:
    return await bigball_service.fetch_match_scorecard(match_id)


@router.get(
    "/matches/{match_id}/deliveries",
    summary="Get ball-by-ball deliveries from BigBall Data API (Pro tier)",
)
async def get_match_deliveries(match_id: str) -> dict[str, Any]:
    return await bigball_service.fetch_match_deliveries(match_id)


@router.get("/players/{player_id}", summary="Get player profile & stats from BigBall Data API")
async def get_player(player_id: str) -> dict[str, Any]:
    return await bigball_service.fetch_player(player_id)


@router.post(
    "/matches/{match_id}/import",
    summary="Import a real BigBall match into Krikbuzz database (admin only)",
)
async def import_match(
    match_id: str,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    match = await bigball_service.import_match_into_db(db, match_id)
    return {
        "status": "ok",
        "local_match_id": match.id,
        "name": match.name,
        "venue": match.venue,
        "match_status": match.status.value,
    }
