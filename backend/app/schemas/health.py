from typing import Literal

from pydantic import BaseModel


class HealthResponse(BaseModel):
    """Minimal liveness response schema."""

    status: Literal["ok"] = "ok"
