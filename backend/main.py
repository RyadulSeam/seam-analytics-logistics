"""FastAPI main entry point for Seam Analytics Production Backend."""

import asyncio
import json
import os
import logging
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, Dict, List, Optional

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

try:
    from alerts import send_email_alert, send_telegram_alert
    from ai_copilot import seam_ai_copilot
except ImportError:
    from backend.alerts import send_email_alert, send_telegram_alert
    from backend.ai_copilot import seam_ai_copilot

logger = logging.getLogger(__name__)

# Resolve artifacts dir relative to this file's location (works when run from
# inside backend/ or from project root via `uvicorn main:app`)
ARTIFACTS_DIR = Path(__file__).resolve().parent / "artifacts"

# ── Artifact loading at lifespan ─────────────────────────────────────
DELAY_MODEL = None
ETA_MODEL = None
METADATA = None
ANALYTICS_SUMMARY = None
MODEL_BENCHMARK = None


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Load artifacts on startup."""
    global DELAY_MODEL, ETA_MODEL, METADATA, ANALYTICS_SUMMARY, MODEL_BENCHMARK

    # Load models
    try:
        import joblib
        DELAY_MODEL = joblib.load(str(ARTIFACTS_DIR / "delay_model.joblib"))
        ETA_MODEL = joblib.load(str(ARTIFACTS_DIR / "eta_model.joblib"))
        logger.info("Models loaded successfully")
    except Exception as e:
        logger.error("Failed to load models: %s", e)

    # Load metadata
    try:
        with open(str(ARTIFACTS_DIR / "metadata.json"), "r", encoding="utf-8") as f:
            METADATA = json.load(f)
        logger.info("Metadata loaded successfully")
    except Exception as e:
        logger.error("Failed to load metadata: %s", e)

    # Load analytics summary
    try:
        with open(str(ARTIFACTS_DIR / "analytics_summary.json"), "r", encoding="utf-8") as f:
            ANALYTICS_SUMMARY = json.load(f)
        logger.info("Analytics summary loaded successfully")
    except Exception as e:
        logger.error("Failed to load analytics summary: %s", e)

    # Load model benchmark
    try:
        with open(str(ARTIFACTS_DIR / "model_benchmark.json"), "r", encoding="utf-8") as f:
            MODEL_BENCHMARK = json.load(f)
        logger.info("Model benchmark loaded successfully")
    except Exception as e:
        logger.error("Failed to load model benchmark: %s", e)

    yield

    # Cleanup on shutdown
    logger.info("Shutting down Seam Analytics Engine")


# ── Pydantic models ──────────────────────────────────────────────────

class PredictInput(BaseModel):
    """Pre-dispatch inputs for delay prediction."""
    hub_name: str = Field(..., description="Name of the hub/warehouse")
    vehicle_type: str = Field(..., description="Type of vehicle (e.g., Van, Truck, Cargo)")
    vehicle_model: str = Field(..., description="Specific vehicle model")
    vehicle_status: str = Field(..., description="Vehicle status (Active, Maintenance, etc.)")
    breakdown_maintenance_count: int = Field(
        0, description="Number of breakdown/maintenance events"
    )
    alert: int = Field(0, description="Alert flag (0=normal, 1=alert)")
    driver_id: str = Field(..., description="Driver identifier")
    employment_type: str = Field(..., description="Driver employment type")
    experience_years: float = Field(
        ..., description="Driver's years of experience"
    )
    performance_rating: float = Field(
        ..., description="Driver performance rating"
    )
    hub_processing_time_hours: float = Field(
        ..., description="Hub processing time in hours"
    )
    order_month: int = Field(..., description="Order month (1-12)")
    order_dayofweek: int = Field(..., description="Day of week (0=Mon, 6=Sun)")
    is_weekend: int = Field(..., description="Is weekend flag (0/1)")
    vehicle_age_days: float = Field(
        ..., description="Vehicle age in days since purchase"
    )
    driver_tenure_days: float = Field(
        ..., description="Driver tenure in days since hire"
    )


class PredictOutput(BaseModel):
    """Predicted output from the model."""
    delay_probability: float = Field(
        ..., ge=0, le=100, description="Probability of delay as percentage"
    )
    is_delay: bool = Field(description="Whether delay is predicted")
    predicted_delivery_hours: float = Field(
        ..., description="Predicted delivery time in hours"
    )
    risk_level: str = Field(
        ..., description="Risk level: LOW, MEDIUM, or HIGH"
    )


class ChatInput(BaseModel):
    """Input for AI copilot chat."""
    message: str = Field(..., description="User message/query")
    history: List[Dict[str, str]] = Field(
        default=[], description="Chat history for context"
    )


class ChatOutput(BaseModel):
    """Output from AI copilot chat."""
    answer: str = Field(..., description="Markdown formatted executive analysis")
    chart_spec: Dict[str, Any] = Field(
        ..., description="Chart specification for visualization"
    )
    actionable_recommendations: List[str] = Field(
        ..., description="List of actionable recommendations"
    )
    suggested_followups: List[str] = Field(
        ..., description="Suggested follow-up questions"
    )


class AlertTestInput(BaseModel):
    """Input for test alert endpoint."""
    title: str = Field("System Test", description="Alert title")
    payload_dict: Dict[str, Any] = Field(
        ..., description="Alert payload with order details"
    )


class HealthOutput(BaseModel):
    """Health check output."""
    status: str = Field(..., description="Service health status")
    service: str = Field(..., description="Service name")
    version: str = Field(..., description="Service version")


# ── FastAPI app setup ────────────────────────────────────────────────
app = FastAPI(
    title="Seam Analytics Engine",
    description="Production backend with AI copilot, alerts, and multi-cloud Docker deployment",
    version="1.0.0",
    lifespan=lifespan,
)

# CORS
allowed_origins = os.getenv("ALLOWED_ORIGINS", "*").split(",")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in allowed_origins if o.strip()],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ── Endpoints ────────────────────────────────────────────────────────

@app.get("/health", response_model=HealthOutput)
async def health_check() -> HealthOutput:
    """Health check endpoint."""
    return HealthOutput(
        status="healthy",
        service="Seam Analytics Engine",
        version="1.0.0",
    )


@app.get("/api/v1/metadata", response_model=Dict[str, Any])
async def get_metadata() -> Dict[str, Any]:
    """Return allowed dropdown choices."""
    if METADATA:
        return METADATA
    return {
        "hubs": [],
        "vehicles": [],
        "drivers": [],
        "vehicle_types": [],
    }


@app.get("/api/v1/analytics/summary", response_model=Dict[str, Any])
async def get_analytics_summary() -> Dict[str, Any]:
    """Cached executive KPIs."""
    if ANALYTICS_SUMMARY:
        return ANALYTICS_SUMMARY
    return {
        "total_orders": 27979,
        "delayed_rate": 0.2112,
        "on_time_rate": 0.7888,
        "avg_delivery_hours": 35.78,
    }


@app.get("/api/v1/models/benchmark", response_model=Dict[str, Any])
async def get_model_benchmark() -> Dict[str, Any]:
    """Detailed multi-model benchmark report."""
    if MODEL_BENCHMARK:
        return MODEL_BENCHMARK
    return {
        "best_classifier": {
            "model": "Unknown",
            "roc_auc": 0,
            "f1": 0,
            "accuracy": 0,
            "model_size_mb": 0,
        },
        "best_regressor": {
            "model": "Unknown",
            "rmse": 0,
            "mae": 0,
            "r2": 0,
            "model_size_mb": 0,
        },
    }


@app.post("/api/v1/predict", response_model=PredictOutput)
async def predict(input_data: PredictInput) -> PredictOutput:
    """Predict delay probability and delivery hours from pre-dispatch inputs.

    Uses the best classifier (MLPClassifier) for delay probability and best regressor
    (Ridge) for delivery time prediction. If delay probability > 75%, triggers async
    Telegram and Email red alerts.
    """
    import numpy as np
    import pandas as pd
    import joblib
    import os

    artifacts_dir = os.path.join(os.path.dirname(__file__), "artifacts")

    # ── Import required modules ──────────────────────────────────────
    import json
    import numpy as np
    import pandas as pd

    # Build feature array in the exact order expected by the model
    features = {
        "hub_name": input_data.hub_name,
        "hub_capacity": 100,  # default; in production would come from lookup
        "vehicle_type": input_data.vehicle_type,
        "vehicle_model": input_data.vehicle_model,
        "vehicle_status": input_data.vehicle_status,
        "driver_id": input_data.driver_id,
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

    # Convert to DataFrame
    df = pd.DataFrame([features])

    # Load models (use global models loaded at startup if available, else load manually)
    try:
        cls_model = DELAY_MODEL or joblib.load(os.path.join(artifacts_dir, "delay_model.joblib"))
        reg_model = ETA_MODEL or joblib.load(os.path.join(artifacts_dir, "eta_model.joblib"))
    except Exception as e:
        logger.error("Failed to load models for prediction: %s", e)
        raise HTTPException(status_code=500, detail="Models not available")

    # Predict using the pipelines (already contain preprocessing)
    # Classification: delay probability
    try:
        delay_prob_raw = cls_model.predict_proba(df)[:, 1]
        delay_probability = float(round(delay_prob_raw[0] * 100, 2))
    except Exception as e:
        logger.error("Classification prediction failed: %s", e)
        delay_probability = 0.0

    # Regression: predicted delivery hours
    try:
        pred_hours = float(round(reg_model.predict(df)[0], 2))
    except Exception as e:
        logger.error("Regression prediction failed: %s", e)
        pred_hours = 35.78  # fallback to average

    # Risk level determination
    if delay_probability > 75:
        risk_level = "HIGH"
    elif delay_probability > 35:
        risk_level = "MEDIUM"
    else:
        risk_level = "LOW"

    # ── If HIGH risk, trigger async alerts ────────────────────────────
    if risk_level == "HIGH":
        order_info = {
            "hub": input_data.hub_name,
            "vehicle": input_data.vehicle_type,
            "driver": input_data.driver_id,
            "delay_prob": str(delay_probability),
            "predict_delay": True,
            "pred_hours": pred_hours,
            "timestamp": pd.Timestamp.now().isoformat(),
        }

        # Fire-and-forget: don't wait for alerts to complete
        asyncio.create_task(_send_high_risk_alerts(risk_level, order_info))

    return PredictOutput(
        delay_probability=delay_probability,
        is_delay=delay_probability > 50,
        predicted_delivery_hours=pred_hours,
        risk_level=risk_level,
    )


async def _send_high_risk_alerts(risk_level: str, order_info: Dict[str, Any]) -> None:
    """Send both Telegram and Email alerts for high-risk predictions."""

    # Telegram alert
    await send_telegram_alert(
        title="🔴 HIGH-RISK DELIVERY PREDICTION",
        payload_dict=order_info,
    )

    # Build HTML email body
    emoji_map = {"HIGH": "🔴", "MEDIUM": "🟠", "LOW": "🟢"}
    emoji = emoji_map.get(risk_level, "🟠")

    html_body = f"""
    <html>
    <body>
        <h2>{emoji} High-Risk Logistics Alert</h2>
        <p><strong>Title:</strong> HIGH-RISK DELIVERY PREDICTION</p>
        <p><strong>Hub:</strong> {order_info.get('hub', 'N/A')}</p>
        <p><strong>Vehicle:</strong> {order_info.get('vehicle', 'N/A')}</p>
        <p><strong>Driver:</strong> {order_info.get('driver', 'N/A')}</p>
        <p><strong>Delay Probability:</strong> {order_info.get('delay_prob', 'N/A')}%</p>
        <p><strong>Predicted Delay:</strong> YES</p>
        <p><strong>Predicted Delivery Hours:</strong> {order_info.get('pred_hours', 'N/A')} hrs</p>
        <p><strong>Risk Level:</strong> {risk_level}</p>
        <p><strong>Timestamp:</strong> {order_info.get('timestamp', 'N/A')}</p>
        <hr />
        <p><em>This is an automated alert from Seam Analytics AI Copilot</em></p>
    </body>
    </html>
    """

    await send_email_alert(
        subject="🔴 HIGH-RISK: Delivery Prediction Alert",
        html_body=html_body,
    )


@app.post("/api/v1/alerts/test", response_model=Dict[str, str])
async def test_alerts(test_input: AlertTestInput) -> Dict[str, str]:
    """Trigger test alert to verify Telegram/Email credentials."""
    # Send Telegram test alert
    await send_telegram_alert(
        title=test_input.title,
        payload_dict={"test": True, "payload_dict": test_input.payload_dict},
    )

    # Send email test alert
    await send_email_alert(
        subject=f"Test Alert: {test_input.title}",
        html_body=f"<p>{test_input.title}</p><p>This is a test alert from Seam Analytics.</p>",
    )

    return {"status": "test_alerts_sent"}


@app.post("/api/v1/ai/chat", response_model=ChatOutput)
async def ai_chat(chat_input: ChatInput) -> ChatOutput:
    """Seam AI Copilot chat endpoint.

    Returns executive-grade JSON analysis matching the exact schema:
    {answer, chart_spec, actionable_recommendations, suggested_followups}
    """
    result = await seam_ai_copilot(chat_input.message, chat_input.history)

    # Ensure the result matches the expected output structure
    return ChatOutput(
        answer=result.get("answer", "No analysis available"),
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
        actionable_recommendations=result.get(
            "actionable_recommendations", []
        ),
        suggested_followups=result.get("suggested_followups", []),
    )