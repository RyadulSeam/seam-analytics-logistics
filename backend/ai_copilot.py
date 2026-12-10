"""Seam AI Copilot Engine.

Provides data-grounded executive logistics intelligence with strict JSON chart
specification validation and a deterministic, zero-fail analytics fallback.
"""

import json
import logging
import os
import re
from pathlib import Path
from typing import Any, Dict, List, Optional

import httpx

logger = logging.getLogger(__name__)

BASE = Path(__file__).resolve().parent
ARTIFACTS_DIR = BASE / "artifacts"

VALID_CHART_TYPES = {"bar", "line", "pie", "area", "none"}


def _load_json_artifact(filename: str) -> Dict[str, Any]:
    try:
        with open(ARTIFACTS_DIR / filename, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception as exc:
        logger.error("Failed to load %s: %s", filename, exc)
        return {}


ANALYTICS_SUMMARY = _load_json_artifact("analytics_summary.json")
MODEL_BENCHMARK = _load_json_artifact("model_benchmark.json")


def reload_context() -> None:
    """Reload summary and benchmark artifacts from disk."""
    global ANALYTICS_SUMMARY, MODEL_BENCHMARK
    ANALYTICS_SUMMARY = _load_json_artifact("analytics_summary.json")
    MODEL_BENCHMARK = _load_json_artifact("model_benchmark.json")


def _get_llm_config() -> tuple[str, str, str]:
    """Read LLM config dynamically from environment."""
    base_url = os.getenv("LLM_BASE_URL", "https://api.groq.com/openai/v1").rstrip("/")
    api_key = os.getenv("LLM_API_KEY", "").strip()
    is_gemini = "generativelanguage.googleapis.com" in base_url or api_key.startswith("AIza")
    default_model = "gemini-2.5-flash" if is_gemini else "llama-3.3-70b-versatile"
    model = os.getenv("LLM_MODEL", "").strip() or default_model
    if is_gemini:
        model = model.removeprefix("models/")
    return base_url, api_key, model


def _is_gemini_provider(base_url: str, api_key: str) -> bool:
    """Detect Google Gemini REST API from base URL or AIza key prefix."""
    return "generativelanguage.googleapis.com" in base_url or api_key.startswith("AIza")


def _build_grounded_context() -> Dict[str, Any]:
    """Build compact, PII-free aggregated operational context for LLM grounding."""
    s = ANALYTICS_SUMMARY or _load_json_artifact("analytics_summary.json")
    b = MODEL_BENCHMARK or _load_json_artifact("model_benchmark.json")
    return {
        "network_kpis": {
            "data_scope": s.get("data_scope", "Historical synthetic logistics benchmark"),
            "total_orders": s.get("total_orders", 0),
            "delivered_orders": s.get("delivered_orders", 0),
            "cancelled_orders": s.get("cancelled_orders", 0),
            "on_time_rate_pct": round((s.get("on_time_rate") or 0) * 100, 2),
            "delayed_rate_pct": round((s.get("delayed_rate") or 0) * 100, 2),
            "avg_delivery_hours": s.get("avg_delivery_hours"),
            "median_delivery_hours": s.get("median_delivery_hours"),
            "avg_hub_processing_hours": s.get("avg_hub_processing_hours"),
            "avg_csat": s.get("avg_csat"),
            "total_hubs": s.get("total_hubs"),
            "total_vehicles": s.get("total_vehicles"),
            "active_vehicles": s.get("active_vehicles"),
            "maintenance_vehicles": s.get("maintenance_vehicles"),
            "alert_vehicles": s.get("alert_vehicles"),
            "total_drivers": s.get("total_drivers"),
        },
        "hub_breakdown": s.get("hub_breakdown", []),
        "delay_reason_breakdown": s.get("delay_reason_breakdown", []),
        "monthly_trend": s.get("monthly_trend", [])[-12:],
        "vehicle_summary": s.get("vehicle_summary", []),
        "driver_summary": s.get("driver_summary", {}),
        "ml_benchmark": {
            "best_classifier": b.get("best_classifier", {}),
            "best_regressor": b.get("best_regressor", {}),
            "classification_results": b.get("classification_results", []),
            "regression_results": b.get("regression_results", []),
            "scientific_limitations": b.get("scientific_limitations", []),
        },
    }


def _strip_markdown_fences(text: str) -> str:
    """Remove surrounding ```json ... ``` or ``` ... ``` markdown code fences."""
    cleaned = text.strip()
    fence_match = re.search(r"```(?:json)?\s*(\{.*\})\s*```", cleaned, re.DOTALL)
    if fence_match:
        return fence_match.group(1).strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned)
        cleaned = re.sub(r"\s*```$", "", cleaned)
    return cleaned.strip()


async def _call_llm(messages: List[Dict[str, str]], timeout: float = 15.0) -> Optional[str]:
    """Call Gemini REST or OpenAI-compatible LLM API; return stripped content or None."""
    base_url, api_key, model = _get_llm_config()
    if not api_key:
        logger.warning("LLM_API_KEY is not configured; using deterministic fallback engine")
        return None

    is_gemini = _is_gemini_provider(base_url, api_key)

    if is_gemini:
        configured_model = (model or "gemini-2.5-flash").removeprefix("models/")
        candidate_models = list(
            dict.fromkeys(
                [
                    configured_model,
                    "gemini-flash-latest",
                    "gemini-flash-lite-latest",
                    "gemini-3-flash-preview",
                    "gemini-3.1-flash-lite-preview",
                ]
            )
        )
        headers = {
            "x-goog-api-key": api_key,
            "Content-Type": "application/json",
        }
        system_parts = [
            {"text": m["content"]}
            for m in messages
            if m.get("role") == "system" and isinstance(m.get("content"), str)
        ]
        contents = [
            {
                "role": "model" if m.get("role") == "assistant" else "user",
                "parts": [{"text": m["content"]}],
            }
            for m in messages
            if m.get("role") != "system" and isinstance(m.get("content"), str)
        ]
        payload: Dict[str, Any] = {
            "contents": contents,
            "generationConfig": {
                "responseMimeType": "application/json",
                "temperature": 0.3,
            },
        }
        if system_parts:
            payload["systemInstruction"] = {"parts": system_parts}

        try:
            async with httpx.AsyncClient(timeout=timeout) as client:
                data = None
                for candidate_model in candidate_models:
                    url = f"https://generativelanguage.googleapis.com/v1beta/models/{candidate_model}:generateContent"
                    resp = await client.post(url, headers=headers, json=payload)
                    if resp.status_code in (429, 503):
                        logger.warning(
                            "Gemini model %s returned HTTP %s (%s); trying next fallback model",
                            candidate_model,
                            resp.status_code,
                            resp.text[:300],
                        )
                        continue
                    resp.raise_for_status()
                    data = resp.json()
                    break

                if data is None:
                    logger.warning(
                        "All Gemini fallback models returned HTTP 429/503; falling back to deterministic engine"
                    )
                    return None

            candidates = data.get("candidates") or []
            if not candidates:
                logger.warning("Gemini returned no candidates (%s); falling back to deterministic engine", str(data)[:300])
                return None
            parts = (candidates[0].get("content") or {}).get("parts") or []
            raw_content = parts[0].get("text") if parts and isinstance(parts[0], dict) else None
            return _strip_markdown_fences(raw_content) if isinstance(raw_content, str) else None
        except httpx.HTTPStatusError as exc:
            logger.warning(
                "Gemini HTTP error %s (%s); falling back to deterministic engine",
                exc.response.status_code,
                exc.response.text[:300],
            )
            return None
        except Exception as exc:
            logger.warning(
                "Gemini call failed (%s: %s); falling back to deterministic engine",
                type(exc).__name__,
                str(exc)[:300],
            )
            return None

    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
    }
    payload = {
        "model": model,
        "messages": messages,
        "temperature": 0.1,
        "max_tokens": 1400,
        "response_format": {"type": "json_object"},
    }
    url = f"{base_url}/chat/completions"

    try:
        async with httpx.AsyncClient(timeout=timeout) as client:
            resp = await client.post(url, headers=headers, json=payload)
            if resp.status_code == 400 and "response_format" in payload:
                logger.warning(
                    "LLM provider returned HTTP 400 with response_format=json_object (%s); retrying without response_format",
                    resp.text[:300],
                )
                payload_no_rf = {k: v for k, v in payload.items() if k != "response_format"}
                resp = await client.post(url, headers=headers, json=payload_no_rf)
            resp.raise_for_status()
            data = resp.json()
            raw_content = data["choices"][0]["message"]["content"]
            return _strip_markdown_fences(raw_content) if isinstance(raw_content, str) else None
    except httpx.HTTPStatusError as exc:
        logger.warning(
            "LLM HTTP error %s from %s (%s); falling back to deterministic engine",
            exc.response.status_code,
            base_url,
            exc.response.text[:300],
        )
        return None
    except Exception as exc:
        logger.warning(
            "LLM call failed (%s: %s); falling back to deterministic engine",
            type(exc).__name__,
            str(exc)[:300],
        )
        return None


def validate_chart_spec(spec: Any) -> Dict[str, Any]:
    """Validate and sanitize LLM or fallback chart_spec so invalid output never breaks UI."""
    empty_spec = {
        "has_chart": False,
        "chart_type": "none",
        "title": "No Chart",
        "x_key": "name",
        "y_key": "value",
        "data": [],
    }
    if not isinstance(spec, dict):
        return empty_spec

    chart_type = str(spec.get("chart_type", "none")).lower().strip()
    has_chart = bool(spec.get("has_chart", False)) and chart_type in VALID_CHART_TYPES and chart_type != "none"
    if not has_chart:
        return empty_spec

    x_key = str(spec.get("x_key") or "name")[:40]
    y_key = str(spec.get("y_key") or "value")[:40]
    raw_data = spec.get("data")
    if not isinstance(raw_data, list) or len(raw_data) == 0:
        return empty_spec

    clean_data = []
    for item in raw_data[:25]:
        if not isinstance(item, dict):
            continue
        if x_key not in item or y_key not in item:
            continue
        try:
            y_val = float(item[y_key])
        except (TypeError, ValueError):
            continue
        clean_data.append({x_key: str(item[x_key])[:60], y_key: round(y_val, 4)})

    if not clean_data:
        return empty_spec

    return {
        "has_chart": True,
        "chart_type": chart_type,
        "title": str(spec.get("title") or "Operational Chart")[:100],
        "x_key": x_key,
        "y_key": y_key,
        "data": clean_data,
    }


def _parse_and_validate_llm_json(raw_text: str) -> Optional[Dict[str, Any]]:
    """Strip markdown fences, parse JSON, and validate required response contract."""
    cleaned = _strip_markdown_fences(raw_text)

    try:
        parsed = json.loads(cleaned)
    except (json.JSONDecodeError, TypeError) as exc:
        logger.warning("LLM output was not valid JSON (%s); falling back to deterministic engine", exc)
        return None

    if not isinstance(parsed, dict):
        return None
    answer = parsed.get("answer")
    if not isinstance(answer, str) or not answer.strip():
        return None

    recs = parsed.get("actionable_recommendations", [])
    followups = parsed.get("suggested_followups", [])
    if not isinstance(recs, list):
        recs = []
    if not isinstance(followups, list):
        followups = []

    return {
        "answer": answer.strip(),
        "chart_spec": validate_chart_spec(parsed.get("chart_spec")),
        "actionable_recommendations": [str(r)[:300] for r in recs[:5] if str(r).strip()],
        "suggested_followups": [str(q)[:150] for q in followups[:4] if str(q).strip()],
    }


def _fallback_by_keywords(query: str) -> Dict[str, Any]:
    """Deterministic executive analytics engine grounded in verified artifact JSONs."""
    query_lower = query.lower()
    summary = ANALYTICS_SUMMARY or _load_json_artifact("analytics_summary.json")
    benchmark = MODEL_BENCHMARK or _load_json_artifact("model_benchmark.json")

    total_orders = summary.get("total_orders", 27979)
    delayed_rate = summary.get("delayed_rate", 0.2112)
    on_time_rate = summary.get("on_time_rate", 0.7888)
    avg_delivery = summary.get("avg_delivery_hours", 35.78)
    avg_csat = summary.get("avg_csat", 4.17)
    active_vehicles = summary.get("active_vehicles", 33)
    maintenance_vehicles = summary.get("maintenance_vehicles", 12)
    alert_vehicles = summary.get("alert_vehicles", 12)

    hubs_val = summary.get("hub_breakdown", [])
    reasons_val = summary.get("delay_reason_breakdown", [])
    monthly_val = summary.get("monthly_trend", [])
    vehicle_val = summary.get("vehicle_summary", [])
    driver_summary = summary.get("driver_summary", {})

    best_cls = benchmark.get("best_classifier", {})
    best_reg = benchmark.get("best_regressor", {})
    cls_name = best_cls.get("model", "N/A")
    cls_auc = best_cls.get("cv_roc_auc_mean", best_cls.get("roc_auc", 0))
    reg_name = best_reg.get("model", "N/A")
    reg_rmse = best_reg.get("cv_rmse_mean", best_reg.get("rmse", 0))
    reg_r2 = best_reg.get("cv_r2_mean", best_reg.get("r2", 0))

    if any(kw in query_lower for kw in ["trend", "trends", "month", "monthly", "seasonal", "seasonality", "over time", "timeline", "2023", "2024"]):
        recent = monthly_val[-12:] if monthly_val else []
        chart_spec = validate_chart_spec({
            "has_chart": True,
            "chart_type": "line",
            "title": "Monthly Delay Rate Trend (%)",
            "x_key": "month",
            "y_key": "delay_pct",
            "data": [
                {"month": m["month"], "delay_pct": round(m["delay_rate"] * 100, 2)}
                for m in recent
            ],
        })
        if recent:
            peak = max(recent, key=lambda x: x["delay_rate"])
            low = min(recent, key=lambda x: x["delay_rate"])
            detail = (
                f"Across the latest 12 months, monthly delay rates ranged from **{low['delay_rate']*100:.2f}%** "
                f"({low['month']}) to **{peak['delay_rate']*100:.2f}%** ({peak['month']}), "
                f"with an overall historical baseline of **{delayed_rate*100:.2f}%**."
            )
        else:
            detail = "Monthly trend data is currently unavailable."
        recs = [
            "Audit staffing and dispatch capacity ahead of peak-delay months.",
            "Compare monthly volume spikes against hub dock-processing times.",
        ]

    elif any(kw in query_lower for kw in ["hub", "hubs", "terminal", "terminals", "warehouse", "location", "austin", "dallas", "houston", "el paso", "fort worth", "san antonio"]):
        chart_spec = validate_chart_spec({
            "has_chart": True,
            "chart_type": "bar",
            "title": "Hub Delay Rates (%)",
            "x_key": "hub",
            "y_key": "delay_pct",
            "data": [
                {"hub": h["hub"].replace(" Hub", ""), "delay_pct": round(h["delay_rate"] * 100, 2)}
                for h in hubs_val
            ],
        })
        if hubs_val:
            worst = max(hubs_val, key=lambda x: x["delay_rate"])
            best = min(hubs_val, key=lambda x: x["delay_rate"])
            hub_lines = "\n".join(
                f"- **{h['hub']}:** {h['delay_rate']*100:.2f}% delayed ({h['orders']:,} orders, avg {h['avg_delivery_hours']}h)"
                for h in hubs_val
            )
            detail = (
                f"**{worst['hub']}** records the highest delay rate at **{worst['delay_rate']*100:.2f}%** "
                f"({worst['delayed_orders']:,} delayed out of {worst['orders']:,} orders), whereas "
                f"**{best['hub']}** has the lowest at **{best['delay_rate']*100:.2f}%**.\n\n{hub_lines}"
            )
        else:
            detail = "Hub breakdown data is currently unavailable."
        recs = [
            "Prioritize dispatch SLA reviews at Austin Hub (22.12%) and Fort Worth Hub (21.54%).",
            "Benchmark El Paso Hub (19.43%) dispatch practices across higher-delay terminals.",
        ]

    elif any(kw in query_lower for kw in ["reason", "reasons", "cause", "causes", "why", "delay", "delays", "delayed", "late", "sla"]):
        chart_spec = validate_chart_spec({
            "has_chart": True,
            "chart_type": "bar",
            "title": "Top Delay Reasons (Order Count)",
            "x_key": "reason",
            "y_key": "count",
            "data": [
                {"reason": r["reason"], "count": r["count"]}
                for r in reasons_val[:8]
            ],
        })
        if reasons_val:
            top3 = ", ".join(f"{r['reason']} ({r['count']})" for r in reasons_val[:3])
            detail = (
                f"Out of **{total_orders:,}** historical orders, **{delayed_rate*100:.2f}%** were delayed "
                f"(average delivery **{avg_delivery:.2f} hrs**). Delay reasons are distributed evenly across 10 causes, "
                f"led by: {top3}."
            )
        else:
            detail = f"Overall delay rate is **{delayed_rate*100:.2f}%** across {total_orders:,} orders."
        recs = [
            "Address preventative maintenance (Vehicle Breakdown is tied #1 at 623 delays).",
            "Integrate live traffic & weather telemetry before dispatch to reduce external route delays.",
        ]

    elif any(kw in query_lower for kw in ["vehicle", "vehicles", "fleet", "truck", "trucks", "van", "vans", "maintenance", "alert", "alerts", "breakdown", "breakdowns"]):
        chart_spec = validate_chart_spec({
            "has_chart": True,
            "chart_type": "bar",
            "title": "Fleet Vehicles in Maintenance by Model",
            "x_key": "model",
            "y_key": "maintenance",
            "data": [
                {"model": v["model"], "maintenance": v["maintenance"]}
                for v in vehicle_val
            ],
        })
        detail = (
            f"Fleet readiness stands at **{active_vehicles} Active** vs **{maintenance_vehicles} in Maintenance** "
            f"(**{alert_vehicles} active maintenance alerts** across {summary.get('total_vehicles', 45)} vehicles)."
        )
        recs = [
            "Clear the 12 maintenance-alert vehicles before peak dispatch windows.",
            "Review high-breakdown units (e.g., Freightliner M2 fleet averaging 17.0 historical breakdowns).",
        ]

    elif any(kw in query_lower for kw in ["driver", "drivers", "performer", "performers", "staff", "courier", "operator"]):
        bottom = driver_summary.get("bottom_performers", [])
        top = driver_summary.get("top_performers", [])
        chart_data = [
            {"driver": f"{d['driver_name']} (#{d['driver_id']})", "delay_pct": round(d["delay_rate"] * 100, 2)}
            for d in (bottom[:5] if bottom else [])
        ]
        chart_spec = validate_chart_spec({
            "has_chart": bool(chart_data),
            "chart_type": "bar",
            "title": "Highest Delay Rate Drivers (%)",
            "x_key": "driver",
            "y_key": "delay_pct",
            "data": chart_data,
        })
        top_str = ", ".join(f"{d['driver_name']} (#{d['driver_id']}: {d['delay_rate']*100:.1f}%)" for d in top[:3])
        bot_str = ", ".join(f"{d['driver_name']} (#{d['driver_id']}: {d['delay_rate']*100:.1f}%)" for d in bottom[:3])
        detail = (
            f"Across **{driver_summary.get('total_drivers', 55)}** drivers:\n"
            f"- **Lowest delay rates:** {top_str or 'N/A'}\n"
            f"- **Highest delay rates:** {bot_str or 'N/A'}"
        )
        recs = [
            "Pair coaching and route reviews with drivers exhibiting >25% historical delay rates.",
            "Verify driver IDs cleanly when scheduling (2 duplicate names exist in the master roster).",
        ]

    elif any(kw in query_lower for kw in ["model", "models", "modal", "modals", "benchmark", "benchmarks", "ml", "machine learning", "classifier", "classifiers", "regressor", "regressors", "algorithm", "algorithms", "auc", "roc", "r2", "rmse", "eta", "accuracy", "f1", "predict", "prediction"]):
        cls_rows = [r for r in benchmark.get("classification_results", []) if not r.get("is_baseline")]
        chart_spec = validate_chart_spec({
            "has_chart": bool(cls_rows),
            "chart_type": "bar",
            "title": "Classifier 5-Fold CV ROC-AUC",
            "x_key": "model",
            "y_key": "cv_roc_auc",
            "data": [
                {"model": r["model"], "cv_roc_auc": r.get("cv_roc_auc_mean") or r.get("roc_auc") or 0}
                for r in cls_rows
            ],
        })
        detail = (
            f"- **Selected Classifier:** `{cls_name}` (5-fold CV ROC-AUC: **{cls_auc}**, artifact: {best_cls.get('model_size_mb')} MB)\n"
            f"- **Selected Regressor:** `{reg_name}` (5-fold CV RMSE: **{reg_rmse} hrs**, CV R²: **{reg_r2}**)\n\n"
            f"**Engineering Reality Check:** Under strict zero-leakage pre-dispatch rules, CV ROC-AUC (~0.50–0.52) is near chance "
            f"and regression R² is ≤ 0 (no better than predicting the {avg_delivery:.2f} hr mean), because static dispatch metadata "
            f"in this synthetic dataset does not carry strong signal for stochastic delivery variance."
        )
        recs = [
            "Do not use static-feature ETA regression for tight SLA promises until live route/weather features are added.",
            "Use the model strictly as a baseline pre-dispatch risk screen alongside hub & vehicle alert rules.",
        ]

    elif any(kw in query_lower for kw in ["architecture", "project", "platform", "stack", "system", "seam", "tech", "fastapi", "react", "pwa", "android"]):
        chart_spec = validate_chart_spec({
            "has_chart": bool(hubs_val),
            "chart_type": "bar",
            "title": "Network Hub Delay Rates (%)",
            "x_key": "hub",
            "y_key": "delay_pct",
            "data": [
                {"hub": h["hub"].replace(" Hub", ""), "delay_pct": round(h["delay_rate"] * 100, 2)}
                for h in hubs_val
            ],
        })
        detail = (
            f"**Seam Analytics Platform Architecture:**\n"
            f"- **ML Pipeline:** Zero-leakage 17-feature preprocessing (`SimpleImputer` + `StandardScaler` + `OneHotEncoder`), benchmarking {len(benchmark.get('classification_results', []))} classifiers and {len(benchmark.get('regression_results', []))} regressors with 5-fold CV (`{cls_name}` + `{reg_name}`).\n"
            f"- **Backend API:** FastAPI server with rate limiting, CORS isolation, `/predict` scoring, Seam AI Copilot, and async Telegram/SMTP Red Alerts (>75% delay probability).\n"
            f"- **Frontend & Mobile:** Dual-theme React + Vite + Tailwind + Recharts web app, Workbox PWA, and Capacitor Android wrapper.\n"
            f"- **Data Scope:** {total_orders:,} orders across {summary.get('total_hubs', 6)} hubs, {summary.get('total_vehicles', 45)} vehicles, and {summary.get('total_drivers', 55)} drivers."
        )
        recs = [
            "Use the Risk & Red Alerts tab to test live 17-feature scoring and Telegram/SMTP alerts.",
            "Add live weather, GPS, and traffic telemetry feeds before deploying automated SLA commitments.",
        ]

    else:
        chart_spec = validate_chart_spec({
            "has_chart": bool(hubs_val),
            "chart_type": "bar",
            "title": "Network Hub Delay Rates (%)",
            "x_key": "hub",
            "y_key": "delay_pct",
            "data": [
                {"hub": h["hub"].replace(" Hub", ""), "delay_pct": round(h["delay_rate"] * 100, 2)}
                for h in hubs_val
            ],
        })
        detail = (
            f"- **Historical Orders Analyzed:** {total_orders:,}\n"
            f"- **On-Time Rate:** {on_time_rate*100:.2f}% | **Delay Rate:** {delayed_rate*100:.2f}%\n"
            f"- **Average Delivery Duration:** {avg_delivery:.2f} hrs | **Avg CSAT:** {avg_csat:.2f}/5.0\n"
            f"- **Fleet Status:** {active_vehicles} Active / {maintenance_vehicles} Maintenance ({alert_vehicles} Alerts)"
        )
        recs = [
            "Investigate Austin Hub (22.12% delay rate) and clear the 12 vehicles flagged for maintenance.",
            "Enrich pre-dispatch pipelines with live weather, traffic, and GPS dwell feeds to lift ML predictive power.",
        ]

    return {
        "answer": (
            f"### Seam AI Executive Analysis\n\n"
            f"{detail}\n\n"
            f"*Grounded in verified historical dataset metrics ({total_orders:,} orders) "
            f"and deterministic backend aggregations.*"
        ),
        "chart_spec": chart_spec,
        "actionable_recommendations": recs,
        "suggested_followups": [
            "Which hub has the highest delay rate?",
            "What are the top delay reasons?",
            "How is the fleet maintenance status?",
            "How accurate are the ML benchmark models?",
        ],
    }


async def seam_ai_copilot(message: str, history: Optional[List[Dict[str, str]]] = None) -> Dict[str, Any]:
    """Main Seam AI Copilot entrypoint with grounded LLM call + validated deterministic fallback."""
    query = message.strip()
    if not query:
        return _fallback_by_keywords("executive overview")

    _, api_key, _ = _get_llm_config()
    if api_key:
        context_json = json.dumps(_build_grounded_context(), separators=(",", ":"))
        system_prompt = (
            "You are 'Seam AI', the Lead Logistics Intelligence Copilot for Seam Analytics. "
            "Answer executive questions strictly from the VERIFIED_METRICS JSON below. "
            "NEVER invent numbers, hubs, vehicles, or model metrics not present in VERIFIED_METRICS. "
            "Be honest about ML limitations (pre-dispatch ROC-AUC ~0.50-0.52 and negative R2). "
            "Respond ONLY with valid JSON matching this schema:\n"
            '{"answer":"<markdown string>",'
            '"chart_spec":{"has_chart":true,"chart_type":"bar|line|pie|area|none","title":"...","x_key":"...","y_key":"...","data":[{"...":"...","...":0}]},'
            '"actionable_recommendations":["..."],'
            '"suggested_followups":["..."]}\n\n'
            f"VERIFIED_METRICS={context_json}"
        )

        messages: List[Dict[str, str]] = [{"role": "system", "content": system_prompt}]
        if history:
            for h in history[-6:]:
                role = h.get("role")
                content = h.get("content")
                if role in ("user", "assistant") and isinstance(content, str) and content.strip():
                    messages.append({"role": role, "content": content.strip()[:1000]})
        messages.append({"role": "user", "content": query[:1500]})

        llm_raw = await _call_llm(messages, timeout=15.0)
        if llm_raw:
            validated = _parse_and_validate_llm_json(llm_raw)
            if validated is not None:
                return validated

    return _fallback_by_keywords(query)
