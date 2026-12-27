"""Secure CLI utility for provisioning or promoting an admin account.

Usage:
    python -m scripts.create_admin --name "Admin User" --email "admin@krikbuzz.live"

Password is read securely via prompt (or ADMIN_PASSWORD env var in CI/automation).
Never expose admin creation through public HTTP signup endpoints.
"""

import argparse
import getpass
import os
import sys
from pathlib import Path

# Ensure backend package root is importable when executed directly.
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.core.security import hash_password, normalize_email, validate_password_strength
from app.database.session import SessionLocal
from app.models.user import UserRole
from app.repositories.user_repository import UserRepository


def main() -> int:
    parser = argparse.ArgumentParser(description="Create or promote a Krikbuzz Live admin user.")
    parser.add_argument("--name", required=True, help="Admin full name")
    parser.add_argument("--email", required=True, help="Admin email address")
    args = parser.parse_args()

    password = os.environ.get("ADMIN_PASSWORD") or getpass.getpass("Admin password: ")
    try:
        validate_password_strength(password)
    except ValueError as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1

    email = normalize_email(args.email)
    with SessionLocal() as db:
        repo = UserRepository(db)
        existing = repo.get_by_email(email)
        if existing is not None:
            existing.role = UserRole.ADMIN
            existing.is_active = True
            existing.hashed_password = hash_password(password)
            db.commit()
            print(f"Promoted existing user {email} to admin.")
            return 0

        user = repo.create(
            name=args.name.strip(),
            email=email,
            hashed_password=hash_password(password),
            role=UserRole.ADMIN,
        )
        print(f"Created admin account {user.email} (id={user.id}).")
        return 0


if __name__ == "__main__":
    raise SystemExit(main())
