import asyncio
import os
import time
import uuid
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware

from app.api.v1.endpoints.admin import router as admin_router
from app.api.v1.endpoints.ai import router as ai_router
from app.api.v1.endpoints.auth import router as auth_router
from app.api.v1.endpoints.bigball import router as bigball_router
from app.api.v1.endpoints.chat import admin_mod_router, router as chat_router
from app.api.v1.endpoints.health import router as health_router
from app.api.v1.endpoints.matches import router as matches_router
from app.api.v1.endpoints.predictions import router as predictions_router
from app.api.v1.endpoints.rbac import router as rbac_router
from app.api.v1.router import api_router
from app.api.ws import router as ws_router
from app.api.ws_chat import router as ws_chat_router
from app.core.config import settings
from app.core.errors import register_exception_handlers
from app.core.logging import configure_logging, get_logger
from app.services.ai_commentary import commentary_worker
from app.simulator.manager import demo_simulator
from app.websockets.chat_manager import chat_ws_manager
from app.websockets.manager import ws_manager

configure_logging()
logger = get_logger(__name__)


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    """Handle application startup and shutdown lifecycle events."""
    logger.info(
        "application_starting",
        app_name=settings.app_name,
        environment=settings.app_env,
        api_v1_prefix=settings.api_v1_prefix,
        cors_origins=settings.cors_origin_list,
        demo_simulator_enabled=settings.demo_simulator_enabled,
    )
    is_serverless = os.environ.get("VERCEL") == "1"
    ws_manager.bind_loop(asyncio.get_running_loop())
    if settings.ai_commentary_enabled and settings.app_env != "test" and not is_serverless:
        commentary_worker.start(asyncio.get_running_loop())
    if settings.demo_simulator_enabled and settings.app_env != "test" and not is_serverless:
        await demo_simulator.start()
    try:
        yield
    finally:
        await demo_simulator.stop()
        await commentary_worker.stop()
        await ws_manager.shutdown()
        await chat_ws_manager.shutdown()
        logger.info("application_stopping", app_name=settings.app_name)


def create_application() -> FastAPI:
    """Create and configure the Krikbuzz Live FastAPI application."""
    application = FastAPI(
        title=settings.app_name,
        version="0.8.0",
        description="Real-time cricket companion API for Krikbuzz Live.",
        docs_url="/api/docs",
        redoc_url="/api/redoc",
        openapi_url="/api/openapi.json",
        lifespan=lifespan,
    )

    application.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @application.middleware("http")
    async def request_context_middleware(request: Request, call_next) -> Response:
        request_id = request.headers.get("X-Request-ID") or str(uuid.uuid4())
        request.state.request_id = request_id
        started_at = time.perf_counter()

        response = await call_next(request)
        duration_ms = round((time.perf_counter() - started_at) * 1000, 2)
        response.headers["X-Request-ID"] = request_id

        logger.info(
            "http_request",
            method=request.method,
            path=request.url.path,
            status_code=response.status_code,
            duration_ms=duration_ms,
            request_id=request_id,
        )
        return response

    register_exception_handlers(application)

    # Top-level endpoints required by Steps 1–7
    application.include_router(health_router, prefix="/api")
    application.include_router(auth_router, prefix="/api")
    application.include_router(rbac_router, prefix="/api")
    application.include_router(matches_router, prefix="/api")
    application.include_router(predictions_router, prefix="/api")
    application.include_router(admin_router, prefix="/api")
    application.include_router(chat_router, prefix="/api")
    application.include_router(admin_mod_router, prefix="/api")
    application.include_router(ai_router, prefix="/api")
    application.include_router(bigball_router, prefix="/api")
    application.include_router(ws_router)
    application.include_router(ws_chat_router)

    # Versioned API surface: /api/v1/*
    application.include_router(api_router, prefix=settings.api_v1_prefix)

    return application


app = create_application()
