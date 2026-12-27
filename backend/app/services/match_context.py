import time
from collections import defaultdict
from dataclasses import dataclass
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.match import Ball, Innings, Match, Team
from app.services.scoring import calculate_run_rate, format_overs

# Lightweight TTL cache keyed by match_id -> (cached_at, last_seq, context_dict)
_CONTEXT_CACHE: dict[str, tuple[float, int, dict[str, Any]]] = {}


def invalidate_match_context_cache(match_id: str | None = None) -> None:
    if match_id is None:
        _CONTEXT_CACHE.clear()
    else:
        _CONTEXT_CACHE.pop(match_id, None)


@dataclass(frozen=True)
class BatterStats:
    name: str
    runs: int
    balls: int
    fours: int
    sixes: int

    @property
    def strike_rate(self) -> float:
        return round((self.runs / self.balls) * 100.0, 1) if self.balls > 0 else 0.0

    def to_dict(self) -> dict[str, Any]:
        return {
            "name": self.name,
            "runs": self.runs,
            "balls": self.balls,
            "fours": self.fours,
            "sixes": self.sixes,
            "strike_rate": self.strike_rate,
        }


def build_match_context(db: Session, match_id: str, *, use_cache: bool = True) -> dict[str, Any] | None:
    """Compute a verified, token-efficient match context dict from existing DB tables."""
    match = db.get(Match, match_id)
    if match is None:
        return None

    last_seq = int(db.scalar(select(func.max(Ball.seq)).where(Ball.match_id == match_id)) or 0)
    now_mono = time.monotonic()
    if use_cache and match_id in _CONTEXT_CACHE:
        cached_at, cached_seq, cached_ctx = _CONTEXT_CACHE[match_id]
        if (
            cached_seq == last_seq
            and (now_mono - cached_at) <= settings.ai_context_cache_ttl_seconds
        ):
            return cached_ctx

    teams_map = {
        t.id: t
        for t in db.scalars(select(Team).where(Team.id.in_({match.team_a, match.team_b}))).all()
    }
    innings_rows = list(
        db.scalars(
            select(Innings)
            .where(Innings.match_id == match_id)
            .order_by(Innings.innings_number.asc())
        ).all()
    )
    current_inn: Innings | None = None
    for inn in innings_rows:
        if inn.innings_number == match.current_innings:
            current_inn = inn
            break
    if current_inn is None and innings_rows:
        current_inn = innings_rows[-1]

    batting_team = teams_map.get(current_inn.batting_team) if current_inn else teams_map.get(match.team_a)
    bowling_team = teams_map.get(current_inn.bowling_team) if current_inn else teams_map.get(match.team_b)

    target: int | None = None
    if current_inn and current_inn.innings_number % 2 == 0:
        for inn in innings_rows:
            if inn.innings_number == current_inn.innings_number - 1:
                target = inn.runs + 1
                break

    current_balls: list[Ball] = []
    if current_inn is not None:
        current_balls = list(
            db.scalars(
                select(Ball)
                .where(Ball.match_id == match_id, Ball.innings_id == current_inn.id)
                .order_by(Ball.seq.asc())
            ).all()
        )

    # Batting & bowling aggregations from persisted deliveries.
    bat_map: dict[str, list[int]] = defaultdict(lambda: [0, 0, 0, 0])  # runs, balls, 4s, 6s
    bowl_map: dict[str, list[int]] = defaultdict(lambda: [0, 0, 0])  # runs, legal_balls, wickets
    over_totals: dict[int, list[int]] = defaultdict(lambda: [0, 0])  # runs, wickets

    partnership_runs = 0
    partnership_balls = 0
    turning_points: list[str] = []

    for b in current_balls:
        # Batter stats (wides don't count as balls faced).
        if b.extra_type != "wide":
            bat_map[b.batter][1] += 1
        bat_map[b.batter][0] += b.runs_batter
        if b.runs_batter == 4:
            bat_map[b.batter][2] += 1
        elif b.runs_batter == 6:
            bat_map[b.batter][3] += 1

        # Bowler stats (byes & leg-byes aren't charged to bowler; run-outs aren't bowler wickets).
        charged_runs = b.runs_batter + (b.extras if b.extra_type in ("wide", "no_ball") else 0)
        bowl_map[b.bowler][0] += charged_runs
        if b.is_legal:
            bowl_map[b.bowler][1] += 1
        if b.wicket and b.dismissal_type != "run_out":
            bowl_map[b.bowler][2] += 1

        over_totals[b.over_number][0] += b.total_runs
        if b.wicket:
            over_totals[b.over_number][1] += 1
            partnership_runs = 0
            partnership_balls = 0
            turning_points.append(
                f"Over {b.over_number}.{b.ball_number}: {b.bowler} dismissed {b.batter} ({b.dismissal_type or 'out'})."
            )
        else:
            partnership_runs += b.total_runs
            if b.is_legal:
                partnership_balls += 1
            if b.runs_batter == 6:
                turning_points.append(
                    f"Over {b.over_number}.{b.ball_number}: {b.batter} hit a six off {b.bowler}."
                )

    top_batters = sorted(
        [
            BatterStats(name=n, runs=v[0], balls=v[1], fours=v[2], sixes=v[3]).to_dict()
            for n, v in bat_map.items()
        ],
        key=lambda x: (-x["runs"], -x["strike_rate"], x["name"]),
    )[:5]

    best_bowlers = sorted(
        [
            {
                "name": n,
                "runs_conceded": v[0],
                "legal_balls": v[1],
                "overs": format_overs(v[1]),
                "wickets": v[2],
                "economy": calculate_run_rate(v[0], v[1]),
            }
            for n, v in bowl_map.items()
        ],
        key=lambda x: (-x["wickets"], x["economy"], x["name"]),
    )[:5]

    last_five_overs = [
        {"over": ov + 1, "runs": over_totals[ov][0], "wickets": over_totals[ov][1]}
        for ov in sorted(over_totals.keys())[-5:]
    ]

    recent_events = [
        {
            "seq": b.seq,
            "over": f"{b.over_number}.{b.ball_number}",
            "batter": b.batter,
            "bowler": b.bowler,
            "total_runs": b.total_runs,
            "runs_batter": b.runs_batter,
            "extra_type": b.extra_type,
            "wicket": b.wicket,
            "dismissal_type": b.dismissal_type,
        }
        for b in current_balls[-12:]
    ]

    score = current_inn.runs if current_inn else 0
    wickets = current_inn.wickets if current_inn else 0
    legal_balls = current_inn.legal_balls if current_inn else 0
    extras = current_inn.extras if current_inn else 0
    crr = calculate_run_rate(score, legal_balls)

    max_balls = match.overs_limit * 6
    balls_remaining = max(0, max_balls - legal_balls)
    required_runs = max(0, target - score) if target is not None else None
    rrr = (
        round((required_runs / (balls_remaining / 6.0)), 2)
        if (required_runs is not None and balls_remaining > 0)
        else None
    )

    last_ball = current_balls[-1] if current_balls else None

    ctx: dict[str, Any] = {
        "match_id": match.id,
        "match_name": match.name,
        "venue": match.venue,
        "status": match.status.value,
        "match_format": match.match_format,
        "overs_limit": match.overs_limit,
        "team_a": {"id": match.team_a, "name": teams_map[match.team_a].name if match.team_a in teams_map else match.team_a, "short_name": teams_map[match.team_a].short_name if match.team_a in teams_map else match.team_a.upper()},
        "team_b": {"id": match.team_b, "name": teams_map[match.team_b].name if match.team_b in teams_map else match.team_b, "short_name": teams_map[match.team_b].short_name if match.team_b in teams_map else match.team_b.upper()},
        "current_innings": current_inn.innings_number if current_inn else 1,
        "batting_team": batting_team.name if batting_team else match.team_a,
        "batting_short": batting_team.short_name if batting_team else match.team_a.upper(),
        "bowling_team": bowling_team.name if bowling_team else match.team_b,
        "bowling_short": bowling_team.short_name if bowling_team else match.team_b.upper(),
        "score": score,
        "wickets": wickets,
        "legal_balls": legal_balls,
        "overs": format_overs(legal_balls),
        "extras": extras,
        "run_rate": crr,
        "target": target,
        "required_runs": required_runs,
        "balls_remaining": balls_remaining,
        "required_run_rate": rrr,
        "last_seq": last_seq,
        "current_batter": last_ball.batter if last_ball else None,
        "current_bowler": last_ball.bowler if last_ball else None,
        "partnership": {"runs": partnership_runs, "balls": partnership_balls},
        "top_batters": top_batters,
        "best_bowlers": best_bowlers,
        "last_five_overs": last_five_overs,
        "recent_events": recent_events,
        "turning_points": turning_points[-6:],
        "innings_history": [
            {
                "innings_number": inn.innings_number,
                "batting_team": inn.batting_team,
                "runs": inn.runs,
                "wickets": inn.wickets,
                "overs": format_overs(inn.legal_balls),
                "status": inn.status.value,
            }
            for inn in innings_rows
        ],
    }
    _CONTEXT_CACHE[match_id] = (now_mono, last_seq, ctx)
    return ctx


def format_context_for_prompt(ctx: dict[str, Any]) -> str:
    """Compact token-efficient factual summary for Gemini prompts."""
    lines = [
        f"Match: {ctx['match_name']} ({ctx['match_format']}, {ctx['status']}) at {ctx['venue']}",
        f"Innings {ctx['current_innings']}: {ctx['batting_team']} {ctx['score']}/{ctx['wickets']} ({ctx['overs']} ov), Extras: {ctx['extras']}, CRR: {ctx['run_rate']}",
    ]
    if ctx["target"] is not None:
        lines.append(
            f"Target: {ctx['target']} | Required: {ctx['required_runs']} off {ctx['balls_remaining']} balls | RRR: {ctx['required_run_rate']}"
        )
    if ctx["current_batter"] or ctx["current_bowler"]:
        lines.append(
            f"Last delivery: {ctx['current_bowler']} to {ctx['current_batter']} | Partnership: {ctx['partnership']['runs']} ({ctx['partnership']['balls']}b)"
        )
    if ctx["top_batters"]:
        bat_str = ", ".join(f"{b['name']} {b['runs']}({b['balls']})" for b in ctx["top_batters"][:3])
        lines.append(f"Top Batters: {bat_str}")
    if ctx["best_bowlers"]:
        bowl_str = ", ".join(
            f"{b['name']} {b['wickets']}/{b['runs_conceded']} ({b['overs']})"
            for b in ctx["best_bowlers"][:3]
        )
        lines.append(f"Top Bowlers: {bowl_str}")
    if ctx["last_five_overs"]:
        ov_str = ", ".join(
            f"Ov{o['over']}:{o['runs']}/{o['wickets']}w" for o in ctx["last_five_overs"]
        )
        lines.append(f"Last 5 Overs: {ov_str}")
    return "\n".join(lines)
