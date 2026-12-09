"""Async alerting engine for Seam Analytics — Telegram + Email with graceful fallback."""

import json
import logging
import os
from typing import Any, Dict

import httpx

logger = logging.getLogger(__name__)

# ── Telegram ──────────────────────────────────────────────────────────
TELEGRAM_BOT_TOKEN = os.getenv("TELEGRAM_BOT_TOKEN")
TELEGRAM_CHAT_ID = os.getenv("TELEGRAM_CHAT_ID")

TELEGRAM_API_BASE = "https://api.telegram.org/bot"


async def send_telegram_alert(title: str, payload_dict: Dict[str, Any]) -> None:
    """Send an alert to Telegram with order details and high-risk warning."""
    if not TELEGRAM_BOT_TOKEN or not TELEGRAM_CHAT_ID:
        logger.warning("[MOCK ALERT TRIGGERED] Telegram credentials not configured. Payload: %s", payload_dict)
        return

    emoji_map = {
        "HIGH": "🔴",
        "MEDIUM": "🟠",
        "LOW": "🟢",
    }

    risk = payload_dict.get("risk", "MEDIUM")
    emoji = emoji_map.get(risk, "🟠")

    # Build a detailed order summary
    order_info = payload_dict.get("order_info", {})
    lines = [
        f"*{emoji} High-Risk Logistics Alert*",
        f"*{title}*",
        "",
        f"> *Hub:* {order_info.get('hub', 'N/A')}",
        f"> *Vehicle:* {order_info.get('vehicle', 'N/A')}",
        f"> *Driver:* {order_info.get('driver', 'N/A')}",
        f"> *Delay Probability:* {order_info.get('delay_prob', 'N/A')}%",
        f"> *Predicted Delay:* {'YES' if order_info.get('predict_delay', False) else 'NO'}",
        f"> *Predicted Delivery Hours:* {order_info.get('pred_hours', 'N/A')} hrs",
        f"> *Risk Level:* {risk}",
        f"> *Timestamp:* {order_info.get('timestamp', 'N/A')}",
        "",
        "_This is an automated alert from Seam Analytics AI Copilot_",
    ]

    message = "\n".join(lines)

    payload = {
        "chat_id": TELEGRAM_CHAT_ID,
        "text": message,
        "parse_mode": "Markdown",
    }

    url = f"{TELEGRAM_API_BASE}{TELEGRAM_BOT_TOKEN}/sendMessage"

    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.post(url, json=payload)
            resp.raise_for_status()
    except Exception as e:
        logger.error("Telegram alert failed: %s", e)


# ── Email ─────────────────────────────────────────────────────────────
ALERT_EMAIL_SENDER = os.getenv("ALERT_EMAIL_SENDER")
ALERT_EMAIL_APP_PASSWORD = os.getenv("ALERT_EMAIL_APP_PASSWORD")
ALERT_EMAIL_RECEIVER = os.getenv("ALERT_EMAIL_RECEIVER")

SMTP_HOST = "smtp.gmail.com"
SMTP_PORT = 587


async def send_email_alert(subject: str, html_body: str) -> None:
    """Send an HTML email alert."""
    if not all([ALERT_EMAIL_SENDER, ALERT_EMAIL_APP_PASSWORD, ALERT_EMAIL_RECEIVER]):
        logger.warning("[MOCK ALERT TRIGGERED] Email credentials not configured. Subject: %s", subject)
        return

    # In production, this would use smtplib. For now, log the full email content.
    logger.info("=== EMAIL ALERT (HTML) ===")
    logger.info("From: %s", ALERT_EMAIL_SENDER)
    logger.info("To: %s", ALERT_EMAIL_RECEIVER)
    logger.info("Subject: %s", subject)
    logger.info("Body:\n%s\n", html_body)
    logger.info("=== END EMAIL ALERT ===")

    # TODO: Uncomment for production:
    # import smtplib
    # from email.message import EmailMessage
    #
    # msg = EmailMessage()
    # msg["From"] = ALERT_EMAIL_SENDER
    # msg["To"] = ALERT_EMAIL_RECEIVER
    # msg["Subject"] = subject
    # msg.set_content("Seam Analytics Alert")
    # msg.add_alternative(html_body, subtype="html")
    #
    # async with httpx.AsyncClient(timeout=15.0) as client:
    #     # In reality, you'd use a proper SMTP client, not httpx
    #     pass