from fastapi import APIRouter

from app.api.v1.endpoints import admin, ai, auth, bigball, chat, health, matches, predictions, rbac

api_router = APIRouter()
api_router.include_router(health.router)
api_router.include_router(auth.router)
api_router.include_router(rbac.router)
api_router.include_router(matches.router)
api_router.include_router(predictions.router)
api_router.include_router(admin.router)
api_router.include_router(chat.router)
api_router.include_router(chat.admin_mod_router)
api_router.include_router(ai.router)
api_router.include_router(bigball.router)
