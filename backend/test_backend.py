"""Standalone smoke-test script for Seam Analytics Production Backend."""

import json
import sys
from fastapi.testclient import TestClient

try:
    from main import app
except ImportError:
    from backend.main import app


def test_health(client):
    print("\n=== Testing GET /health ===")
    resp = client.get("/health")
    data = resp.json()
    print(f"Status: {resp.status_code}\n{json.dumps(data, indent=2)}")
    assert resp.status_code == 200
    assert data["status"] == "healthy"
    assert data["models_loaded"] is True


def test_metadata(client):
    print("\n=== Testing GET /api/v1/metadata ===")
    resp = client.get("/api/v1/metadata")
    data = resp.json()
    assert resp.status_code == 200
    assert len(data.get("hubs", [])) == 6
    assert len(data.get("hub_details", [])) == 6
    assert len(data.get("vehicle_details", [])) == 45
    assert len(data.get("driver_details", [])) == 55
    print(f"[OK] Metadata loaded ({len(data['hubs'])} hubs, {len(data['vehicle_details'])} vehicles, {len(data['driver_details'])} drivers)")


def test_analytics_summary(client):
    print("\n=== Testing GET /api/v1/analytics/summary ===")
    resp = client.get("/api/v1/analytics/summary")
    data = resp.json()
    assert resp.status_code == 200
    assert data["total_orders"] == 27979
    assert len(data.get("hub_breakdown", [])) == 6
    assert len(data.get("delay_reason_breakdown", [])) == 10
    assert len(data.get("monthly_trend", [])) == 24
    assert len(data.get("vehicle_summary", [])) == 9
    print("[OK] Analytics summary verified")


def test_model_benchmark(client):
    print("\n=== Testing GET /api/v1/models/benchmark ===")
    resp = client.get("/api/v1/models/benchmark")
    data = resp.json()
    assert resp.status_code == 200
    assert data["best_classifier"]["model"] != "Unknown"
    assert len(data["classification_results"]) >= 7
    assert len(data["regression_results"]) >= 4
    print(f"[OK] Benchmark verified (Best classifier: {data['best_classifier']['model']})")


def test_predict(client):
    print("\n=== Testing POST /api/v1/predict ===")
    predict_data = {
        "hub_name": "Austin Hub",
        "vehicle_type": "Truck",
        "vehicle_model": "Freightliner M2",
        "vehicle_status": "Maintenance",
        "breakdown_maintenance_count": 25,
        "alert": 1,
        "driver_id": "14",
        "employment_type": "Full-time",
        "experience_years": 4.0,
        "performance_rating": 3.0,
        "hub_processing_time_hours": 2.5,
        "order_month": 11,
        "order_dayofweek": 4,
        "is_weekend": 0,
        "vehicle_age_days": 900.0,
        "driver_tenure_days": 500.0,
    }
    resp = client.post("/api/v1/predict", json=predict_data)
    data = resp.json()
    print(f"Status: {resp.status_code}\n{json.dumps(data, indent=2)}")
    assert resp.status_code == 200
    assert 0 <= data["delay_probability"] <= 100
    assert data["risk_level"] in ["LOW", "MEDIUM", "HIGH"]
    assert data["predicted_delivery_hours"] > 0


def test_alerts_test(client):
    print("\n=== Testing POST /api/v1/alerts/test ===")
    resp = client.post(
        "/api/v1/alerts/test",
        json={"title": "System Test Alert", "payload_dict": {"hub": "Austin Hub", "vehicle": "FT-002", "driver": "14"}},
    )
    data = resp.json()
    assert resp.status_code == 200
    assert data["status"] == "test_alerts_sent"
    print(f"[OK] Alerts test passed: {data}")


def test_ai_chat(client):
    print("\n=== Testing POST /api/v1/ai/chat ===")
    resp = client.post(
        "/api/v1/ai/chat",
        json={"message": "Which hub has the highest delay rate? Show a chart.", "history": []},
    )
    data = resp.json()
    print(f"Chart title: {data['chart_spec'].get('title')}, points: {len(data['chart_spec'].get('data', []))}")
    assert resp.status_code == 200
    assert "Austin Hub" in data["answer"]
    assert data["chart_spec"]["has_chart"] is True
    assert len(data["chart_spec"]["data"]) == 6
    print("[OK] AI chat check passed")


def main():
    try:
        with TestClient(app) as client:
            test_health(client)
            test_metadata(client)
            test_analytics_summary(client)
            test_model_benchmark(client)
            test_predict(client)
            test_alerts_test(client)
            test_ai_chat(client)
        print("\n[OK] ALL SMOKE TESTS PASSED")
    except Exception as exc:
        print(f"\n[FAIL] {exc}")
        sys.exit(1)


if __name__ == "__main__":
    main()
