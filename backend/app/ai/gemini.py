import asyncio
from typing import Any

import httpx

from app.core.config import settings
from app.core.logging import get_logger

logger = get_logger(__name__)


async def generate_gemini_text(
    prompt: str,
    *,
    temperature: float = 0.4,
    max_output_tokens: int = 280,
    retries: int = 1,
) -> str | None:
    """Call Google Gemini REST API with timeout and transient-failure retry.

    Returns None when GEMINI_API_KEY is missing or the service is unavailable so
    callers fall back deterministically without breaking live cricket flows.
    """
    api_key = settings.gemini_api_key.strip()
    if not api_key:
        return None

    url = (
        f"https://generativelanguage.googleapis.com/v1beta/models/"
        f"{settings.gemini_model}:generateContent"
    )
    payload: dict[str, Any] = {
        "contents": [{"parts": [{"text": prompt}]}],
        "generationConfig": {
            "temperature": temperature,
            "maxOutputTokens": max_output_tokens,
        },
    }

    for attempt in range(retries + 1):
        try:
            async with httpx.AsyncClient(timeout=settings.gemini_timeout_seconds) as client:
                response = await client.post(
                    url,
                    headers={"x-goog-api-key": api_key, "Content-Type": "application/json"},
                    json=payload,
                )
                if response.status_code in (429, 500, 502, 503, 504) and attempt < retries:
                    await asyncio.sleep(0.25 * (attempt + 1))
                    continue
                response.raise_for_status()
                data = response.json()

            text = (
                data.get("candidates", [{}])[0]
                .get("content", {})
                .get("parts", [{}])[0]
                .get("text", "")
            )
            cleaned = str(text).strip()
            return cleaned or None
        except Exception as exc:
            if attempt < retries:
                await asyncio.sleep(0.25 * (attempt + 1))
                continue
            logger.warning("gemini_text_unavailable", error_type=type(exc).__name__)
            return None
    return None
