"""Vercel Python Serverless Function entrypoint for the Krikbuzz Live FastAPI backend.

Mounts the existing FastAPI ASGI app from `backend/app/main.py` at `/api/*`
without duplicating or modifying backend routes.
"""

import os
import sys
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent
BACKEND_DIR = ROOT_DIR / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

os.environ.setdefault("VERCEL", "1")
os.environ.setdefault("DEMO_SIMULATOR_ENABLED", "false")

from app.main import app  # noqa: E402, F401
