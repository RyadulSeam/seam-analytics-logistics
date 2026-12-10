"""FastAPI production entry point for Seam Analytics Engine."""

import asyncio
from collections import defaultdict, deque
from contextlib import asynccontextmanager
import json
import logging
import os
from pathlib import Path
import time
from typing import Any, Deque, Dict, List

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
import joblib
import pandas as pd
from pydantic import BaseModel, Field

try:
    from alerts import send_email_alert, send_telegram_alert
    from ai_copilot import seam_ai_copilot
except ImportError:
    from backend.alerts import send_email_alert, send_telegram_alert
    from backend.ai_copilot import seam_ai_copilot

load_dotenv()

logging.basicConfig(
    level=os.getenv("LOG_LEVEL", "INFO").upper(),
    format="%(asctime)s %(levelname)s [%(name)s] %(message)s",
)
logger = logging.getLogger(__name__)

ARTIFACTS_DIR = Path(__file__).resolve().parent / "artifacts"
ALERT_THRESHOLD_PCT = float(os.getenv("ALERT_THRESHOLD_PCT", "75.0"))

DELAY_MODEL = None
ETA_MODEL = None
METADATA: Dict[str, Any] = {}
ANALYTICS_SUMMARY: Dict[str, Any] = {}
MODEL_BENCHMARK: Dict[str, Any] = {}
HUB_CAPACITY_MAP: Dict[str, int] = {}

# Simple sliding-window in-memory rate limiter for expensive/external endpoints
_RATE_BUCKETS: Dict[str, Deque[float]] = defaultdict(deque)


def _check_rate_limit(client_ip: str, bucket: str, limit: int, window_s: int = 60) -> None:
    key = f"{bucket}:{client_ip}"
    now = time.monotonic()
    q = _RATE_BUCKETS[key]
    while q and (now - q[0]) > window_s:
        q.popleft()
    if len(q) >= limit:
        raise HTTPException(status_code=429, detail="Rate limit exceeded. Please retry shortly.")
    q.append(now)


def _load_artifacts() -> None:
    """Load ML pipelines and JSON artifacts once at startup."""
    global DELAY_MODEL, ETA_MODEL, METADATA, ANALYTICS_SUMMARY, MODEL_BENCHMARK, HUB_CAPACITY_MAP

    try:
        DELAY_MODEL = joblib.load(str(ARTIFACTS_DIR / "delay_model.joblib"))
        ETA_MODEL = joblib.load(str(ARTIFACTS_DIR / "eta_model.joblib"))
        logger.info("ML models loaded successfully")
    except Exception as exc:
        DELAY_MODEL = None
        ETA_MODEL = None
        logger.error("Failed to load ML models (%s)", type(exc).__name__)

    for attr, filename in [
        ("METADATA", "metadata.json"),
        ("ANALYTICS_SUMMARY", "analytics_summary.json"),
        ("MODEL_BENCHMARK", "model_benchmark.json"),
    ]:
        try:
            with open(ARTIFACTS_DIR / filename, "r", encoding="utf-8") as f:
                globals()[attr] = json.load(f)
        except Exception as exc:
            globals()[attr] = {}
            logger.error("Failed to load %s (%s)", filename, type(exc).__name__)

    HUB_CAPACITY_MAP = {
        h["hub_name"]: int(h["hub_capacity"])
        for h in METADATA.get("hub_details", [])
        if isinstance(h, dict) and "hub_name" in h and "hub_capacity" in h
    }


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Manage startup artifact loading and graceful shutdown."""
    _load_artifacts()
    yield
    logger.info("Shutting down Seam Analytics Engine")


class PredictInput(BaseModel):
    """Pre-dispatch inputs for delay risk classification and ETA regression."""

    hub_name: str = Field(..., min_length=1, max_length=80)
    vehicle_type: str = Field(..., min_length=1, max_length=40)
    vehicle_model: str = Field(..., min_length=1, max_length=80)
    vehicle_status: str = Field(..., min_length=1, max_length=40)
    breakdown_maintenance_count: int = Field(0, ge=0, le=500)
    alert: int = Field(0, ge=0, le=1)
    driver_id: str = Field(..., min_length=1, max_length=40)
    employment_type: str = Field(..., min_length=1, max_length=40)
    experience_years: float = Field(..., ge=0.0, le=80.0)
    performance_rating: float = Field(..., ge=1.0, le=5.0)
    hub_processing_time_hours: float = Field(..., ge=0.0, le=200.0)
    order_month: int = Field(..., ge=1, le=12)
    order_dayofweek: int = Field(..., ge=0, le=6)
    is_weekend: int = Field(..., ge=0, le=1)
    vehicle_age_days: float = Field(..., ge=0.0, le=20000.0)
    driver_tenure_days: float = Field(..., ge=0.0, le=25000.0)


class PredictOutput(BaseModel):
    """Model inference output."""

    delay_probability: float = Field(..., ge=0.0, le=100.0)
    is_delay: bool
    predicted_delivery_hours: float
    risk_level: str
    alert_triggered: bool = False


class ChatInput(BaseModel):
    """Input for Seam AI Copilot chat."""

    message: str = Field(..., min_length=1, max_length=1500)
    history: List[Dict[str, str]] = Field(default_factory=list, max_length=20)


class ChatOutput(BaseModel):
    """Output from Seam AI Copilot chat."""

    answer: str
    chart_spec: Dict[str, Any]
    actionable_recommendations: List[str]
    suggested_followups: List[str]


class AlertTestInput(BaseModel):
    """Input for test alert endpoint."""

    title: str = Field("System Test", min_length=1, max_length=120)
    payload_dict: Dict[str, Any] = Field(default_factory=dict)


class HealthOutput(BaseModel):
    """Health check output."""

    status: str
    service: str
    version: str
    models_loaded: bool


app = FastAPI(
    title="Seam Analytics Engine",
    description="Pre-dispatch delay risk ML, executive telemetry, Seam AI Copilot & Red Alerts",
    version="1.0.0",
    lifespan=lifespan,
)

# CORS: never combine wildcard origins with allow_credentials=True
raw_origins = os.getenv(
    "ALLOWED_ORIGINS",
    "http://localhost:5173,http://127.0.0.1:5173,https://ryadulseam.github.io",
)
allowed_origins = [o.strip() for o in raw_origins.split(",") if o.strip()]
allow_creds = "*" not in allowed_origins

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=allow_creds,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization"],
)


@app.middleware("http")
async def request_size_guard(request: Request, call_next):
    """Reject oversized payloads (> 64 KB) to protect free-tier memory."""
    content_length = request.headers.get("content-length")
    if content_length:
        try:
            if int(content_length) > 65536:
                return JSONResponse(status_code=413, content={"detail": "Payload too large"})
        except ValueError:
            return JSONResponse(status_code=400, content={"detail": "Invalid Content-Length header"})
    return await call_next(request)


@app.get("/health", response_model=HealthOutput)
async def health_check() -> HealthOutput:
    """Health check endpoint."""
    models_ok = DELAY_MODEL is not None and ETA_MODEL is not None
    return HealthOutput(
        status="healthy" if models_ok else "degraded",
        service="Seam Analytics Engine",
        version="1.0.0",
        models_loaded=models_ok,
    )


@app.get("/api/v1/metadata", response_model=Dict[str, Any])
async def get_metadata() -> Dict[str, Any]:
    """Return allowed dropdown choices and master asset details."""
    if not METADATA:
        raise HTTPException(status_code=503, detail="Metadata artifact unavailable")
    return METADATA


@app.get("/api/v1/analytics/summary", response_model=Dict[str, Any])
async def get_analytics_summary() -> Dict[str, Any]:
    """Return verified historical executive KPIs and breakdowns."""
    if not ANALYTICS_SUMMARY:
        raise HTTPException(status_code=503, detail="Analytics summary artifact unavailable")
    return ANALYTICS_SUMMARY


@app.get("/api/v1/models/benchmark", response_model=Dict[str, Any])
async def get_model_benchmark() -> Dict[str, Any]:
    """Return 5-fold CV + holdout multi-model benchmark report."""
    if not MODEL_BENCHMARK:
        raise HTTPException(status_code=503, detail="Model benchmark artifact unavailable")
    return MODEL_BENCHMARK


def _log_background_task_error(task: asyncio.Task) -> None:
    try:
        exc = task.exception()
        if exc is not None:
            logger.error("Background alert task failed (%s)", type(exc).__name__)
    except asyncio.CancelledError:
        pass


@app.post("/api/v1/predict", response_model=PredictOutput)
async def predict(input_data: PredictInput, request: Request) -> PredictOutput:
    """Predict delay probability and ETA hours using all 17 pre-dispatch features."""
    client_ip = request.client.host if request.client else "unknown"
    _check_rate_limit(client_ip, "predict", limit=120)

    if DELAY_MODEL is None or ETA_MODEL is None:
        raise HTTPException(status_code=503, detail="Prediction models are not loaded")

    hub_capacity = HUB_CAPACITY_MAP.get(input_data.hub_name, 210)
    features = {
        "hub_name": input_data.hub_name,
        "hub_capacity": hub_capacity,
        "vehicle_type": input_data.vehicle_type,
        "vehicle_model": input_data.vehicle_model,
        "vehicle_status": input_data.vehicle_status,
        "breakdown_maintenance_count": input_data.breakdown_maintenance_count,
        "alert": input_data.alert,
        "driver_id": str(input_data.driver_id).strip(),
        "employment_type": input_data.employment_type,
        "experience_years": input_data.experience_years,
        "performance_rating": input_data.performance_rating,
        "hub_processing_time_hours": input_data.hub_processing_time_hours,
        "order_month": input_data.order_month,
        "order_dayofweek": input_data.order_dayofweek,
        "is_weekend": input_data.is_weekend,
        "vehicle_age_days": input_data.vehicle_age_days,
        "driver_tenure_days": input_data.driver_tenure_days,
    }
    df = pd.DataFrame([features])

    try:
        delay_prob_raw = DELAY_MODEL.predict_proba(df)[:, 1]
        delay_probability = float(round(max(0.0, min(100.0, delay_prob_raw[0] * 100.0)), 2))
        pred_hours = float(round(max(0.5, float(ETA_MODEL.predict(df)[0])), 2))
    except Exception as exc:
        logger.error("Model inference error (%s)", type(exc).__name__)
        raise HTTPException(status_code=500, detail="Inference failed")

    if delay_probability > ALERT_THRESHOLD_PCT:
        risk_level = "HIGH"
    elif delay_probability > 35.0:
        risk_level = "MEDIUM"
    else:
        risk_level = "LOW"

    alert_triggered = risk_level == "HIGH"
    if alert_triggered:
        order_info = {
            "hub": input_data.hub_name,
            "vehicle": f"{input_data.vehicle_model} ({input_data.vehicle_type})",
            "driver": input_data.driver_id,
            "delay_prob": str(delay_probability),
            "predict_delay": True,
            "pred_hours": pred_hours,
            "risk_level": risk_level,
            "timestamp": pd.Timestamp.utcnow().isoformat(),
        }
        task = asyncio.create_task(_send_high_risk_alerts(risk_level, order_info))
        task.add_done_callback(_log_background_task_error)

    return PredictOutput(
        delay_probability=delay_probability,
        is_delay=delay_probability > 50.0,
        predicted_delivery_hours=pred_hours,
        risk_level=risk_level,
        alert_triggered=alert_triggered,
    )


async def _send_high_risk_alerts(risk_level: str, order_info: Dict[str, Any]) -> None:
    """Dispatch Telegram and SMTP Email alerts for high-risk predictions."""
    await send_telegram_alert(
        title="HIGH-RISK DELIVERY PREDICTION",
        payload_dict=order_info,
    )

    import html as html_lib

    html_body = f"""
    <html>
    <body>
        <h2>🔴 High-Risk Logistics Alert</h2>
        <p><strong>Hub:</strong> {html_lib.escape(str(order_info.get('hub', 'N/A')))}</p>
        <p><strong>Vehicle:</strong> {html_lib.escape(str(order_info.get('vehicle', 'N/A')))}</p>
        <p><strong>Driver ID:</strong> {html_lib.escape(str(order_info.get('driver', 'N/A')))}</p>
        <p><strong>Delay Probability:</strong> {html_lib.escape(str(order_info.get('delay_prob', 'N/A')))}%</p>
        <p><strong>Predicted ETA:</strong> {html_lib.escape(str(order_info.get('pred_hours', 'N/A')))} hrs</p>
        <p><strong>Risk Level:</strong> {html_lib.escape(risk_level)}</p>
        <p><strong>Timestamp:</strong> {html_lib.escape(str(order_info.get('timestamp', 'N/A')))}</p>
        <hr />
        <p><em>Automated alert from Seam Analytics</em></p>
    </body>
    </html>
    """
    dedup_ctx = f"{order_info.get('hub')}:{order_info.get('vehicle')}:{order_info.get('driver')}:{risk_level}"
    await send_email_alert(
        subject="HIGH-RISK: Delivery Prediction Alert",
        html_body=html_body,
        dedup_context=dedup_ctx,
    )


@app.post("/api/v1/alerts/test", response_model=Dict[str, Any])
async def test_alerts(test_input: AlertTestInput, request: Request) -> Dict[str, Any]:
    """Trigger test alert to verify Telegram/Email configuration."""
    client_ip = request.client.host if request.client else "unknown"
    _check_rate_limit(client_ip, "alerts_test", limit=10)

    import html as html_lib

    tg_res = await send_telegram_alert(
        title=test_input.title,
        payload_dict={"test": True, "order_info": test_input.payload_dict.get("order_info", test_input.payload_dict)},
    )
    email_res = await send_email_alert(
        subject=f"Test Alert: {test_input.title}",
        html_body=f"<p><strong>{html_lib.escape(test_input.title)}</strong></p><p>Test alert from Seam Analytics.</p>",
        is_test=True,
    )
    return {
        "status": "test_alerts_sent",
        "telegram": tg_res,
        "email": email_res,
    }


@app.post("/api/v1/ai/chat", response_model=ChatOutput)
async def ai_chat(chat_input: ChatInput, request: Request) -> ChatOutput:
    """Seam AI Copilot chat endpoint."""
    client_ip = request.client.host if request.client else "unknown"
    _check_rate_limit(client_ip, "ai_chat", limit=30)

    result = await seam_ai_copilot(chat_input.message, chat_input.history)
    return ChatOutput(
        answer=result.get("answer", "No analysis available."),
        chart_spec=result.get(
            "chart_spec",
            {
                "has_chart": False,
                "chart_type": "none",
                "title": "No Chart",
                "x_key": "name",
                "y_key": "value",
                "data": [],
            },
        ),
        actionable_recommendations=result.get("actionable_recommendations", []),
        suggested_followups=result.get("suggested_followups", []),
    )
