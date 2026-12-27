from typing import Any

from app.models.match import Ball, Innings
from app.services.scoring import calculate_run_rate, format_overs


def ball_to_ws_event(ball: Ball, innings: Innings | None = None) -> dict[str, Any]:
    """Serialize a persisted Ball row into the Step 4 WebSocket JSON event contract.

    Never includes credentials, tokens, or internal exception details.
    """
    payload: dict[str, Any] = {
        "type": "ball",
        "seq": ball.seq,
        "match_id": ball.match_id,
        "innings_id": ball.innings_id,
        "over_number": ball.over_number,
        "ball_number": ball.ball_number,
        "batter": ball.batter,
        "bowler": ball.bowler,
        "runs_batter": ball.runs_batter,
        "extras": ball.extras,
        "total_runs": ball.total_runs,
        "extra_type": ball.extra_type,
        "is_legal": ball.is_legal,
        "wicket": ball.wicket,
        "dismissal_type": ball.dismissal_type,
        "created_at": ball.created_at.isoformat(),
    }

    if innings is not None:
        payload.update(
            {
                "innings_number": innings.innings_number,
                "score": innings.runs,
                "wickets": innings.wickets,
                "legal_balls": innings.legal_balls,
                "innings_extras": innings.extras,
                "overs": format_overs(innings.legal_balls),
                "run_rate": calculate_run_rate(innings.runs, innings.legal_balls),
                "batting_team": innings.batting_team,
                "bowling_team": innings.bowling_team,
            }
        )

    return payload
