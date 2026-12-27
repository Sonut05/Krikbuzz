from collections import defaultdict

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import require_admin
from app.core.errors import AppError
from app.database.session import get_db
from app.models.match import Ball, Innings, Match, MatchStatus, Team
from app.models.user import User
from app.repositories.match_repository import MatchRepository
from app.schemas.match import (
    BallItemResponse,
    BallsListResponse,
    FallOfWicketItem,
    InningsScorecard,
    InningsSummary,
    MatchDetailResponse,
    MatchScorecardResponse,
    MatchSummaryResponse,
    ScorecardBatterRow,
    ScorecardBowlerRow,
    ScorecardExtrasBreakdown,
    SimulateBallRequest,
    SimulateBallResponse,
    TeamSummary,
)
from app.services.ai_commentary import commentary_worker
from app.services.scoring import DeliveryInput, calculate_run_rate, format_overs
from app.simulator.engine import step_match_delivery
from app.websockets.events import ball_to_ws_event
from app.websockets.manager import ws_manager

router = APIRouter(prefix="/matches", tags=["matches"])


def _team_summary(team_id: str, teams_map: dict[str, Team]) -> TeamSummary:
    team = teams_map.get(team_id)
    if team is None:
        return TeamSummary(id=team_id, name=team_id.upper(), short_name=team_id[:3].upper())
    return TeamSummary.model_validate(team)


def _innings_summary(innings: Innings) -> InningsSummary:
    return InningsSummary(
        innings_number=innings.innings_number,
        batting_team=innings.batting_team,
        bowling_team=innings.bowling_team,
        runs=innings.runs,
        wickets=innings.wickets,
        legal_balls=innings.legal_balls,
        overs=format_overs(innings.legal_balls),
        extras=innings.extras,
        run_rate=calculate_run_rate(innings.runs, innings.legal_balls),
        status=innings.status,
    )


def _current_innings_for(match: Match) -> Innings | None:
    if not match.innings:
        return None
    for inn in match.innings:
        if inn.innings_number == match.current_innings:
            return inn
    return match.innings[-1]


def _ball_item(ball: Ball, innings_number: int) -> BallItemResponse:
    return BallItemResponse(
        seq=ball.seq,
        innings=innings_number,
        over=ball.over_number,
        ball=ball.ball_number,
        runs=ball.runs_batter,
        totalRuns=ball.total_runs,
        extras=ball.extras,
        extraType=ball.extra_type,
        wicket=ball.wicket,
        dismissalType=ball.dismissal_type,
        isLegal=ball.is_legal,
        batter=ball.batter,
        bowler=ball.bowler,
        createdAt=ball.created_at,
    )


@router.get("", response_model=list[MatchSummaryResponse], summary="List available matches")
def list_matches(db: Session = Depends(get_db)) -> list[MatchSummaryResponse]:
    repo = MatchRepository(db)
    matches = repo.list_matches()
    team_ids = {tid for m in matches for tid in (m.team_a, m.team_b)}
    teams_map = repo.get_teams_map(team_ids)
    last_seqs = repo.get_last_seqs_for_matches([m.id for m in matches])

    results: list[MatchSummaryResponse] = []
    for match in matches:
        current = _current_innings_for(match)
        runs = current.runs if current else 0
        wickets = current.wickets if current else 0
        legal_balls = current.legal_balls if current else 0
        extras = current.extras if current else 0

        results.append(
            MatchSummaryResponse(
                id=match.id,
                name=match.name,
                venue=match.venue,
                status=match.status,
                team_a=_team_summary(match.team_a, teams_map),
                team_b=_team_summary(match.team_b, teams_map),
                current_innings=match.current_innings,
                score=runs,
                wickets=wickets,
                legal_balls=legal_balls,
                overs=format_overs(legal_balls),
                extras=extras,
                run_rate=calculate_run_rate(runs, legal_balls),
                overs_limit=match.overs_limit,
                last_seq=last_seqs.get(match.id, 0),
                updated_at=match.updated_at,
            )
        )
    return results


@router.get("/{match_id}", response_model=MatchDetailResponse, summary="Get match details")
def get_match_detail(match_id: str, db: Session = Depends(get_db)) -> MatchDetailResponse:
    repo = MatchRepository(db)
    match = repo.get_match(match_id)
    if match is None:
        raise AppError(
            message=f"Match '{match_id}' was not found.",
            status_code=status.HTTP_404_NOT_FOUND,
            code="match_not_found",
        )

    teams_map = repo.get_teams_map({match.team_a, match.team_b})
    last_seq = repo.get_last_seq(match.id)
    innings_list = [_innings_summary(inn) for inn in match.innings]
    current = _current_innings_for(match)
    current_summary = _innings_summary(current) if current else None

    target: int | None = None
    if current and current.innings_number % 2 == 0:
        for inn in match.innings:
            if inn.innings_number == current.innings_number - 1:
                target = inn.runs + 1
                break

    runs = current_summary.runs if current_summary else 0
    wickets = current_summary.wickets if current_summary else 0
    legal_balls = current_summary.legal_balls if current_summary else 0
    extras = current_summary.extras if current_summary else 0

    return MatchDetailResponse(
        id=match.id,
        name=match.name,
        venue=match.venue,
        status=match.status,
        team_a=_team_summary(match.team_a, teams_map),
        team_b=_team_summary(match.team_b, teams_map),
        current_innings=match.current_innings,
        score=runs,
        wickets=wickets,
        legal_balls=legal_balls,
        overs=format_overs(legal_balls),
        extras=extras,
        run_rate=calculate_run_rate(runs, legal_balls),
        overs_limit=match.overs_limit,
        last_seq=last_seq,
        updated_at=match.updated_at,
        target=target,
        innings=innings_list,
        current_innings_summary=current_summary,
    )


@router.get(
    "/{match_id}/balls",
    response_model=BallsListResponse,
    summary="Get match deliveries after sequence cursor",
)
def get_match_balls(
    match_id: str,
    since: int = Query(default=0, ge=0, description="Return balls with seq > since"),
    limit: int = Query(default=100, ge=1, le=500, description="Maximum batch size"),
    db: Session = Depends(get_db),
) -> BallsListResponse:
    repo = MatchRepository(db)
    if repo.get_match(match_id) is None:
        raise AppError(
            message=f"Match '{match_id}' was not found.",
            status_code=status.HTTP_404_NOT_FOUND,
            code="match_not_found",
        )

    rows = repo.list_balls_since(match_id, since=since, limit=limit)
    return BallsListResponse(balls=[_ball_item(ball, inn_num) for ball, inn_num in rows])


@router.post(
    "/{match_id}/simulate",
    response_model=SimulateBallResponse,
    status_code=status.HTTP_200_OK,
    summary="Simulate a single delivery (admin only)",
)
def simulate_delivery(
    match_id: str,
    payload: SimulateBallRequest | None = None,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
) -> SimulateBallResponse:
    repo = MatchRepository(db)
    if repo.get_match(match_id) is None:
        raise AppError(
            message=f"Match '{match_id}' was not found.",
            status_code=status.HTTP_404_NOT_FOUND,
            code="match_not_found",
        )

    override: DeliveryInput | None = None
    if payload is not None:
        override = DeliveryInput(
            batter=payload.batter or "Admin Batter",
            bowler=payload.bowler or "Admin Bowler",
            runs_batter=payload.runs_batter,
            extra_type=payload.extra_type,
            extra_runs=payload.extra_runs,
            wicket=payload.wicket,
            dismissal_type=payload.dismissal_type,
        )

    result = step_match_delivery(db, match_id, delivery=override, continuous_demo=True)
    match_row = db.get(Match, result.match_id)
    match_completed = bool(match_row is not None and match_row.status == MatchStatus.COMPLETED)
    event = ball_to_ws_event(result.ball, result.innings)
    try:
        ws_manager.publish_threadsafe(event)
        if result.scored_over_number is not None:
            ws_manager.publish_threadsafe(
                {
                    "type": "prediction_scored",
                    "match_id": result.match_id,
                    "innings_number": result.innings_number,
                    "over_number": result.scored_over_number,
                }
            )
        commentary_worker.enqueue_threadsafe(
            match_id=result.match_id,
            ball_seq=result.ball.seq,
            over_completed=bool(result.scored.over_completed),
            innings_completed=bool(result.scored.innings_completed),
            match_completed=match_completed,
        )
    except Exception:
        pass

    return SimulateBallResponse(
        matchId=result.match_id,
        ball=_ball_item(result.ball, result.innings_number),
        score=result.scored.new_runs,
        wickets=result.scored.new_wickets,
        overs=format_overs(result.scored.new_legal_balls),
        runRate=calculate_run_rate(result.scored.new_runs, result.scored.new_legal_balls),
    )


@router.get(
    "/{match_id}/scorecard",
    response_model=MatchScorecardResponse,
    summary="Get full batting and bowling scorecard derived from persisted deliveries",
)
def get_match_scorecard(match_id: str, db: Session = Depends(get_db)) -> MatchScorecardResponse:
    repo = MatchRepository(db)
    match = repo.get_match(match_id)
    if match is None:
        raise AppError(
            message=f"Match '{match_id}' was not found.",
            status_code=status.HTTP_404_NOT_FOUND,
            code="match_not_found",
        )

    innings_scorecards: list[InningsScorecard] = []
    for inn in sorted(match.innings, key=lambda i: i.innings_number):
        balls = list(
            db.scalars(
                select(Ball)
                .where(Ball.match_id == match_id, Ball.innings_id == inn.id)
                .order_by(Ball.seq.asc())
            ).all()
        )

        bat_order: list[str] = []
        bat_map: dict[str, list[int]] = defaultdict(lambda: [0, 0, 0, 0])  # r, b, 4s, 6s
        bat_dismissal: dict[str, str] = {}

        bowl_order: list[str] = []
        bowl_map: dict[str, list[int]] = defaultdict(lambda: [0, 0, 0])  # runs, legal_balls, wkts
        over_bowler_stats: dict[tuple[int, str], list[int]] = defaultdict(lambda: [0, 0])  # runs, legal

        extras = ScorecardExtrasBreakdown()
        fow: list[FallOfWicketItem] = []
        running_score = 0
        running_wickets = 0
        running_legal = 0

        for b in balls:
            if b.batter not in bat_map:
                bat_order.append(b.batter)
            if b.bowler not in bowl_map:
                bowl_order.append(b.bowler)

            if b.extra_type != "wide":
                bat_map[b.batter][1] += 1
            bat_map[b.batter][0] += b.runs_batter
            if b.runs_batter == 4:
                bat_map[b.batter][2] += 1
            elif b.runs_batter == 6:
                bat_map[b.batter][3] += 1

            charged = b.runs_batter + (b.extras if b.extra_type in ("wide", "no_ball") else 0)
            bowl_map[b.bowler][0] += charged
            over_bowler_stats[(b.over_number, b.bowler)][0] += charged
            if b.is_legal:
                bowl_map[b.bowler][1] += 1
                over_bowler_stats[(b.over_number, b.bowler)][1] += 1
                running_legal += 1

            if b.extra_type == "wide":
                extras.wides += b.extras
            elif b.extra_type == "no_ball":
                extras.no_balls += b.extras
            elif b.extra_type == "bye":
                extras.byes += b.extras
            elif b.extra_type == "leg_bye":
                extras.leg_byes += b.extras
            extras.total += b.extras

            running_score += b.total_runs
            if b.wicket:
                running_wickets += 1
                d_label = (b.dismissal_type or "out").replace("_", " ")
                bat_dismissal[b.batter] = (
                    f"{d_label} b {b.bowler}" if b.dismissal_type != "run_out" else d_label
                )
                if b.dismissal_type != "run_out":
                    bowl_map[b.bowler][2] += 1
                fow.append(
                    FallOfWicketItem(
                        wicket_number=running_wickets,
                        batter=b.batter,
                        score=running_score,
                        overs=format_overs(running_legal),
                    )
                )

        maidens_by_bowler: dict[str, int] = defaultdict(int)
        for (_ov, bname), (ov_runs, ov_legal) in over_bowler_stats.items():
            if ov_legal >= 6 and ov_runs == 0:
                maidens_by_bowler[bname] += 1

        batting_rows = [
            ScorecardBatterRow(
                name=name,
                runs=bat_map[name][0],
                balls=bat_map[name][1],
                fours=bat_map[name][2],
                sixes=bat_map[name][3],
                strike_rate=(
                    round((bat_map[name][0] / bat_map[name][1]) * 100.0, 1)
                    if bat_map[name][1] > 0
                    else 0.0
                ),
                is_out=name in bat_dismissal,
                dismissal=bat_dismissal.get(name),
            )
            for name in bat_order
        ]

        bowling_rows = [
            ScorecardBowlerRow(
                name=name,
                overs=format_overs(bowl_map[name][1]),
                legal_balls=bowl_map[name][1],
                maidens=maidens_by_bowler[name],
                runs=bowl_map[name][0],
                wickets=bowl_map[name][2],
                economy=(
                    round(bowl_map[name][0] / (bowl_map[name][1] / 6.0), 2)
                    if bowl_map[name][1] > 0
                    else 0.0
                ),
            )
            for name in bowl_order
        ]

        innings_scorecards.append(
            InningsScorecard(
                innings_number=inn.innings_number,
                batting_team=inn.batting_team,
                bowling_team=inn.bowling_team,
                runs=inn.runs,
                wickets=inn.wickets,
                overs=format_overs(inn.legal_balls),
                run_rate=calculate_run_rate(inn.runs, inn.legal_balls),
                status=inn.status,
                extras=extras,
                batting=batting_rows,
                bowling=bowling_rows,
                fall_of_wickets=fow,
            )
        )

    return MatchScorecardResponse(match_id=match_id, innings=innings_scorecards)
