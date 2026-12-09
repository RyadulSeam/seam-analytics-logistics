"""Phase 2: Multi-Model Training, Benchmarking & Artifact Export.

Trains classification (is_delayed) and regression (delivery_time_hours) models
on the Seam Analytics logistics data, with strict anti-leakage feature selection,
ColumnTransformer preprocessing, and full artifact export for Docker deployment.
"""

import json
import os
import time
import warnings
from pathlib import Path

import pandas as pd
import numpy as np
import joblib
from sklearn.compose import ColumnTransformer
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression, Ridge
from sklearn.metrics import (
    accuracy_score,
    precision_recall_fscore_support,
    roc_auc_score,
    confusion_matrix,
    mean_absolute_error,
    mean_squared_error,
    r2_score,
)
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler
from sklearn.ensemble import RandomForestClassifier, ExtraTreesClassifier, RandomForestRegressor, HistGradientBoostingClassifier, HistGradientBoostingRegressor
from sklearn.tree import DecisionTreeClassifier
from sklearn.neural_network import MLPClassifier

warnings.filterwarnings("ignore")

BASE = Path(__file__).resolve().parent.parent
PROCESSED = BASE / "data" / "processed"
ARTIFACTS_DIR = BASE / "backend" / "artifacts"
MODEL_BENCHMARK_PATH = PROCESSED / "model_benchmark.json"

for d in [ARTIFACTS_DIR, PROCESSED]:
    d.mkdir(parents=True, exist_ok=True)

# ──────────────────────────────────────────────────────────────────────
# 1. Load cleaned CSVs
# ──────────────────────────────────────────────────────────────────────
orders = pd.read_csv(PROCESSED / "orders_clean.csv", encoding="utf-8")
drivers = pd.read_csv(PROCESSED / "drivers_clean.csv", encoding="utf-8")
hubs = pd.read_csv(PROCESSED / "hubs_clean.csv", encoding="utf-8")
vehicles = pd.read_csv(PROCESSED / "vehicles_clean.csv", encoding="utf-8")

print(f"Loaded: orders={orders.shape}, drivers={drivers.shape}, hubs={hubs.shape}, vehicles={vehicles.shape}")

# ──────────────────────────────────────────────────────────────────────
# 2. Merge: orders with hubs, vehicles, drivers
# ──────────────────────────────────────────────────────────────────────
orders_driver_names = set(orders["driver_name"].unique())
driver_names_in_df = set(drivers["drivername"].unique())
name_diff = orders_driver_names - driver_names_in_df
if name_diff:
    print(f"WARNING: driver_names in orders not found in drivers: {list(name_diff)[:5]}...")

merged = orders.merge(
    drivers, left_on="driver_id", right_on="driverid", how="left"
)
merged = merged.merge(hubs, left_on="hub_name", right_on="hubname", how="left")
merged = merged.merge(vehicles, left_on="vehicle_name", right_on="vehicle_code", how="left")

print(f"After merges: shape={merged.shape}")

# ──────────────────────────────────────────────────────────────────────
# 3. Extract time features
# ──────────────────────────────────────────────────────────────────────
order_date_parsed = pd.to_datetime(merged["order_date"], errors="coerce", dayfirst=False)
merged["order_month"] = order_date_parsed.dt.month
merged["order_dayofweek"] = order_date_parsed.dt.dayofweek
merged["is_weekend"] = merged["order_dayofweek"].isin([5, 6]).astype(int)  # 5=Sat, 6=Sun

purchase_parsed = pd.to_datetime(merged["purchase_date"], errors="coerce", dayfirst=False)
merged["vehicle_age_days"] = (order_date_parsed - purchase_parsed).dt.days

hire_parsed = pd.to_datetime(merged["hire_date"], errors="coerce", dayfirst=False)
merged["driver_tenure_days"] = (order_date_parsed - hire_parsed).dt.days

print(f"Engineered features: order_month, order_dayofweek, is_weekend, vehicle_age_days, driver_tenure_days")

# ──────────────────────────────────────────────────────────────────────
# 4. Define allowed and forbidden features
# ──────────────────────────────────────────────────────────────────────
CLASSIFICATION_ALLOWED_FEATURES = [
    "hub_name",
    "hub_capacity",
    "vehicle_type",
    "vehicle_model",
    "vehicle_status",
    "breakdown_maintenance_count",
    "alert",
    "driver_id",
    "employment_type",
    "experience_years",
    "performance_rating",
    "hub_processing_time_hours",
    "order_month",
    "order_dayofweek",
    "is_weekend",
    "vehicle_age_days",
    "driver_tenure_days",
]

FORBIDDEN_CLASSIFICATION_FEATURES = [
    "order_id",
    "actual_delivery_date",
    "delay_reason",
    "is_on_time",
    "order_status",
    "customer_satisfaction_score",
    "delivery_time_hours",
]

FORBIDDEN_REGRESSION_FEATURES = [
    "order_id",
    "actual_delivery_date",
    "delay_reason",
    "is_on_time",
    "order_status",
    "customer_satisfaction_score",
    "is_delayed",
]

# ──────────────────────────────────────────────────────────────────────
# 5. Prepare Task A — Classification (is_delayed)
# ──────────────────────────────────────────────────────────────────────
y_cls = merged["is_delayed"].astype(int)

available_cls = [f for f in CLASSIFICATION_ALLOWED_FEATURES if f in merged.columns]
print(f"Classification features available: {len(available_cls)}")

X_cls = merged[available_cls].copy()

categorical_cols = [c for c in available_cls if c in [
    "hub_name", "vehicle_type", "vehicle_model", "vehicle_status",
    "breakdown_maintenance_count", "alert", "driver_id", "employment_type",
]]
numeric_cols = [c for c in available_cls if c not in categorical_cols]
if "breakdown_maintenance_count" in X_cls.columns:
    X_cls["breakdown_maintenance_count"] = pd.to_numeric(X_cls["breakdown_maintenance_count"], errors="coerce")
if "alert" in X_cls.columns:
    X_cls["alert"] = pd.to_numeric(X_cls["alert"], errors="coerce")

print(f"  Categorical: {categorical_cols}")
print(f"  Numeric: {numeric_cols}")

X_cls_train, X_cls_test, y_cls_train, y_cls_test = train_test_split(
    X_cls, y_cls, test_size=0.2, stratify=y_cls, random_state=42
)
print(f"Train shape: {X_cls_train.shape}, Test shape: {X_cls_test.shape}")

# ──────────────────────────────────────────────────────────────────────
# 6. Benchmark Classification Models
# ──────────────────────────────────────────────────────────────────────
cls_models = {
    "LogisticRegression": Pipeline(
        steps=[
            ("preprocessor", ColumnTransformer(
                transformers=[
                    ("num", SimpleImputer(strategy="median"), numeric_cols),
                    ("cat", OneHotEncoder(handle_unknown="ignore", sparse_output=False), categorical_cols),
                ]
            )),
            ("classifier", LogisticRegression(class_weight="balanced", max_iter=1000, random_state=42)),
        ]
    ),
    "DecisionTreeClassifier": Pipeline(
        steps=[
            ("preprocessor", ColumnTransformer(
                transformers=[
                    ("num", SimpleImputer(strategy="median"), numeric_cols),
                    ("cat", OneHotEncoder(handle_unknown="ignore", sparse_output=False), categorical_cols),
                ]
            )),
            ("classifier", DecisionTreeClassifier(max_depth=10, class_weight="balanced", random_state=42)),
        ]
    ),
    "RandomForestClassifier": Pipeline(
        steps=[
            ("preprocessor", ColumnTransformer(
                transformers=[
                    ("num", SimpleImputer(strategy="median"), numeric_cols),
                    ("cat", OneHotEncoder(handle_unknown="ignore", sparse_output=False), categorical_cols),
                ]
            )),
            ("classifier", RandomForestClassifier(
                n_estimators=150, max_depth=12, class_weight="balanced", n_jobs=-1, random_state=42)),
        ]
    ),
    "ExtraTreesClassifier": Pipeline(
        steps=[
            ("preprocessor", ColumnTransformer(
                transformers=[
                    ("num", SimpleImputer(strategy="median"), numeric_cols),
                    ("cat", OneHotEncoder(handle_unknown="ignore", sparse_output=False), categorical_cols),
                ]
            )),
            ("classifier", ExtraTreesClassifier(
                n_estimators=150, max_depth=12, class_weight="balanced", n_jobs=-1, random_state=42)),
        ]
    ),
    "HistGradientBoostingClassifier": Pipeline(
        steps=[
            ("preprocessor", ColumnTransformer(
                transformers=[
                    ("num", SimpleImputer(strategy="median"), numeric_cols),
                    ("cat", OneHotEncoder(handle_unknown="ignore", sparse_output=False), categorical_cols),
                ]
            )),
            ("classifier", HistGradientBoostingClassifier(class_weight="balanced", random_state=42)),
        ]
    ),
}

# XGBoost - optional
try:
    import xgboost as xgb

    cls_models["XGBClassifier"] = Pipeline(
        steps=[
            ("preprocessor", ColumnTransformer(
                transformers=[
                    ("num", SimpleImputer(strategy="median"), numeric_cols),
                    ("cat", OneHotEncoder(handle_unknown="ignore", sparse_output=False), categorical_cols),
                ]
            )),
            ("classifier", xgb.XGBClassifier(
                eval_metric="logloss", random_state=42, n_jobs=-1)),
        ]
    )
    print("XGBoost available")
except ImportError:
    print("XGBoost not available, skipping")

# LightGBM - optional
try:
    import lightgbm as lgb

    cls_models["LGBMClassifier"] = Pipeline(
        steps=[
            ("preprocessor", ColumnTransformer(
                transformers=[
                    ("num", SimpleImputer(strategy="median"), numeric_cols),
                    ("cat", OneHotEncoder(handle_unknown="ignore", sparse_output=False), categorical_cols),
                ]
            )),
            ("classifier", lgb.LGBMClassifier(
                class_weight="balanced", random_state=42, n_jobs=-1, verbose=-1)),
        ]
    )
    print("LightGBM available")
except ImportError:
    print("LightGBM not available, skipping")

# MLPClassifier - fallback
try:
    cls_models["MLPClassifier"] = Pipeline(
        steps=[
            ("preprocessor", ColumnTransformer(
                transformers=[
                    ("num", SimpleImputer(strategy="median"), numeric_cols),
                    ("cat", OneHotEncoder(handle_unknown="ignore", sparse_output=False), categorical_cols),
                ]
            )),
            ("classifier", MLPClassifier(max_iter=500, random_state=42)),
        ]
    )
    print("MLPClassifier available")
except ImportError:
    print("MLPClassifier not available")

# Train and evaluate all classifiers
cls_results = []
for name, pipeline in cls_models.items():
    t0 = time.time()
    pipeline.fit(X_cls_train, y_cls_train)
    train_time = time.time() - t0

    # Predictions
    y_pred = pipeline.predict(X_cls_test)
    y_proba = pipeline.predict_proba(X_cls_test)[:, 1] if hasattr(pipeline.named_steps['classifier'], 'predict_proba') else None

    # Metrics
    accuracy = accuracy_score(y_cls_test, y_pred)
    precision, recall, f1, _ = precision_recall_fscore_support(y_cls_test, y_pred, average="weighted", zero_division=0)

    roc_auc = None
    if y_proba is not None and len(np.unique(y_cls_test)) > 1:
        try:
            roc_auc = roc_auc_score(y_cls_test, y_proba)
        except Exception:
            roc_auc = None

    # Inference latency on 500 rows
    t0 = time.time()
    _ = pipeline.predict(X_cls_test.head(500))
    latency_ms = (time.time() - t0) / len(X_cls_test.head(500)) * 1000

    # Model file size
    tmp_dir = Path("tmp")
    tmp_dir.mkdir(exist_ok=True)
    joblib.dump(pipeline, str(tmp_dir / f"pipeline_cls_{name}.pkl"))
    model_size_mb = os.path.getsize(str(tmp_dir / f"pipeline_cls_{name}.pkl")) / (1024 * 1024)

    result = {
        "model": name,
        "accuracy": round(accuracy, 4),
        "precision": round(precision, 4),
        "recall": round(recall, 4),
        "f1": round(f1, 4),
        "roc_auc": round(roc_auc, 4) if roc_auc is not None else None,
        "train_time_s": round(train_time, 4),
        "inference_latency_ms": round(latency_ms, 2),
        "model_size_mb": round(model_size_mb, 4),
    }
    cls_results.append(result)
    print(f"  {name}: acc={accuracy:.4f}, f1={f1:.4f}, roc_auc={roc_auc}, size={model_size_mb:.4f}MB")

# ──────────────────────────────────────────────────────────────────────
# 7. Prepare Task B — Regression (delivery_time_hours)
# ──────────────────────────────────────────────────────────────────────
y_reg = merged["delivery_time_hours"].astype(float)

available_reg = [f for f in CLASSIFICATION_ALLOWED_FEATURES if f in merged.columns]
X_reg = merged[available_reg].copy()

if "breakdown_maintenance_count" in X_reg.columns:
    X_reg["breakdown_maintenance_count"] = pd.to_numeric(X_reg["breakdown_maintenance_count"], errors="coerce")
if "alert" in X_reg.columns:
    X_reg["alert"] = pd.to_numeric(X_reg["alert"], errors="coerce")

# Drop rows where y_reg is NaN
valid_idx = y_reg.notna()
X_reg = X_reg[valid_idx]
y_reg = y_reg[valid_idx]
print(f"After dropping NaN targets: {len(y_reg)} samples")

X_reg_train, X_reg_test, y_reg_train, y_reg_test = train_test_split(
    X_reg, y_reg, test_size=0.2, random_state=42
)
print(f"Regression train shape: {X_reg_train.shape}, test shape: {X_reg_test.shape}")

# Regression models
reg_pipelines = {}
reg_models = {
    "Ridge": Ridge(random_state=42),
    "RandomForestRegressor": RandomForestRegressor(max_depth=12, n_estimators=150, random_state=42, n_jobs=-1),
    "HistGradientBoostingRegressor": HistGradientBoostingRegressor(random_state=42),
}

# XGBoost regressor - optional
try:
    import xgboost as xgb

    reg_models["XGBRegressor"] = xgb.XGBRegressor(
        eval_metric="rmse", random_state=42, n_jobs=-1, verbose=-1
    )
    print("XGBRegressor available")
except ImportError:
    print("XGBoost not available for regression, skipping")

# Build regression pipelines with preprocessor
for name, model in reg_models.items():
    reg_pipelines[name] = Pipeline(
        steps=[
            ("preprocessor", ColumnTransformer(
                transformers=[
                    ("num", SimpleImputer(strategy="median"), numeric_cols),
                    ("cat", OneHotEncoder(handle_unknown="ignore", sparse_output=False), categorical_cols),
                ]
            )),
            ("regressor", model),
        ]
    )

# Train and evaluate all regressors
reg_results = []
for name, pipeline in reg_pipelines.items():
    t0 = time.time()
    pipeline.fit(X_reg_train, y_reg_train)
    train_time = time.time() - t0

    y_pred = pipeline.predict(X_reg_test)

    mae = mean_absolute_error(y_reg_test, y_pred)
    rmse = np.sqrt(mean_squared_error(y_reg_test, y_pred))
    r2 = r2_score(y_reg_test, y_pred)

    # Inference latency on 500 rows
    t0 = time.time()
    _ = pipeline.predict(X_reg_test.head(500))
    latency_ms = (time.time() - t0) / len(X_reg_test.head(500)) * 1000

    # Model file size
    tmp_dir = Path("tmp")
    joblib.dump(pipeline, str(tmp_dir / f"pipeline_reg_{name}.pkl"))
    model_size_mb = os.path.getsize(str(tmp_dir / f"pipeline_reg_{name}.pkl")) / (1024 * 1024)

    result = {
        "model": name,
        "mae": round(mae, 2),
        "rmse": round(rmse, 2),
        "r2": round(r2, 4),
        "train_time_s": round(train_time, 4),
        "inference_latency_ms": round(latency_ms, 2),
        "model_size_mb": round(model_size_mb, 4),
    }
    reg_results.append(result)
    print(f"  {name}: mae={mae:.2f}, rmse={rmse:.2f}, r2={r2:.4f}, size={model_size_mb:.4f}MB")

# ──────────────────────────────────────────────────────────────────────
# 8. Model Selection & Export
# ──────────────────────────────────────────────────────────────────────
best_cls = max(cls_results, key=lambda r: (r["roc_auc"] or 0, r["f1"] or 0))
print(f"\nBest Classifier: {best_cls['model']} (roc_auc={best_cls['roc_auc']}, f1={best_cls['f1']}, size={best_cls['model_size_mb']}MB)")

best_reg = min(reg_results, key=lambda r: r["rmse"])
print(f"Best Regressor: {best_reg['model']} (rmse={best_reg['rmse']}, size={best_reg['model_size_mb']}MB)")

best_cls_pipeline = cls_models[best_cls["model"]]
best_reg_pipeline = reg_pipelines[best_reg["model"]]

joblib.dump(best_cls_pipeline, ARTIFACTS_DIR / "delay_model.joblib")
joblib.dump(best_reg_pipeline, ARTIFACTS_DIR / "eta_model.joblib")
print(f"Saved: delay_model.joblib, eta_model.joblib")

# ──────────────────────────────────────────────────────────────────────
# 9. Save benchmark comparison + confusion matrix + feature importances
# ──────────────────────────────────────────────────────────────────────
idx_test = X_cls_test.index
y_true = merged.loc[idx_test, "is_delayed"].astype(int)
y_pred_best = best_cls_pipeline.predict(X_cls_test)

cm = confusion_matrix(y_true, y_pred_best).tolist()

# Top 10 feature importances from best classifier
try:
    ohe = best_cls_pipeline.named_steps['preprocessor'].named_transformers_['cat']
    cat_feature_names = ohe.get_feature_names_out(categorical_cols)
    num_feature_names = numeric_cols
    all_feature_names = list(num_feature_names) + list(cat_feature_names)

    classifier = best_cls_pipeline.named_steps['classifier']
    if hasattr(classifier, 'feature_importances_'):
        importances = classifier.feature_importances_
        top_idx = importances.argsort()[-10:][::-1]
        top_features = [
            {"feature": all_feature_names[i], "importance": round(float(importances[i]), 4)}
            for i in top_idx
        ]
    else:
        top_features = []
except Exception as e:
    top_features = []
    print(f"Feature importance extraction error: {e}")

rejected_reasons = {}
for r in cls_results:
    reasons = []
    if r["roc_auc"] is None:
        reasons.append("roc_auc_unavailable")
    if r["model_size_mb"] > 25:
        reasons.append("size_exceeds_25mb")
    rejected_reasons[r["model"]] = reasons

for r in reg_results:
    reasons = []
    if r["rmse"] is None:
        reasons.append("rmse_unavailable")
    if r["model_size_mb"] > 25:
        reasons.append("size_exceeds_25mb")
    rejected_reasons[r["model"]] = reasons

selection_reason = (
    f"Best classifier: {best_cls['model']} with ROC-AUC={best_cls['roc_auc']} "
    f"and F1={best_cls['f1']}, model size {best_cls['model_size_mb']}MB < 25MB"
)

# ──────────────────────────────────────────────────────────────────────
# 10. Save model_benchmark.json
# ──────────────────────────────────────────────────────────────────────
benchmark_data = {
    "classification_results": cls_results,
    "regression_results": reg_results,
    "best_classifier": {
        "model": best_cls["model"],
        "roc_auc": best_cls["roc_auc"],
        "f1": best_cls["f1"],
        "accuracy": best_cls["accuracy"],
        "model_size_mb": best_cls["model_size_mb"],
    },
    "best_regressor": {
        "model": best_reg["model"],
        "rmse": best_reg["rmse"],
        "mae": best_reg["mae"],
        "r2": best_reg["r2"],
        "model_size_mb": best_reg["model_size_mb"],
    },
    "confusion_matrix": cm,
    "top_10_feature_importances": top_features,
    "selection_reason": selection_reason,
    "rejected_reasons": rejected_reasons,
    "allowed_classification_features": CLASSIFICATION_ALLOWED_FEATURES,
    "forbidden_classification_features": FORBIDDEN_CLASSIFICATION_FEATURES,
    "allowed_regression_features": CLASSIFICATION_ALLOWED_FEATURES,
    "forbidden_regression_features": FORBIDDEN_REGRESSION_FEATURES,
}

with open(MODEL_BENCHMARK_PATH, "w") as f:
    json.dump(benchmark_data, f, indent=2)
print(f"Saved: {MODEL_BENCHMARK_PATH}")

# ──────────────────────────────────────────────────────────────────────
# 11. Save valid dropdown values to metadata.json
# ──────────────────────────────────────────────────────────────────────
hubs_vals = merged["hubname"].unique().tolist() if "hubname" in merged.columns else []
vehicles_vals = merged["vehicle_model"].unique().tolist() if "vehicle_model" in merged.columns else []
drivers_vals = merged["drivername"].unique().tolist() if "drivername" in merged.columns else []
vehicle_types_vals = merged["vehicle_type"].unique().tolist() if "vehicle_type" in merged.columns else []

metadata = {
    "hubs": hubs_vals,
    "vehicles": vehicles_vals,
    "drivers": drivers_vals,
    "vehicle_types": vehicle_types_vals,
}

metadata_path = ARTIFACTS_DIR / "metadata.json"
with open(metadata_path, "w") as f:
    json.dump(metadata, f, indent=2)
print(f"Saved: {metadata_path}")

# ──────────────────────────────────────────────────────────────────────
# 12. Save copies of analytics_summary.json and model_benchmark.json inside artifacts/
# ──────────────────────────────────────────────────────────────────────
import shutil
shutil.copy2(BASE / "docs" / "analytics_summary.json", ARTIFACTS_DIR / "analytics_summary.json")
shutil.copy2(MODEL_BENCHMARK_PATH, ARTIFACTS_DIR / "model_benchmark.json")
print(f"Saved copies to: {ARTIFACTS_DIR}/")

print("\n=== Phase 2 Complete ===")
print(f"Classification models benchmarked: {len(cls_results)}")
print(f"Regression models benchmarked: {len(reg_results)}")
print(f"Best classifier: {best_cls['model']}")
print(f"Best regressor: {best_reg['model']}")