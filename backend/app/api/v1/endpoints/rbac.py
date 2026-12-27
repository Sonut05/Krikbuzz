from fastapi import APIRouter, Depends

from app.api.deps import require_admin, require_fan
from app.models.user import User

router = APIRouter(tags=["rbac"])


@router.get("/fan/access", summary="Verify fan-or-admin access")
def fan_access(current_user: User = Depends(require_fan)) -> dict[str, str]:
    """Protected endpoint accessible to authenticated fans and admins."""
    return {
        "status": "ok",
        "role": current_user.role.value,
        "scope": "fan",
    }


@router.get("/admin/status", summary="Verify admin-only access")
def admin_status(current_user: User = Depends(require_admin)) -> dict[str, str]:
    """Admin-only operations readiness endpoint (Step 3+ match controls hook in here)."""
    return {
        "status": "ok",
        "role": current_user.role.value,
        "scope": "admin",
        "message": "Admin access verified.",
    }
