from app.services.scoring import (
    DeliveryInput,
    DismissalType,
    ExtraType,
    InningsScoreState,
    calculate_run_rate,
    format_overs,
    score_delivery,
)


def _state(runs: int = 0, wickets: int = 0, legal_balls: int = 0, extras: int = 0, overs_limit: int = 20, target_runs: int | None = None) -> InningsScoreState:
    return InningsScoreState(
        runs=runs,
        wickets=wickets,
        legal_balls=legal_balls,
        extras=extras,
        overs_limit=overs_limit,
        target_runs=target_runs,
    )


def test_dot_single_four_six_scoring() -> None:
    s = _state()

    dot = score_delivery(s, DeliveryInput(batter="A", bowler="B", runs_batter=0))
    assert dot.total_runs == 0 and dot.is_legal and dot.new_legal_balls == 1
    assert (dot.over_number, dot.ball_number) == (0, 1)

    single = score_delivery(
        _state(runs=dot.new_runs, legal_balls=dot.new_legal_balls),
        DeliveryInput(batter="A", bowler="B", runs_batter=1),
    )
    assert single.runs_batter == 1 and single.extras == 0 and single.total_runs == 1
    assert single.new_legal_balls == 2

    four = score_delivery(
        _state(runs=single.new_runs, legal_balls=single.new_legal_balls),
        DeliveryInput(batter="A", bowler="B", runs_batter=4),
    )
    assert four.runs_batter == 4 and four.total_runs == 4 and four.new_runs == 5

    six = score_delivery(
        _state(runs=four.new_runs, legal_balls=four.new_legal_balls),
        DeliveryInput(batter="A", bowler="B", runs_batter=6),
    )
    assert six.runs_batter == 6 and six.total_runs == 6 and six.new_runs == 11
    assert six.new_legal_balls == 4


def test_wide_and_noball_do_not_advance_legal_balls() -> None:
    wide = score_delivery(
        _state(runs=10, legal_balls=3, extras=1),
        DeliveryInput(batter="A", bowler="B", runs_batter=4, extra_type=ExtraType.WIDE, extra_runs=1),
    )
    assert wide.is_legal is False
    assert wide.runs_batter == 0
    assert wide.extras == 1
    assert wide.total_runs == 1
    assert wide.new_runs == 11
    assert wide.new_extras == 2
    assert wide.new_legal_balls == 3
    assert (wide.over_number, wide.ball_number) == (0, 4)

    no_ball = score_delivery(
        _state(runs=wide.new_runs, legal_balls=wide.new_legal_balls, extras=wide.new_extras),
        DeliveryInput(batter="A", bowler="B", runs_batter=4, extra_type=ExtraType.NO_BALL, extra_runs=1),
    )
    assert no_ball.is_legal is False
    assert no_ball.runs_batter == 4
    assert no_ball.extras == 1
    assert no_ball.total_runs == 5
    assert no_ball.new_runs == 16
    assert no_ball.new_extras == 3
    assert no_ball.new_legal_balls == 3


def test_byes_and_leg_byes_count_as_legal_extras_only() -> None:
    bye = score_delivery(
        _state(runs=5, legal_balls=2),
        DeliveryInput(batter="A", bowler="B", runs_batter=2, extra_type=ExtraType.BYE, extra_runs=2),
    )
    assert bye.is_legal is True
    assert bye.runs_batter == 0
    assert bye.extras == 2
    assert bye.total_runs == 2
    assert bye.new_legal_balls == 3

    leg_bye = score_delivery(
        _state(runs=bye.new_runs, legal_balls=bye.new_legal_balls, extras=bye.new_extras),
        DeliveryInput(batter="A", bowler="B", extra_type=ExtraType.LEG_BYE, extra_runs=1),
    )
    assert leg_bye.is_legal is True
    assert leg_bye.runs_batter == 0
    assert leg_bye.extras == 1
    assert leg_bye.new_extras == 3
    assert leg_bye.new_runs == 8
    assert leg_bye.new_legal_balls == 4


def test_wicket_and_noball_run_out() -> None:
    w = score_delivery(
        _state(runs=20, wickets=2, legal_balls=5),
        DeliveryInput(batter="A", bowler="B", wicket=True, dismissal_type=DismissalType.BOWLED),
    )
    assert w.wicket is True
    assert w.dismissal_type == DismissalType.BOWLED
    assert w.new_wickets == 3
    assert w.over_completed is True

    nb_runout = score_delivery(
        _state(runs=20, wickets=3, legal_balls=6),
        DeliveryInput(
            batter="A",
            bowler="B",
            extra_type=ExtraType.NO_BALL,
            extra_runs=1,
            wicket=True,
            dismissal_type=DismissalType.CAUGHT,
        ),
    )
    assert nb_runout.is_legal is False
    assert nb_runout.dismissal_type == DismissalType.RUN_OUT
    assert nb_runout.new_wickets == 4


def test_six_legal_balls_complete_over_with_illegal_delivery_inside() -> None:
    state = _state()
    deliveries = [
        DeliveryInput(batter="A", bowler="B", runs_batter=0),
        DeliveryInput(batter="A", bowler="B", extra_type=ExtraType.WIDE, extra_runs=1),
        DeliveryInput(batter="A", bowler="B", runs_batter=1),
        DeliveryInput(batter="A", bowler="B", runs_batter=2),
        DeliveryInput(batter="A", bowler="B", extra_type=ExtraType.NO_BALL, extra_runs=1, runs_batter=0),
        DeliveryInput(batter="A", bowler="B", runs_batter=0),
        DeliveryInput(batter="A", bowler="B", runs_batter=4),
        DeliveryInput(batter="A", bowler="B", runs_batter=1),
    ]

    last = None
    for d in deliveries:
        last = score_delivery(state, d)
        state = _state(
            runs=last.new_runs,
            wickets=last.new_wickets,
            legal_balls=last.new_legal_balls,
            extras=last.new_extras,
        )

    assert last is not None
    assert state.legal_balls == 6
    assert state.runs == 10
    assert state.extras == 2
    assert format_overs(state.legal_balls) == "1.0"
    assert last.over_completed is True

    next_over = score_delivery(state, DeliveryInput(batter="A", bowler="C", runs_batter=1))
    assert (next_over.over_number, next_over.ball_number) == (1, 1)


def test_overs_format_run_rate_and_innings_completion() -> None:
    assert format_overs(0) == "0.0"
    assert format_overs(15) == "2.3"
    assert calculate_run_rate(0, 0) == 0.0
    assert calculate_run_rate(30, 15) == 12.0

    all_out = score_delivery(
        _state(runs=120, wickets=9, legal_balls=100),
        DeliveryInput(batter="A", bowler="B", wicket=True, dismissal_type=DismissalType.LBW),
    )
    assert all_out.innings_completed is True

    chased = score_delivery(
        _state(runs=149, wickets=3, legal_balls=110, target_runs=150),
        DeliveryInput(batter="A", bowler="B", runs_batter=1),
    )
    assert chased.innings_completed is True
