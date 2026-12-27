import re
import time
from datetime import datetime
from typing import Any

import httpx
from fastapi import status
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.errors import AppError
from app.core.logging import get_logger
from app.models.match import Match, MatchStatus, Team

logger = get_logger(__name__)

# Lightweight in-memory TTL cache to protect BigBall free-tier request quotas.
_CACHE: dict[str, tuple[float, Any]] = {}


def clear_bigball_cache() -> None:
    _CACHE.clear()


def is_bigball_configured() -> bool:
    return bool(settings.bigball_api_key.strip())


def is_bigball_active() -> bool:
    return bool(settings.bigball_enabled and settings.bigball_api_key.strip())


def get_bigball_status() -> dict[str, Any]:
    return {
        "enabled": settings.bigball_enabled,
        "configured": is_bigball_configured(),
        "active": is_bigball_active(),
        "base_url": settings.bigball_api_base_url,
        "cache_ttl_seconds": settings.bigball_cache_ttl_seconds,
    }


_UID_SUFFIX_RE = re.compile(r"\s+uid-[a-f0-9]{16,}$", re.I)

_INTERNATIONAL_COUNTRIES = {
    "india", "pakistan", "australia", "england", "south africa", "new zealand",
    "sri lanka", "bangladesh", "afghanistan", "west indies", "ireland", "zimbabwe",
    "netherlands", "scotland", "nepal", "oman", "namibia", "uae", "usa",
    "united states", "canada", "thailand", "uzbekistan", "hong kong", "kenya",
    "papua new guinea", "uganda", "malaysia", "singapore", "kuwait", "qatar",
    "bahrain", "saudi arabia", "japan", "germany", "italy", "jersey", "bermuda",
}

_INDIAN_DOMESTIC_TEAMS = {
    "maharashtra", "goa", "uttarakhand", "bihar", "delhi", "chhattisgarh",
    "kerala", "bengal", "madhya pradesh", "baroda", "saurashtra",
    "jammu and kashmir", "rajasthan", "himachal pradesh", "services", "haryana",
    "mumbai", "hyderabad", "tripura", "odisha", "uttar pradesh", "assam",
    "sikkim", "arunachal pradesh", "nagaland", "mizoram", "meghalaya", "manipur",
    "puducherry", "karnataka", "punjab", "chandigarh", "jharkhand", "gujarat",
    "vidarbha", "andhra", "tamil nadu", "railways",
}

_FRANCHISE_LEAGUE_HINTS = (
    "ipl", "indian premier", "bbl", "big bash", "psl", "cpl", "sa20", "ilt20",
    "super smash", "the hundred", "wpl", "wbbl", "mlc", "bpl", "lpl", "blast",
)

_FRANCHISE_TEAMS = {
    "melbourne renegades", "hobart hurricanes", "adelaide strikers", "sydney thunder",
    "sydney sixers", "melbourne stars", "perth scorchers", "brisbane heat",
    "mumbai indians", "chennai super kings", "royal challengers bengaluru",
    "kolkata knight riders", "sunrisers hyderabad", "delhi capitals",
    "rajasthan royals", "punjab kings", "lucknow super giants", "gujarat titans",
    "otago", "northern districts", "canterbury", "auckland", "wellington", "central districts",
}


def _clean_team_name(name: str) -> str:
    return _UID_SUFFIX_RE.sub("", name).strip()


def _classify_match_category(team_a_name: str, team_b_name: str, league: str) -> str:
    ta = team_a_name.strip().lower()
    tb = team_b_name.strip().lower()
    lg = league.strip().lower()

    if "women" in ta or "women" in tb or "women" in lg or "wpl" in lg or "wbbl" in lg:
        return "women"
    if (
        any(h in lg for h in _FRANCHISE_LEAGUE_HINTS)
        or ta in _FRANCHISE_TEAMS
        or tb in _FRANCHISE_TEAMS
    ):
        return "leagues"
    if (
        "vijay hazare" in lg
        or "ranji" in lg
        or "syed mushtaq" in lg
        or "duleep" in lg
        or "deodhar" in lg
        or "irani" in lg
        or (ta in _INDIAN_DOMESTIC_TEAMS and tb in _INDIAN_DOMESTIC_TEAMS)
    ):
        return "domestic"
    if ta in _INTERNATIONAL_COUNTRIES and tb in _INTERNATIONAL_COUNTRIES:
        return "international"
    if "tour of" in lg and ("women" not in lg):
        return "international"
    return "other"


def _short_name(name: str) -> str:
    words = [w for w in name.replace("-", " ").split() if w]
    if not words:
        return "TBD"
    if len(words) == 1:
        return words[0][:3].upper()
    return "".join(w[0] for w in words[:3]).upper()


def _normalize_status(raw: Any) -> str:
    value = str(raw or "").strip().lower()
    if value in ("live", "in_progress", "in-progress", "ongoing", "running"):
        return "live"
    if value in ("completed", "complete", "finished", "result", "final", "ended"):
        return "completed"
    if value in ("cancelled", "canceled", "abandoned", "no_result"):
        return "cancelled"
    return "upcoming"


def _normalize_match_item(raw: dict[str, Any]) -> dict[str, Any]:
    """Normalize real BigBall cricket match payload accurately without inventing wickets/overs."""
    match_id = str(raw.get("id") or raw.get("match_id") or "")
    teams = raw.get("teams")
    team_a_raw = (
        raw.get("home")
        or raw.get("team_a")
        or raw.get("home_team")
        or (teams[0] if isinstance(teams, list) and len(teams) > 0 else {})
    )
    team_b_raw = (
        raw.get("away")
        or raw.get("team_b")
        or raw.get("away_team")
        or (teams[1] if isinstance(teams, list) and len(teams) > 1 else {})
    )

    def _parse_team(t: Any, fallback_id: str) -> dict[str, Any]:
        if isinstance(t, str):
            clean = _clean_team_name(t)
            return {"id": fallback_id, "name": clean, "short_name": _short_name(clean), "logo_url": None}
        if isinstance(t, dict):
            name = _clean_team_name(str(t.get("name") or t.get("title") or fallback_id))
            short = str(t.get("short_name") or t.get("code") or _short_name(name))
            tid = str(t.get("id") or short.lower())
            return {
                "id": tid,
                "name": name,
                "short_name": short,
                "logo_url": t.get("logo_url") or t.get("logo"),
            }
        return {"id": fallback_id, "name": fallback_id.upper(), "short_name": fallback_id[:3].upper(), "logo_url": None}

    team_a = _parse_team(team_a_raw, "team_a")
    team_b = _parse_team(team_b_raw, "team_b")

    score_obj = raw.get("score") if isinstance(raw.get("score"), dict) else None
    linescore_obj = raw.get("linescore") if isinstance(raw.get("linescore"), dict) else {}

    home_linescore = [int(x) for x in linescore_obj.get("home", []) if isinstance(x, (int, float))]
    away_linescore = [int(x) for x in linescore_obj.get("away", []) if isinstance(x, (int, float))]

    home_score: int | None = None
    away_score: int | None = None
    if score_obj is not None:
        if isinstance(score_obj.get("home"), (int, float)):
            home_score = int(score_obj["home"])
        elif isinstance(score_obj.get("runs"), (int, float)):
            home_score = int(score_obj["runs"])
        if isinstance(score_obj.get("away"), (int, float)):
            away_score = int(score_obj["away"])
    if home_score is None and home_linescore:
        home_score = sum(home_linescore)
    if away_score is None and away_linescore:
        away_score = sum(away_linescore)

    norm_status = _normalize_status(raw.get("status") or raw.get("state"))

    result_text: str | None = None
    if isinstance(raw.get("result"), str) and raw["result"].strip():
        result_text = raw["result"].strip()
    elif isinstance(raw.get("outcome"), dict) and raw["outcome"].get("margin"):
        result_text = str(raw["outcome"]["margin"])
    elif norm_status == "completed" and home_score is not None and away_score is not None:
        diff = abs(home_score - away_score)
        if diff == 0:
            result_text = "Match tied"
        elif home_score > away_score:
            result_text = f"{team_a['name']} won by {diff} run{'s' if diff != 1 else ''}"
        else:
            result_text = f"{team_b['name']} won by {diff} run{'s' if diff != 1 else ''}"

    league = str(
        raw.get("league") or raw.get("series") or raw.get("series_name") or raw.get("tournament") or ""
    )
    fmt_hint = str(raw.get("format") or raw.get("match_type") or raw.get("mtype") or league or "T20").upper()
    if "ODI" in fmt_hint:
        fmt, overs_limit = "ODI", 50
    elif "TEST" in fmt_hint:
        fmt, overs_limit = "Test", 90
    else:
        fmt, overs_limit = "T20", int(raw.get("overs_limit") or 20)

    category = _classify_match_category(team_a["name"], team_b["name"], league)
    category_rank = {
        "international": 0,
        "women": 1,
        "leagues": 2,
        "domestic": 3,
        "other": 4,
    }.get(category, 4)

    has_logo = bool(team_a.get("logo_url") or team_b.get("logo_url"))
    featured_rank = (
        (0 if norm_status == "live" else 1)
        + category_rank * 2
        + (0 if raw.get("has_odds") else 1)
        + (0 if has_logo else 1)
    )

    return {
        "id": match_id,
        "name": str(raw.get("name") or raw.get("title") or f"{team_a['name']} vs {team_b['name']}"),
        "venue": str(raw.get("venue") or raw.get("stadium") or raw.get("city") or league or "Venue TBD"),
        "status": norm_status,
        "format": fmt,
        "category": category,
        "date": raw.get("kickoff_utc") or raw.get("date") or raw.get("start_time") or raw.get("scheduled_at"),
        "team_a": team_a,
        "team_b": team_b,
        # Real both-team run totals (null when scheduled / not yet scored).
        "home_score": home_score,
        "away_score": away_score,
        "home_linescore": home_linescore,
        "away_linescore": away_linescore,
        "has_score": home_score is not None or away_score is not None,
        # Legacy summary fields kept accurate without inventing fake wickets/overs.
        "score": home_score if home_score is not None else 0,
        "wickets": int(score_obj.get("wickets")) if score_obj and isinstance(score_obj.get("wickets"), int) else 0,
        "overs": str(score_obj.get("overs")) if score_obj and score_obj.get("overs") else "",
        "run_rate": round(float(score_obj.get("run_rate")), 2) if score_obj and isinstance(score_obj.get("run_rate"), (int, float)) else 0.0,
        "overs_limit": overs_limit,
        "current_innings": int(raw.get("current_innings") or raw.get("innings_number") or 1),
        "series": league or None,
        "result": result_text,
        "has_odds": bool(raw.get("has_odds")),
        "featured_rank": featured_rank,
        "source": "bigball",
    }


def _deduplicate_matches(items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Deduplicate identical same-minute fixtures (e.g. duplicate India vs SL entries)."""
    best_by_key: dict[tuple[str, str, str], dict[str, Any]] = {}
    for m in items:
        names = tuple(sorted([m["team_a"]["name"].strip().lower(), m["team_b"]["name"].strip().lower()]))
        kickoff = str(m.get("date") or "")[:16]
        key = (names[0], names[1], kickoff)
        prev = best_by_key.get(key)
        if prev is None:
            best_by_key[key] = m
        else:
            # Prefer scored entry, then has_odds=true, then richer featured_rank.
            prev_score = (1 if prev["has_score"] else 0, 1 if prev["has_odds"] else 0, -prev["featured_rank"])
            curr_score = (1 if m["has_score"] else 0, 1 if m["has_odds"] else 0, -m["featured_rank"])
            if curr_score > prev_score:
                best_by_key[key] = m
    return sorted(
        best_by_key.values(),
        key=lambda x: (x["featured_rank"], str(x.get("date") or "")),
    )


def _extract_list(payload: Any, *keys: str) -> list[Any]:
    if isinstance(payload, list):
        return payload
    if isinstance(payload, dict):
        for key in (*keys, "data", "items", "results"):
            if isinstance(payload.get(key), list):
                return payload[key]
    return []


async def _request_bigball(path: str, *, params: dict[str, Any] | None = None, cache_key: str | None = None) -> Any:
    if not is_bigball_configured():
        raise AppError(
            message="BigBall Data API key is not configured. Set BIGBALL_API_KEY and BIGBALL_ENABLED=true in backend/.env.",
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            code="bigball_not_configured",
        )
    if not settings.bigball_enabled:
        raise AppError(
            message="BigBall Data API integration is disabled. Set BIGBALL_ENABLED=true in backend/.env.",
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            code="bigball_disabled",
        )

    now = time.monotonic()
    if cache_key and cache_key in _CACHE:
        cached_at, cached_val = _CACHE[cache_key]
        if (now - cached_at) <= settings.bigball_cache_ttl_seconds:
            return cached_val

    base = settings.bigball_api_base_url.rstrip("/")
    url = f"{base}{path}"
    api_key = settings.bigball_api_key.strip()
    headers = {
        "Accept": "application/json",
        "Authorization": f"Bearer {api_key}",
        "x-api-key": api_key,
    }
    clean_params = {k: v for k, v in (params or {}).items() if v is not None and v != ""}

    try:
        async with httpx.AsyncClient(timeout=settings.bigball_timeout_seconds) as client:
            response = await client.get(url, headers=headers, params=clean_params)
    except httpx.RequestError as exc:
        logger.warning("bigball_request_failed", path=path, error_type=type(exc).__name__)
        raise AppError(
            message="Unable to reach BigBall Data API right now.",
            status_code=status.HTTP_502_BAD_GATEWAY,
            code="bigball_unreachable",
        ) from exc

    if response.status_code in (401, 403):
        code = "bigball_forbidden" if response.status_code == 403 else "bigball_unauthorized"
        msg = (
            "This BigBall endpoint requires a higher plan tier (e.g. Pro for live deliveries)."
            if response.status_code == 403
            else "BigBall Data API rejected the API key. Check BIGBALL_API_KEY in backend/.env."
        )
        raise AppError(message=msg, status_code=response.status_code, code=code)
    if response.status_code == 404:
        raise AppError(
            message="Requested resource was not found on BigBall Data API.",
            status_code=status.HTTP_404_NOT_FOUND,
            code="bigball_not_found",
        )
    if response.status_code == 429:
        raise AppError(
            message="BigBall Data API rate limit reached. Try again shortly.",
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            code="bigball_rate_limited",
        )
    if response.status_code >= 400:
        logger.warning("bigball_upstream_error", path=path, status_code=response.status_code)
        raise AppError(
            message="BigBall Data API returned an error response.",
            status_code=status.HTTP_502_BAD_GATEWAY,
            code="bigball_upstream_error",
        )

    data = response.json()
    if cache_key:
        _CACHE[cache_key] = (now, data)
    return data


async def fetch_series() -> list[dict[str, Any]]:
    raw = await _request_bigball("/v1/cricket/series", cache_key="series")
    return _extract_list(raw, "series")


async def fetch_matches(
    *,
    status_filter: str | None = None,
    date: str | None = None,
    series_id: str | None = None,
    limit: int = 50,
    offset: int = 0,
) -> dict[str, Any]:
    effective_date: str | None
    if date == "all":
        effective_date = None
    elif date:
        effective_date = date
    elif series_id:
        effective_date = None
    else:
        effective_date = datetime.now().strftime("%Y-%m-%d")

    params: dict[str, Any] = {"limit": limit, "offset": offset}
    if effective_date:
        params["date"] = effective_date
    if series_id:
        params["series_id"] = series_id
    cache_key = f"matches:{effective_date}:{series_id}:{limit}:{offset}"
    raw = await _request_bigball("/v1/cricket/matches", params=params, cache_key=cache_key)
    items = _extract_list(raw, "matches")
    normalized = _deduplicate_matches(
        [_normalize_match_item(m) for m in items if isinstance(m, dict)]
    )
    if status_filter and status_filter != "all":
        want = _normalize_status(status_filter)
        normalized = [m for m in normalized if m["status"] == want]
    return {"matches": normalized, "date": effective_date}


async def fetch_match_detail(match_id: str) -> dict[str, Any]:
    raw = await _request_bigball(f"/v1/cricket/matches/{match_id}", cache_key=f"match:{match_id}")
    obj = raw.get("data", raw) if isinstance(raw, dict) else {}
    return {
        "match": _normalize_match_item(obj) if isinstance(obj, dict) else None,
        "raw": obj,
    }


async def fetch_match_state(match_id: str) -> dict[str, Any]:
    return await _request_bigball(
        f"/v1/cricket/matches/{match_id}/state",
        cache_key=f"state:{match_id}",
    )


async def fetch_match_scorecard(match_id: str) -> dict[str, Any]:
    return await _request_bigball(
        f"/v1/cricket/matches/{match_id}/scorecard",
        cache_key=f"scorecard:{match_id}",
    )


async def fetch_match_deliveries(match_id: str) -> dict[str, Any]:
    return await _request_bigball(
        f"/v1/cricket/matches/{match_id}/deliveries",
        cache_key=f"deliveries:{match_id}",
    )


async def fetch_player(player_id: str) -> dict[str, Any]:
    return await _request_bigball(
        f"/v1/cricket/players/{player_id}",
        cache_key=f"player:{player_id}",
    )


async def import_match_into_db(db: Session, bigball_match_id: str) -> Match:
    """Import a real BigBall match into local DB teams/matches tables for Krikbuzz workflows."""
    detail = await fetch_match_detail(bigball_match_id)
    normalized = detail["match"]
    if not normalized:
        raise AppError(
            message=f"Could not parse BigBall match '{bigball_match_id}'.",
            status_code=status.HTTP_502_BAD_GATEWAY,
            code="bigball_invalid_payload",
        )

    for team_data in (normalized["team_a"], normalized["team_b"]):
        tid = f"bb_{team_data['id']}"[:64]
        existing_team = db.get(Team, tid)
        if existing_team is None:
            db.add(
                Team(
                    id=tid,
                    name=team_data["name"][:120],
                    short_name=team_data["short_name"][:12],
                    logo_url=team_data.get("logo_url"),
                )
            )
    db.flush()

    local_id = f"bb_{bigball_match_id}"[:64]
    existing_match = db.get(Match, local_id)
    status_enum = (
        MatchStatus(normalized["status"])
        if normalized["status"] in ("upcoming", "live", "completed", "cancelled")
        else MatchStatus.UPCOMING
    )
    team_a_id = f"bb_{normalized['team_a']['id']}"[:64]
    team_b_id = f"bb_{normalized['team_b']['id']}"[:64]

    if existing_match is None:
        match = Match(
            id=local_id,
            name=normalized["name"][:200],
            team_a=team_a_id,
            team_b=team_b_id,
            venue=normalized["venue"][:200],
            status=status_enum,
            match_format=normalized["format"][:16],
            current_innings=normalized["current_innings"],
            overs_limit=normalized["overs_limit"],
        )
        db.add(match)
    else:
        existing_match.name = normalized["name"][:200]
        existing_match.venue = normalized["venue"][:200]
        existing_match.status = status_enum
        existing_match.current_innings = normalized["current_innings"]
        match = existing_match

    db.commit()
    db.refresh(match)
    return match
