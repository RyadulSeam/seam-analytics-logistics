"""Async alerting engine for Seam Analytics — Telegram + SMTP Email with deduplication & fallback."""

import asyncio
from email.message import EmailMessage
import html
import logging
import os
import smtplib
import time
from typing import Any, Dict, Tuple

import httpx

logger = logging.getLogger(__name__)

TELEGRAM_API_BASE = "https://api.telegram.org/bot"
SMTP_HOST = os.getenv("SMTP_HOST", "smtp.gmail.com")
SMTP_PORT = int(os.getenv("SMTP_PORT", "587"))

# In-memory TTL cache to prevent duplicate alert storms for the same shipment/asset
_ALERT_DEDUP_CACHE: Dict[Tuple[str, ...], float] = {}


def _get_cooldown_seconds() -> int:
    try:
        return max(0, int(os.getenv("ALERT_COOLDOWN_SECONDS", "300")))
    except ValueError:
        return 300


def _is_duplicate(key: Tuple[str, ...]) -> bool:
    cooldown = _get_cooldown_seconds()
    if cooldown == 0:
        return False
    now = time.monotonic()
    # Prune expired entries opportunistically
    expired = [k for k, ts in _ALERT_DEDUP_CACHE.items() if now - ts >= cooldown]
    for k in expired:
        _ALERT_DEDUP_CACHE.pop(k, None)
    last_sent = _ALERT_DEDUP_CACHE.get(key)
    if last_sent is not None and (now - last_sent) < cooldown:
        return True
    _ALERT_DEDUP_CACHE[key] = now
    return False


def _extract_order_info(payload_dict: Dict[str, Any]) -> Dict[str, Any]:
    """Support both flat order dicts (from /predict) and nested {'order_info': ...} dicts."""
    if isinstance(payload_dict.get("order_info"), dict):
        merged = dict(payload_dict["order_info"])
        for k in ("risk_level", "risk", "test"):
            if k in payload_dict and k not in merged:
                merged[k] = payload_dict[k]
        return merged
    return payload_dict


async def send_telegram_alert(title: str, payload_dict: Dict[str, Any]) -> Dict[str, Any]:
    """Send an HTML-escaped alert to Telegram with deduplication, retries, and mock fallback."""
    bot_token = os.getenv("TELEGRAM_BOT_TOKEN", "").strip()
    chat_id = os.getenv("TELEGRAM_CHAT_ID", "").strip()
    order_info = _extract_order_info(payload_dict or {})
    is_test = bool(payload_dict.get("test") or order_info.get("test"))

    risk = str(order_info.get("risk_level") or order_info.get("risk") or "HIGH").upper()
    dedup_key = (
        "telegram",
        str(order_info.get("hub", "")),
        str(order_info.get("vehicle", "")),
        str(order_info.get("driver", "")),
        risk,
    )
    if not is_test and _is_duplicate(dedup_key):
        logger.info("Suppressed duplicate Telegram alert within cooldown for %s", dedup_key[1:])
        return {"sent": False, "channel": "telegram", "reason": "deduplicated"}

    if not bot_token or not chat_id:
        logger.warning(
            "[MOCK ALERT TRIGGERED] Telegram credentials not configured. Title=%s Hub=%s Risk=%s",
            title,
            order_info.get("hub", "N/A"),
            risk,
        )
        return {"sent": False, "channel": "telegram", "reason": "mock_not_configured"}

    emoji_map = {"HIGH": "🔴", "MEDIUM": "🟠", "LOW": "🟢"}
    emoji = emoji_map.get(risk, "🔴")

    lines = [
        f"<b>{emoji} {html.escape(title)}</b>",
        "",
        f"<b>Hub:</b> {html.escape(str(order_info.get('hub', 'N/A')))}",
        f"<b>Vehicle:</b> {html.escape(str(order_info.get('vehicle', 'N/A')))}",
        f"<b>Driver:</b> {html.escape(str(order_info.get('driver', 'N/A')))}",
        f"<b>Delay Probability:</b> {html.escape(str(order_info.get('delay_prob', 'N/A')))}%",
        f"<b>Predicted Delay:</b> {'YES' if order_info.get('predict_delay', False) else 'NO'}",
        f"<b>Predicted ETA:</b> {html.escape(str(order_info.get('pred_hours', 'N/A')))} hrs",
        f"<b>Risk Level:</b> {html.escape(risk)}",
        f"<b>Timestamp:</b> {html.escape(str(order_info.get('timestamp', 'N/A')))}",
        "",
        "<i>Automated pre-dispatch escalation from Seam Analytics</i>",
    ]

    payload = {
        "chat_id": chat_id,
        "text": "\n".join(lines),
        "parse_mode": "HTML",
    }
    url = f"{TELEGRAM_API_BASE}{bot_token}/sendMessage"

    last_err = None
    for attempt in range(3):
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                resp = await client.post(url, json=payload)
                resp.raise_for_status()
            logger.info("Telegram alert delivered (attempt %d)", attempt + 1)
            return {"sent": True, "channel": "telegram", "reason": "delivered"}
        except Exception as exc:
            last_err = str(type(exc).__name__)
            if attempt < 2:
                await asyncio.sleep(0.5 * (2**attempt))

    logger.error("Telegram alert failed after retries (%s)", last_err)
    return {"sent": False, "channel": "telegram", "reason": "delivery_failed"}


def _send_smtp_sync(sender: str, app_password: str, receiver: str, subject: str, html_body: str) -> None:
    """Synchronous SMTP TLS helper executed inside a worker thread."""
    msg = EmailMessage()
    msg["From"] = sender
    msg["To"] = receiver
    msg["Subject"] = subject
    msg.set_content("Seam Analytics High-Risk Delivery Alert. View in an HTML-capable client.")
    msg.add_alternative(html_body, subtype="html")

    with smtplib.SMTP(SMTP_HOST, SMTP_PORT, timeout=15) as server:
        server.ehlo()
        server.starttls()
        server.ehlo()
        server.login(sender, app_password)
        server.send_message(msg)


async def send_email_alert(
    subject: str,
    html_body: str,
    dedup_context: str = "",
    is_test: bool = False,
) -> Dict[str, Any]:
    """Send an HTML email alert via SMTP TLS with deduplication and mock fallback."""
    sender = os.getenv("ALERT_EMAIL_SENDER", "").strip()
    app_password = os.getenv("ALERT_EMAIL_APP_PASSWORD", "").strip()
    receiver = os.getenv("ALERT_EMAIL_RECEIVER", "").strip()

    if not is_test and dedup_context and _is_duplicate(("email", dedup_context)):
        logger.info("Suppressed duplicate Email alert within cooldown")
        return {"sent": False, "channel": "email", "reason": "deduplicated"}

    if not all([sender, app_password, receiver]):
        logger.warning("[MOCK ALERT TRIGGERED] Email credentials not configured. Subject=%s", subject)
        return {"sent": False, "channel": "email", "reason": "mock_not_configured"}

    try:
        await asyncio.to_thread(_send_smtp_sync, sender, app_password, receiver, subject, html_body)
        logger.info("Email alert delivered via SMTP")
        return {"sent": True, "channel": "email", "reason": "delivered"}
    except Exception as exc:
        logger.error("Email alert failed (%s)", type(exc).__name__)
        return {"sent": False, "channel": "email", "reason": "delivery_failed"}
