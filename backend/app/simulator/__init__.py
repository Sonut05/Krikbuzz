"""Always-live demo match simulator package."""

from app.simulator.engine import ensure_demo_match_initialized, step_match_delivery
from app.simulator.generator import DEMO_MATCH_ID
from app.simulator.manager import DemoSimulatorManager, demo_simulator

__all__ = [
    "DEMO_MATCH_ID",
    "DemoSimulatorManager",
    "demo_simulator",
    "ensure_demo_match_initialized",
    "step_match_delivery",
]
