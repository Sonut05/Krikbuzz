import random
from dataclasses import dataclass

from app.services.scoring import DeliveryInput, DismissalType, ExtraType

DEMO_MATCH_ID = "demo"
DEMO_MATCH_NAME = "Krikbuzz Live Demo T20 — Mumbai Mavericks vs Bengaluru Blazers"
DEMO_VENUE = "Wankhede Virtual Arena, Mumbai"

DEMO_TEAMS: tuple[dict[str, str], ...] = (
    {
        "id": "mum",
        "name": "Mumbai Mavericks",
        "short_name": "MUM",
        "logo_url": "",
    },
    {
        "id": "blr",
        "name": "Bengaluru Blazers",
        "short_name": "BLR",
        "logo_url": "",
    },
)

DEMO_PLAYERS: dict[str, list[dict[str, str]]] = {
    "mum": [
        {"id": "mum-1", "name": "Rohan Deshmukh", "role": "Batter", "batting_style": "Right-hand", "bowling_style": "Right-arm offbreak"},
        {"id": "mum-2", "name": "Ishaan Kulkarni", "role": "Wicketkeeper", "batting_style": "Left-hand", "bowling_style": ""},
        {"id": "mum-3", "name": "Surya Nair", "role": "Batter", "batting_style": "Right-hand", "bowling_style": "Right-arm medium"},
        {"id": "mum-4", "name": "Devansh Patel", "role": "Batter", "batting_style": "Left-hand", "bowling_style": ""},
        {"id": "mum-5", "name": "Harshvardhan Rao", "role": "All-Rounder", "batting_style": "Right-hand", "bowling_style": "Right-arm fast-medium"},
        {"id": "mum-6", "name": "Kunal Verma", "role": "All-Rounder", "batting_style": "Left-hand", "bowling_style": "Left-arm orthodox"},
        {"id": "mum-7", "name": "Tanmay Joshi", "role": "All-Rounder", "batting_style": "Right-hand", "bowling_style": "Right-arm legbreak"},
        {"id": "mum-8", "name": "Arjun Malhotra", "role": "Bowler", "batting_style": "Right-hand", "bowling_style": "Right-arm fast"},
        {"id": "mum-9", "name": "Pranav Iyer", "role": "Bowler", "batting_style": "Left-hand", "bowling_style": "Left-arm fast"},
        {"id": "mum-10", "name": "Siddharth Menon", "role": "Bowler", "batting_style": "Right-hand", "bowling_style": "Right-arm offbreak"},
        {"id": "mum-11", "name": "Nikhil Bhat", "role": "Bowler", "batting_style": "Right-hand", "bowling_style": "Right-arm fast"},
    ],
    "blr": [
        {"id": "blr-1", "name": "Vivaan Gowda", "role": "Batter", "batting_style": "Right-hand", "bowling_style": "Right-arm medium"},
        {"id": "blr-2", "name": "Aarav Shetty", "role": "Batter", "batting_style": "Left-hand", "bowling_style": ""},
        {"id": "blr-3", "name": "Karthik Reddy", "role": "Batter", "batting_style": "Right-hand", "bowling_style": ""},
        {"id": "blr-4", "name": "Raghavendra Hegde", "role": "All-Rounder", "batting_style": "Right-hand", "bowling_style": "Right-arm fast-medium"},
        {"id": "blr-5", "name": "Anirudh Krishnan", "role": "Wicketkeeper", "batting_style": "Right-hand", "bowling_style": ""},
        {"id": "blr-6", "name": "Manav Chatterjee", "role": "All-Rounder", "batting_style": "Left-hand", "bowling_style": "Left-arm orthodox"},
        {"id": "blr-7", "name": "Shreyas Acharya", "role": "All-Rounder", "batting_style": "Right-hand", "bowling_style": "Right-arm legbreak"},
        {"id": "blr-8", "name": "Vikramaditya Singh", "role": "Bowler", "batting_style": "Right-hand", "bowling_style": "Right-arm fast"},
        {"id": "blr-9", "name": "Deepak Chawla", "role": "Bowler", "batting_style": "Right-hand", "bowling_style": "Right-arm legbreak"},
        {"id": "blr-10", "name": "Kabir Khanna", "role": "Bowler", "batting_style": "Left-hand", "bowling_style": "Left-arm fast-medium"},
        {"id": "blr-11", "name": "Aditya Banerjee", "role": "Bowler", "batting_style": "Right-hand", "bowling_style": "Right-arm fast"},
    ],
}


@dataclass(frozen=True)
class OutcomeSpec:
    weight: int
    runs_batter: int = 0
    extra_type: ExtraType | None = None
    extra_runs: int = 0
    wicket: bool = False
    dismissal_type: DismissalType | None = None


# Realistic T20 delivery probability distribution.
_OUTCOMES: tuple[OutcomeSpec, ...] = (
    OutcomeSpec(weight=30, runs_batter=0),
    OutcomeSpec(weight=34, runs_batter=1),
    OutcomeSpec(weight=10, runs_batter=2),
    OutcomeSpec(weight=1, runs_batter=3),
    OutcomeSpec(weight=10, runs_batter=4),
    OutcomeSpec(weight=5, runs_batter=6),
    OutcomeSpec(weight=3, extra_type=ExtraType.WIDE, extra_runs=1),
    OutcomeSpec(weight=1, extra_type=ExtraType.NO_BALL, extra_runs=1, runs_batter=1),
    OutcomeSpec(weight=1, extra_type=ExtraType.BYE, extra_runs=1),
    OutcomeSpec(weight=1, extra_type=ExtraType.LEG_BYE, extra_runs=1),
    OutcomeSpec(weight=2, wicket=True, dismissal_type=DismissalType.CAUGHT),
    OutcomeSpec(weight=1, wicket=True, dismissal_type=DismissalType.BOWLED),
    OutcomeSpec(weight=1, wicket=True, dismissal_type=DismissalType.LBW),
)


def pick_players(
    batting_roster: list[str],
    bowling_roster: list[str],
    wickets: int,
    legal_balls: int,
) -> tuple[str, str]:
    """Deterministically select active striker and bowler from innings state."""
    if not batting_roster:
        batter = "Unknown Batter"
    else:
        striker_idx = min(len(batting_roster) - 1, wickets + (legal_balls % 2))
        batter = batting_roster[striker_idx]

    if not bowling_roster:
        bowler = "Unknown Bowler"
    else:
        # Prefer specialist bowlers & all-rounders at the tail of the roster.
        bowlers_pool = bowling_roster[-5:] if len(bowling_roster) >= 5 else bowling_roster
        over_index = legal_balls // 6
        bowler = bowlers_pool[over_index % len(bowlers_pool)]

    return batter, bowler


def generate_realistic_delivery(
    *,
    batting_roster: list[str],
    bowling_roster: list[str],
    wickets: int,
    legal_balls: int,
    rng: random.Random | None = None,
) -> DeliveryInput:
    """Generate a realistic T20 cricket delivery outcome."""
    picker = rng or random
    weights = [item.weight for item in _OUTCOMES]
    chosen = picker.choices(_OUTCOMES, weights=weights, k=1)[0]
    batter, bowler = pick_players(batting_roster, bowling_roster, wickets, legal_balls)

    return DeliveryInput(
        batter=batter,
        bowler=bowler,
        runs_batter=chosen.runs_batter,
        extra_type=chosen.extra_type,
        extra_runs=chosen.extra_runs,
        wicket=chosen.wicket,
        dismissal_type=chosen.dismissal_type,
    )
