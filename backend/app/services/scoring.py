import enum
from dataclasses import dataclass


class ExtraType(str, enum.Enum):
    """Supported cricket extra categories."""

    WIDE = "wide"
    NO_BALL = "no_ball"
    BYE = "bye"
    LEG_BYE = "leg_bye"


class DismissalType(str, enum.Enum):
    """Supported cricket dismissal types."""

    BOWLED = "bowled"
    CAUGHT = "caught"
    LBW = "lbw"
    RUN_OUT = "run_out"
    STUMPED = "stumped"


@dataclass(frozen=True)
class DeliveryInput:
    """Raw outcome describing a single cricket delivery."""

    batter: str
    bowler: str
    runs_batter: int = 0
    extra_type: ExtraType | None = None
    extra_runs: int = 0
    wicket: bool = False
    dismissal_type: DismissalType | None = None


@dataclass(frozen=True)
class InningsScoreState:
    """Current cumulative scoreboard snapshot for an innings."""

    runs: int = 0
    wickets: int = 0
    legal_balls: int = 0
    extras: int = 0
    overs_limit: int = 20
    target_runs: int | None = None


@dataclass(frozen=True)
class ScoredDelivery:
    """Computed delivery event plus updated innings totals and boundaries."""

    over_number: int
    ball_number: int
    runs_batter: int
    extras: int
    total_runs: int
    extra_type: ExtraType | None
    is_legal: bool
    wicket: bool
    dismissal_type: DismissalType | None
    new_runs: int
    new_wickets: int
    new_legal_balls: int
    new_extras: int
    over_completed: bool
    innings_completed: bool


def format_overs(legal_balls: int) -> str:
    """Format integer legal balls as standard cricket overs notation (e.g. 15 -> '2.3')."""
    if legal_balls < 0:
        raise ValueError("legal_balls cannot be negative.")
    return f"{legal_balls // 6}.{legal_balls % 6}"


def calculate_run_rate(runs: int, legal_balls: int) -> float:
    """Calculate run rate from integer runs and legal balls: runs / (legal_balls / 6)."""
    if legal_balls <= 0:
        return 0.0
    return round(runs / (legal_balls / 6.0), 2)


def score_delivery(state: InningsScoreState, delivery: DeliveryInput) -> ScoredDelivery:
    """Apply cricket scoring rules to compute delivery and updated innings totals.

    Rules enforced:
    1. Legal deliveries increment legal_balls; wides and no-balls do not.
    2. Extras are always included in team totals and tracked separately from batter runs.
    3. Batter runs are 0 on wides, byes, and leg-byes.
    4. No-balls award at least 1 extra penalty run plus any runs scored by the batter.
    5. Overs are computed strictly from integer legal_balls (6 legal balls per over).
    6. Wickets cap at 10; innings complete on 10 wickets, overs limit, or target chased.
    """
    if delivery.runs_batter < 0 or delivery.runs_batter > 6:
        raise ValueError("runs_batter must be between 0 and 6.")
    if delivery.extra_runs < 0 or delivery.extra_runs > 6:
        raise ValueError("extra_runs must be between 0 and 6.")

    extra_type = delivery.extra_type
    runs_batter = delivery.runs_batter
    extras = 0
    is_legal = True

    if extra_type == ExtraType.WIDE:
        is_legal = False
        runs_batter = 0
        extras = max(1, delivery.extra_runs)
    elif extra_type == ExtraType.NO_BALL:
        is_legal = False
        extras = max(1, delivery.extra_runs)
    elif extra_type in (ExtraType.BYE, ExtraType.LEG_BYE):
        is_legal = True
        runs_batter = 0
        extras = max(1, delivery.extra_runs)
    else:
        extras = 0
        is_legal = True

    total_runs = runs_batter + extras

    # Current over/ball coordinates derived purely from integer legal_balls before this delivery.
    over_number = state.legal_balls // 6
    ball_number = (state.legal_balls % 6) + 1

    new_runs = state.runs + total_runs
    new_extras = state.extras + extras
    new_legal_balls = state.legal_balls + (1 if is_legal else 0)

    wicket = bool(delivery.wicket)
    dismissal_type = delivery.dismissal_type if wicket else None
    if wicket and dismissal_type is None:
        dismissal_type = (
            DismissalType.RUN_OUT
            if extra_type in (ExtraType.WIDE, ExtraType.NO_BALL)
            else DismissalType.CAUGHT
        )
    if wicket and extra_type == ExtraType.NO_BALL and dismissal_type != DismissalType.RUN_OUT:
        # On a no-ball, only run-out dismissals are valid in standard cricket rules.
        dismissal_type = DismissalType.RUN_OUT

    new_wickets = min(10, state.wickets + (1 if wicket else 0))

    over_completed = is_legal and new_legal_balls > 0 and (new_legal_balls % 6 == 0)
    max_legal_balls = state.overs_limit * 6
    target_reached = state.target_runs is not None and new_runs >= state.target_runs
    innings_completed = (
        new_wickets >= 10 or new_legal_balls >= max_legal_balls or target_reached
    )

    return ScoredDelivery(
        over_number=over_number,
        ball_number=ball_number,
        runs_batter=runs_batter,
        extras=extras,
        total_runs=total_runs,
        extra_type=extra_type,
        is_legal=is_legal,
        wicket=wicket,
        dismissal_type=dismissal_type,
        new_runs=new_runs,
        new_wickets=new_wickets,
        new_legal_balls=new_legal_balls,
        new_extras=new_extras,
        over_completed=over_completed,
        innings_completed=innings_completed,
    )
