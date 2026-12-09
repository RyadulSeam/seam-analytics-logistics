"""Standalone test script for Seam Analytics Production Backend.

Uses fastapi.testclient.TestClient so it runs in a single command without
needing a separate server process. Tests all critical endpoints and prints
the exact JSON responses.
"""

import json
import sys
from pathlib import Path

from fastapi.testclient import TestClient

# Import the app — this will trigger lifespan and load artifacts
try:
    from main import app
except ImportError:
    from backend.main import app


def test_health(client):
    """Test GET /health."""
    print("\n=== Testing GET /health ===")
    resp = client.get("/health")
    print(f"Status: {resp.status_code}")
    data = resp.json()
    print(f"Response: {json.dumps(data, indent=2)}")
    assert resp.status_code == 200
    assert data["status"] == "healthy"
    assert data["service"] == "Seam Analytics Engine"
    assert data["version"] == "1.0.0"
    print("[OK] Health check passed")
    return data


def test_metadata(client):
    """Test GET /api/v1/metadata."""
    print("\n=== Testing GET /api/v1/metadata ===")
    resp = client.get("/api/v1/metadata")
    print(f"Status: {resp.status_code}")
    data = resp.json()
    print(f"Response: {json.dumps(data, indent=2)}")
    assert resp.status_code == 200
    assert isinstance(data, dict)
    # Check if loaded from file
    assert len(data.get("hubs", [])) > 0
    print("[OK] Metadata check passed")


def test_analytics_summary(client):
    """Test GET /api/v1/analytics/summary."""
    print("\n=== Testing GET /api/v1/analytics/summary ===")
    resp = client.get("/api/v1/analytics/summary")
    print(f"Status: {resp.status_code}")
    data = resp.json()
    print(f"Response: {json.dumps(data, indent=2)}")
    assert resp.status_code == 200
    assert "total_orders" in data
    assert data["total_orders"] > 20000  # Verify it's real data
    print("[OK] Analytics summary check passed")


def test_model_benchmark(client):
    """Test GET /api/v1/models/benchmark."""
    print("\n=== Testing GET /api/v1/models/benchmark ===")
    resp = client.get("/api/v1/models/benchmark")
    print(f"Status: {resp.status_code}")
    data = resp.json()
    print(f"Response: {json.dumps(data, indent=2)}")
    assert resp.status_code == 200
    assert "best_classifier" in data
    assert data["best_classifier"]["model"] != "Unknown"
    print("[OK] Model benchmark check passed")


def test_predict(client):
    """Test POST /api/v1/predict."""
    print("\n=== Testing POST /api/v1/predict ===")
    # Test with data that would likely result in HIGH risk
    predict_data = {
        "hub_name": "Hub-1",  # Match training data hubs if possible
        "vehicle_type": "Van",
        "vehicle_model": "2022 Model",
        "vehicle_status": "Active",
        "breakdown_maintenance_count": 0,
        "alert": 0,
        "driver_id": "DRV-001",
        "employment_type": "Full-time",
        "experience_years": 5.0,
        "performance_rating": 4.5,
        "hub_processing_time_hours": 2.0,
        "order_month": 10,
        "order_dayofweek": 1,  # Tuesday
        "is_weekend": 0,
        "vehicle_age_days": 180.0,
        "driver_tenure_days": 365.0,
    }
    resp = client.post("/api/v1/predict", json=predict_data)
    print(f"Status: {resp.status_code}")
    data = resp.json()
    print(f"Response: {json.dumps(data, indent=2)}")
    assert resp.status_code == 200
    # Validate output schema
    assert "delay_probability" in data
    assert "is_delay" in data
    assert "predicted_delivery_hours" in data
    assert "risk_level" in data
    assert 0 <= data["delay_probability"] <= 100
    assert data["risk_level"] in ["LOW", "MEDIUM", "HIGH"]
    print("[OK] Predict endpoint check passed")
    return data


def test_alerts_test(client):
    """Test POST /api/v1/alerts/test."""
    print("\n=== Testing POST /api/v1/alerts/test ===")
    test_data = {
        "title": "System Test Alert",
        "payload_dict": {
            "test": True,
            "order_info": {
                "hub": "Test Hub",
                "vehicle": "Van",
                "driver": "DRV-TEST",
            }
        }
    }
    resp = client.post("/api/v1/alerts/test", json=test_data)
    print(f"Status: {resp.status_code}")
    data = resp.json()
    print(f"Response: {json.dumps(data, indent=2)}")
    assert resp.status_code == 200
    assert data["status"] == "test_alerts_sent"
    print("[OK] Test alerts check passed")


def test_ai_chat(client):
    """Test POST /api/v1/ai/chat.

    Sends: {"message": "Which hub has the highest delay rate? Show a chart.",
    "history": []}
    and prints the full JSON response including chart_spec.
    """
    print("\n=== Testing POST /api/v1/ai/chat ===")
    chat_data = {
        "message": "Which hub has the highest delay rate? Show a chart.",
        "history": [],
    }
    resp = client.post("/api/v1/ai/chat", json=chat_data)
    print(f"Status: {resp.status_code}")
    data = resp.json()
    print(f"Full JSON response:")
    print(json.dumps(data, indent=2))
    assert resp.status_code == 200
    # Validate output schema
    assert "answer" in data
    assert "chart_spec" in data
    assert "actionable_recommendations" in data
    assert "suggested_followups" in data
    print("[OK] AI chat check passed")
    return data


def main():
    """Run all endpoint tests and print exact output."""
    print("=" * 60)
    print("Seam Analytics Backend Endpoint Tests (TestClient)")
    print("=" * 60)

    try:
        with TestClient(app) as client:
            test_health(client)
            test_metadata(client)
            test_analytics_summary(client)
            test_model_benchmark(client)
            test_predict(client)
            test_alerts_test(client)
            test_ai_chat(client)

        print("\n" + "=" * 60)
        print("[OK] ALL TESTS PASSED")
        print("=" * 60)
    except AssertionError as e:
        print(f"\n[FAIL] TEST FAILED: {e}")
        sys.exit(1)
    except Exception as e:
        print(f"\n[FAIL] TEST ERROR: {e}")
        import traceback
        traceback.print_exc()
        sys.exit(1)


if __name__ == "__main__":
    main()