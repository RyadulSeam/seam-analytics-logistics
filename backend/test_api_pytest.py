"""Comprehensive pytest suite for Seam Analytics data, ML artifacts, API, AI Copilot, and alerts."""

import asyncio
import json
from pathlib import Path
import sys
import pytest
from fastapi.testclient import TestClient

BASE = Path(__file__).resolve().parent.parent
if str(BASE) not in sys.path:
    sys.path.insert(0, str(BASE))

from backend.main import app, _RATE_BUCKETS
from backend.ai_copilot import (
    validate_chart_spec,
    _parse_and_validate_llm_json,
    _fallback_by_keywords,
    _strip_markdown_fences,
    _call_llm,
)
from backend.alerts import send_telegram_alert, send_email_alert, _ALERT_DEDUP_CACHE


@pytest.fixture(autouse=True)
def clear_caches():
    _RATE_BUCKETS.clear()
    _ALERT_DEDUP_CACHE.clear()


def test_data_artifacts_exist_and_consistent():
    summary = json.loads((BASE / "backend" / "artifacts" / "analytics_summary.json").read_text(encoding="utf-8"))
    benchmark = json.loads((BASE / "backend" / "artifacts" / "model_benchmark.json").read_text(encoding="utf-8"))
    metadata = json.loads((BASE / "backend" / "artifacts" / "metadata.json").read_text(encoding="utf-8"))

    assert summary["total_orders"] == 27979
    assert summary["delivered_orders"] + summary["cancelled_orders"] == 27979
    assert len(summary["hub_breakdown"]) == 6
    assert len(summary["delay_reason_breakdown"]) == 10
    assert len(summary["monthly_trend"]) == 24
    assert len(summary["fleet_vehicles"]) == 45
    assert summary["active_vehicles"] + summary["maintenance_vehicles"] == 45

    # Ensure zero leakage columns in allowed features
    forbidden = set(benchmark["forbidden_classification_features"])
    allowed = set(benchmark["allowed_classification_features"])
    assert len(allowed) == 17
    assert allowed.isdisjoint(forbidden)

    assert len(metadata["hub_details"]) == 6
    assert len(metadata["vehicle_details"]) == 45
    assert len(metadata["driver_details"]) == 55


def test_api_endpoints_and_validation():
    with TestClient(app) as client:
        r = client.get("/health")
        assert r.status_code == 200
        assert r.json()["models_loaded"] is True

        # Valid prediction
        valid_payload = {
            "hub_name": "Dallas Main Hub",
            "vehicle_type": "Van",
            "vehicle_model": "Mercedes Sprinter",
            "vehicle_status": "Active",
            "breakdown_maintenance_count": 5,
            "alert": 0,
            "driver_id": "1",
            "employment_type": "Full-time",
            "experience_years": 6.0,
            "performance_rating": 4.0,
            "hub_processing_time_hours": 1.8,
            "order_month": 6,
            "order_dayofweek": 2,
            "is_weekend": 0,
            "vehicle_age_days": 365.0,
            "driver_tenure_days": 730.0,
        }
        p = client.post("/api/v1/predict", json=valid_payload)
        assert p.status_code == 200
        body = p.json()
        assert 0.0 <= body["delay_probability"] <= 100.0
        assert body["risk_level"] in {"LOW", "MEDIUM", "HIGH"}

        # Invalid month / rating must return 422
        bad = dict(valid_payload, order_month=13, performance_rating=9.0)
        assert client.post("/api/v1/predict", json=bad).status_code == 422

        # Forbidden post-delivery fields are ignored or rejected cleanly without error leak
        r_chat = client.post("/api/v1/ai/chat", json={"message": "What are the top delay reasons?", "history": []})
        assert r_chat.status_code == 200
        c = r_chat.json()
        assert c["chart_spec"]["has_chart"] is True
        assert "Road Construction" in c["answer"]


def test_chart_spec_validation_defends_against_bad_llm_output():
    bad_spec = {"has_chart": True, "chart_type": "invalid_type", "x_key": "x", "y_key": "y", "data": [{"x": "A", "y": "not_num"}]}
    cleaned = validate_chart_spec(bad_spec)
    assert cleaned["has_chart"] is False
    assert cleaned["chart_type"] == "none"

    parsed = _parse_and_validate_llm_json("not valid json at all")
    assert parsed is None

    fb = _fallback_by_keywords("Compare ML benchmark models")
    assert fb["chart_spec"]["has_chart"] is True
    assert "ROC-AUC" in fb["answer"]


def test_alert_deduplication_and_mock_fallback(monkeypatch):
    monkeypatch.delenv("TELEGRAM_BOT_TOKEN", raising=False)
    monkeypatch.delenv("TELEGRAM_CHAT_ID", raising=False)
    monkeypatch.delenv("ALERT_EMAIL_SENDER", raising=False)

    async def run_checks():
        p = {"hub": "Austin Hub", "vehicle": "FT-002", "driver": "14", "risk_level": "HIGH", "delay_prob": "80.0"}
        res1 = await send_telegram_alert("HIGH-RISK", p)
        assert res1["reason"] == "mock_not_configured"
        res2 = await send_telegram_alert("HIGH-RISK", p)
        assert res2["reason"] == "deduplicated"

        eres = await send_email_alert("Test", "<p>Body</p>", dedup_context="ctx1")
        assert eres["reason"] == "mock_not_configured"

    asyncio.run(run_checks())


def test_copilot_fallbacks_fence_stripping_and_llm_logging(monkeypatch, caplog):
    # Typo & project architecture queries hit intended fallback branches
    fb_typo = _fallback_by_keywords("Which ML modals performed best?")
    assert "ROC-AUC" in fb_typo["answer"]
    assert fb_typo["chart_spec"]["title"] == "Classifier 5-Fold CV ROC-AUC"

    fb_arch = _fallback_by_keywords("Explain the Seam Analytics architecture")
    assert "Platform Architecture" in fb_arch["answer"]

    # Markdown fence stripping
    fenced = '```json\n{"answer": "ok", "chart_spec": {"has_chart": false}, "actionable_recommendations": [], "suggested_followups": []}\n```'
    assert _strip_markdown_fences(fenced).startswith("{")
    parsed = _parse_and_validate_llm_json(fenced)
    assert parsed is not None and parsed["answer"] == "ok"

    # Simulated HTTP 400 on response_format then 200 retry + fenced output
    import httpx

    calls = []

    class FakeAsyncClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def post(self, url, headers=None, json=None):
            calls.append(json)
            req = httpx.Request("POST", url)
            if len(calls) == 1 and "response_format" in json:
                return httpx.Response(400, text="response_format unsupported", request=req)
            return httpx.Response(
                200,
                json={"choices": [{"message": {"content": fenced}}]},
                request=req,
            )

    monkeypatch.setenv("LLM_API_KEY", "test-key-not-real")
    monkeypatch.setattr(httpx, "AsyncClient", FakeAsyncClient)
    with caplog.at_level("WARNING"):
        out = asyncio.run(_call_llm([{"role": "user", "content": "hi"}]))
    assert out is not None and out.startswith("{")
    assert len(calls) == 2
    assert "response_format" not in calls[1]
    assert "HTTP 400" in caplog.text


def test_gemini_rest_routing_headers_and_payload(monkeypatch):
    import httpx

    captured = {}
    fenced_gemini = '```json\n{"answer": "### Gemini Summary\\n- **Orders:** 27,979", "chart_spec": {"has_chart": false}, "actionable_recommendations": [], "suggested_followups": []}\n```'

    class FakeGeminiClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def post(self, url, headers=None, json=None):
            captured["url"] = url
            captured["headers"] = headers
            captured["json"] = json
            req = httpx.Request("POST", url)
            return httpx.Response(
                200,
                json={"candidates": [{"content": {"parts": [{"text": fenced_gemini}]}}]},
                request=req,
            )

    monkeypatch.setenv("LLM_API_KEY", "AIzaFakeTestKeyNotReal1234567890")
    monkeypatch.setenv("LLM_BASE_URL", "https://generativelanguage.googleapis.com/v1beta")
    monkeypatch.setenv("LLM_MODEL", "models/gemini-2.5-flash")
    monkeypatch.setattr(httpx, "AsyncClient", FakeGeminiClient)

    out = asyncio.run(
        _call_llm([
            {"role": "system", "content": "Respond in JSON."},
            {"role": "user", "content": "Previous question"},
            {"role": "assistant", "content": "Previous reply"},
            {"role": "user", "content": "Current question"},
        ])
    )
    assert out is not None and out.startswith("{")
    assert captured["url"] == "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent"
    assert "AIza" not in captured["url"]
    assert captured["headers"]["x-goog-api-key"] == "AIzaFakeTestKeyNotReal1234567890"
    assert captured["json"]["systemInstruction"] == {"parts": [{"text": "Respond in JSON."}]}
    assert [c["role"] for c in captured["json"]["contents"]] == ["user", "model", "user"]
    assert captured["json"]["generationConfig"] == {"responseMimeType": "application/json", "temperature": 0.3}


def test_gemini_retry_across_fallback_models_on_503_429(monkeypatch):
    import httpx

    attempted_urls = []
    ok_payload = '{"answer": "ok", "chart_spec": {"has_chart": false}, "actionable_recommendations": [], "suggested_followups": []}'

    class FakeFallbackGeminiClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def post(self, url, headers=None, json=None):
            attempted_urls.append(url)
            req = httpx.Request("POST", url)
            if len(attempted_urls) == 1:
                return httpx.Response(503, text="model overloaded", request=req)
            if len(attempted_urls) == 2:
                return httpx.Response(429, text="rate limited", request=req)
            return httpx.Response(
                200,
                json={"candidates": [{"content": {"parts": [{"text": ok_payload}]}}]},
                request=req,
            )

    monkeypatch.setenv("LLM_API_KEY", "AIzaFakeTestKeyNotReal1234567890")
    monkeypatch.setenv("LLM_BASE_URL", "https://generativelanguage.googleapis.com/v1beta")
    # Configured model is already in fallback list -> must be deduplicated
    monkeypatch.setenv("LLM_MODEL", "models/gemini-flash-latest")
    monkeypatch.setattr(httpx, "AsyncClient", FakeFallbackGeminiClient)

    out = asyncio.run(_call_llm([{"role": "user", "content": "test"}]))
    assert out == ok_payload
    assert attempted_urls == [
        "https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent",
        "https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-lite-latest:generateContent",
        "https://generativelanguage.googleapis.com/v1beta/models/gemini-3-flash-preview:generateContent",
    ]
