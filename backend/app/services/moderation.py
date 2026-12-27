import json
import re
from typing import Any

import httpx

from app.core.config import settings
from app.core.logging import get_logger
from app.models.chat import ModerationAction, ModerationSource, ModerationStatus
from app.schemas.chat import ModerationResult

logger = get_logger(__name__)

# Normalize common leetspeak / obfuscation attempts used to bypass moderation.
_LEET_MAP = str.maketrans(
    {
        "0": "o",
        "1": "i",
        "3": "e",
        "4": "a",
        "5": "s",
        "7": "t",
        "@": "a",
        "$": "s",
        "!": "i",
    }
)

_HIGH_SEVERITY_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    ("Threats", re.compile(r"\b(kill\s+you|murder\s+you|i\s+will\s+hurt\s+you|bomb\s+threat|shoot\s+you)\b", re.I)),
    ("Hate speech", re.compile(r"\b(go\s+back\s+to\s+your\s+country|subhuman|ethnic\s+slur)\b", re.I)),
)

_ABUSIVE_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    ("Abuse", re.compile(r"\b(fuck\s*(you|off|ing)?|motherfucker|bitch|asshole|bastard|dickhead|slut|whore|cunt)\b", re.I)),
    ("Harassment", re.compile(r"\b(you\s+are\s+(trash|worthless|idiot|stupid|loser)|kill\s+yourself|kys)\b", re.I)),
)

_SUSPICIOUS_LINK_RE = re.compile(
    r"(https?://\S+|www\.\S+|\b(?:bit\.ly|tinyurl\.com|t\.me|telegram\.me|free-crypto|bet365-hack|win-cash)\S*)",
    re.I,
)

_REPEATED_CHAR_RE = re.compile(r"(.)\1{9,}")
_CRICKET_SAFE_RE = re.compile(
    r"^[a-zA-Z0-9\s!?.,'\-\U0001F300-\U0001FAFF\u2600-\u27BF]+$"
)
_SAFE_KEYWORDS = (
    "six", "four", "wicket", "out", "bowled", "caught", "go ", "come on",
    "great shot", "nice ball", "what a", "boom", "lets go", "let's go",
    "mumbai", "bengaluru", "india", "australia", "mum", "blr", "gg",
)

_GEMINI_PROMPT = """You are a cricket fan chat moderator for Krikbuzz Live.
Analyze the user's message carefully for: abusive language, hate speech, harassment,
threats/violence, spam, scams, inappropriate content, suspicious links, or filter bypasses.

IMPORTANT RULES:
- Friendly cricket banter, rivalry, sarcasm about match performance, and cheering for a team are ALLOWED.
- Do NOT flag users merely for supporting a team or criticizing a player's shot.
- Respond ONLY with valid JSON containing these exact keys:
{
  "moderation_status": "APPROVED" | "FLAGGED" | "BLOCKED",
  "category": "clean" | "Abuse" | "Hate speech" | "Harassment" | "Threats" | "Spam" | "Suspicious Link" | "Other",
  "toxicity_score": number between 0 and 1,
  "confidence_score": number between 0 and 1,
  "reason": short explanation,
  "recommended_action": "ALLOW" | "WARN" | "DELETE" | "TEMPORARY_MUTE" | "SEND_TO_ADMIN"
}
"""


def _normalize_for_filter(text: str) -> str:
    lowered = text.lower()
    # Collapse obfuscated punctuation/spaces between single letters like "f.u.c.k"
    compact = re.sub(r"(?<=\b[a-z])[._*\-\s]+(?=[a-z]\b)", "", lowered)
    return compact.translate(_LEET_MAP)


def _run_deterministic_filters(
    content: str,
    recent_user_messages: list[str],
) -> tuple[ModerationResult | None, bool]:
    """Return (decision, should_skip_ai).

    - If an obvious violation is caught, returns decision with skip_ai=True.
    - If obviously harmless cricket banter, returns APPROVED decision with skip_ai=True.
    - Otherwise returns (None, False) so Gemini provides contextual moderation.
    """
    normalized = _normalize_for_filter(content)

    # 1. Duplicate / repeated message spam check.
    stripped_lower = " ".join(content.lower().split())
    if recent_user_messages:
        dup_count = sum(
            1 for prev in recent_user_messages if " ".join(prev.lower().split()) == stripped_lower
        )
        if dup_count >= 2:
            return (
                ModerationResult(
                    moderation_status=ModerationStatus.BLOCKED,
                    category="Spam",
                    toxicity_score=0.6,
                    confidence_score=0.95,
                    reason="Repeated identical message detected (spam filter).",
                    recommended_action=ModerationAction.WARN,
                    source=ModerationSource.RULE,
                ),
                True,
            )

    # 2. Extreme repeated character flooding.
    if _REPEATED_CHAR_RE.search(content):
        return (
            ModerationResult(
                moderation_status=ModerationStatus.FLAGGED,
                category="Spam",
                toxicity_score=0.45,
                confidence_score=0.85,
                reason="Excessive repeated characters detected.",
                recommended_action=ModerationAction.SEND_TO_ADMIN,
                source=ModerationSource.RULE,
            ),
            True,
        )

    # 3. Suspicious links / phishing URLs.
    if _SUSPICIOUS_LINK_RE.search(content):
        return (
            ModerationResult(
                moderation_status=ModerationStatus.BLOCKED,
                category="Suspicious Link",
                toxicity_score=0.75,
                confidence_score=0.9,
                reason="External or suspicious link is not allowed in live fan chat.",
                recommended_action=ModerationAction.DELETE,
                source=ModerationSource.RULE,
            ),
            True,
        )

    # 4. High-severity threats & hate speech (also catches normalized bypasses).
    for category, pattern in _HIGH_SEVERITY_PATTERNS:
        if pattern.search(content) or pattern.search(normalized):
            return (
                ModerationResult(
                    moderation_status=ModerationStatus.BLOCKED,
                    category=category,
                    toxicity_score=0.95,
                    confidence_score=0.94,
                    reason=f"Detected high-severity {category.lower()} language.",
                    recommended_action=ModerationAction.SEND_TO_ADMIN,
                    source=ModerationSource.RULE,
                ),
                True,
            )

    # 5. Obvious abusive / harassment language.
    for category, pattern in _ABUSIVE_PATTERNS:
        if pattern.search(content) or pattern.search(normalized):
            return (
                ModerationResult(
                    moderation_status=ModerationStatus.BLOCKED,
                    category=category,
                    toxicity_score=0.86,
                    confidence_score=0.9,
                    reason=f"Detected {category.lower()} language violating community rules.",
                    recommended_action=ModerationAction.WARN,
                    source=ModerationSource.RULE,
                ),
                True,
            )

    # 6. Fast-path clearly harmless very short cricket cheers to avoid unnecessary Gemini calls.
    if (
        len(content) <= 32
        and len(stripped_lower.split()) <= 4
        and _CRICKET_SAFE_RE.match(content)
        and any(kw in stripped_lower for kw in _SAFE_KEYWORDS)
    ):
        return (
            ModerationResult(
                moderation_status=ModerationStatus.APPROVED,
                category="clean",
                toxicity_score=0.02,
                confidence_score=0.96,
                reason="Friendly cricket cheer (fast-path allow).",
                recommended_action=ModerationAction.ALLOW,
                source=ModerationSource.RULE,
            ),
            True,
        )

    return None, False


def _apply_thresholds(result: ModerationResult) -> ModerationResult:
    """Enforce configurable confidence/toxicity thresholds so uncertain AI predictions don't block."""
    if result.moderation_status == ModerationStatus.BLOCKED:
        if result.confidence_score < settings.moderation_block_confidence:
            return result.model_copy(
                update={
                    "moderation_status": ModerationStatus.FLAGGED,
                    "recommended_action": ModerationAction.SEND_TO_ADMIN,
                }
            )
    elif (
        result.moderation_status == ModerationStatus.APPROVED
        and result.toxicity_score >= settings.moderation_flag_threshold
    ):
        return result.model_copy(
            update={
                "moderation_status": ModerationStatus.FLAGGED,
                "recommended_action": ModerationAction.SEND_TO_ADMIN,
            }
        )
    return result


async def _call_gemini_moderation(content: str) -> ModerationResult | None:
    """Call Gemini REST API with strict timeout. Returns None if unavailable or invalid."""
    api_key = settings.gemini_api_key.strip()
    if not api_key:
        return None

    url = (
        f"https://generativelanguage.googleapis.com/v1beta/models/"
        f"{settings.gemini_model}:generateContent"
    )
    payload: dict[str, Any] = {
        "contents": [
            {
                "parts": [
                    {"text": f"{_GEMINI_PROMPT}\n\nMessage to moderate:\n\"\"\"{content}\"\"\""}
                ]
            }
        ],
        "generationConfig": {
            "temperature": 0.0,
            "responseMimeType": "application/json",
        },
    }

    try:
        async with httpx.AsyncClient(timeout=settings.gemini_timeout_seconds) as client:
            response = await client.post(
                url,
                headers={"x-goog-api-key": api_key, "Content-Type": "application/json"},
                json=payload,
            )
            response.raise_for_status()
            data = response.json()

        raw_text = (
            data.get("candidates", [{}])[0]
            .get("content", {})
            .get("parts", [{}])[0]
            .get("text", "")
        )
        parsed = json.loads(raw_text)
        result = ModerationResult(
            moderation_status=ModerationStatus(str(parsed.get("moderation_status", "APPROVED")).upper()),
            category=str(parsed.get("category", "clean"))[:64],
            toxicity_score=max(0.0, min(1.0, float(parsed.get("toxicity_score", 0.0)))),
            confidence_score=max(0.0, min(1.0, float(parsed.get("confidence_score", 0.5)))),
            reason=str(parsed.get("reason", "AI moderation review."))[:500],
            recommended_action=ModerationAction(str(parsed.get("recommended_action", "ALLOW")).upper()),
            source=ModerationSource.GEMINI,
        )
        return _apply_thresholds(result)
    except Exception as exc:
        # Never log API keys or leak secrets; degrade gracefully.
        logger.warning("gemini_moderation_unavailable", error_type=type(exc).__name__)
        return None


async def moderate_message(
    content: str,
    recent_user_messages: list[str] | None = None,
) -> ModerationResult:
    """Analyze a chat message using deterministic filters, Gemini AI, and safe fallback."""
    rule_result, skip_ai = _run_deterministic_filters(content, recent_user_messages or [])
    if skip_ai and rule_result is not None:
        return rule_result

    ai_result = await _call_gemini_moderation(content)
    if ai_result is not None:
        return ai_result

    # Safe fallback when Gemini is unconfigured or temporarily unreachable:
    # Approve ordinary messages; flag suspicious punctuation/caps/long bursts for review.
    uppercase_ratio = (
        sum(1 for c in content if c.isupper()) / max(1, sum(1 for c in content if c.isalpha()))
    )
    if len(content) > 280 or uppercase_ratio > 0.85:
        return ModerationResult(
            moderation_status=ModerationStatus.FLAGGED,
            category="Other",
            toxicity_score=0.5,
            confidence_score=0.4,
            reason="Queued for admin review (AI moderation unavailable).",
            recommended_action=ModerationAction.SEND_TO_ADMIN,
            source=ModerationSource.FALLBACK,
        )

    return ModerationResult(
        moderation_status=ModerationStatus.APPROVED,
        category="clean",
        toxicity_score=0.05,
        confidence_score=0.65,
        reason="Passed deterministic checks (AI moderation not configured or unavailable).",
        recommended_action=ModerationAction.ALLOW,
        source=ModerationSource.FALLBACK,
    )
