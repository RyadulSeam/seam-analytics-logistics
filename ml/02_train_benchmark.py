"""Phase 2: Multi-Model Training, 5-Fold CV Benchmarking & Artifact Export.

Trains classification (is_delayed) and regression (delivery_time_hours) models
with strict pre-dispatch feature boundaries, deterministic preprocessing
(SimpleImputer + StandardScaler + OneHotEncoder inside Pipeline), 5-fold CV +
holdout evaluation, Dummy baselines, threshold analysis, and artifact export.
"""

import json
import os
import shutil
import time
import warnings
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.dummy import DummyClassifier, DummyRegressor
from sklearn.ensemble import (
    ExtraTreesClassifier,
    HistGradientBoostingClassifier,
    HistGradientBoostingRegressor,
    RandomForestClassifier,
    RandomForestRegressor,
)
from sklearn.impute import SimpleImputer
from sklearn.inspection import permutation_importance
from sklearn.linear_model import LogisticRegression, Ridge
from sklearn.metrics import (
    accuracy_score,
    average_precision_score,
    brier_score_loss,
    confusion_matrix,
    f1_score,
    mean_absolute_error,
    precision_score,
    r2_score,
    recall_score,
    roc_auc_score,
    root_mean_squared_error,
)
from sklearn.model_selection import KFold, StratifiedKFold, cross_validate, train_test_split
from sklearn.neural_network import MLPClassifier
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler
from sklearn.tree import DecisionTreeClassifier

warnings.filterwarnings("ignore")

BASE = Path(__file__).resolve().parent.parent
PROCESSED = BASE / "data" / "processed"
ARTIFACTS_DIR = BASE / "backend" / "artifacts"
DOCS_DIR = BASE / "docs"
TMP_DIR = BASE / "tmp"
MODEL_BENCHMARK_PATH = PROCESSED / "model_benchmark.json"

for d in [ARTIFACTS_DIR, PROCESSED, TMP_DIR]:
    d.mkdir(parents=True, exist_ok=True)


def build_preprocessor(numeric_cols: list[str], categorical_cols: list[str]) -> ColumnTransformer:
    """Create unfitted ColumnTransformer (fitted strictly inside CV/train splits)."""
    return ColumnTransformer(
        transformers=[
            (
                "num",
                Pipeline(
                    steps=[
                        ("imputer", SimpleImputer(strategy="median")),
                        ("scaler", StandardScaler()),
                    ]
                ),
                numeric_cols,
            ),
            (
                "cat",
                OneHotEncoder(handle_unknown="ignore", sparse_output=False),
                categorical_cols,
            ),
        ]
    )


def main() -> None:
    # 1. Load cleaned CSVs
    orders = pd.read_csv(PROCESSED / "orders_clean.csv", encoding="utf-8")
    drivers = pd.read_csv(PROCESSED / "drivers_clean.csv", encoding="utf-8")
    hubs = pd.read_csv(PROCESSED / "hubs_clean.csv", encoding="utf-8")
    vehicles = pd.read_csv(PROCESSED / "vehicles_clean.csv", encoding="utf-8")

    print(
        f"Loaded: orders={orders.shape}, drivers={drivers.shape}, "
        f"hubs={hubs.shape}, vehicles={vehicles.shape}"
    )

    # Ensure join keys have matching types
    orders["driver_id"] = orders["driver_id"].astype(str).str.strip()
    drivers["driver_id"] = drivers["driver_id"].astype(str).str.strip()

    # 2. Merge orders with canonical master tables
    merged = orders.merge(
        drivers, on="driver_id", how="left", suffixes=("", "_driver_master")
    )
    merged = merged.merge(hubs, on="hub_name", how="left")
    merged = merged.merge(
        vehicles, left_on="vehicle_name", right_on="vehicle_code", how="left"
    )

    # Map vehicle master columns to canonical feature names expected by backend
    merged["breakdown_maintenance_count"] = pd.to_numeric(
        merged["breakdown"], errors="coerce"
    )
    merged["alert"] = pd.to_numeric(
        merged["maintenance_count_alert"], errors="coerce"
    )
    merged["vehicle_status"] = merged["vehicle_status"].astype(str).str.strip()

    # 3. Deterministic date feature engineering (ISO YYYY-MM-DD from Phase 1)
    order_date_parsed = pd.to_datetime(merged["order_date"], format="%Y-%m-%d", errors="coerce")
    purchase_parsed = pd.to_datetime(merged["purchase_date"], format="%Y-%m-%d", errors="coerce")
    hire_parsed = pd.to_datetime(merged["hire_date"], format="%Y-%m-%d", errors="coerce")

    merged["order_month"] = order_date_parsed.dt.month
    merged["order_dayofweek"] = order_date_parsed.dt.dayofweek
    merged["is_weekend"] = merged["order_dayofweek"].isin([5, 6]).astype(int)
    # Clip synthetic negative tenures/ages at 0
    merged["vehicle_age_days"] = (order_date_parsed - purchase_parsed).dt.days.clip(lower=0)
    merged["driver_tenure_days"] = (order_date_parsed - hire_parsed).dt.days.clip(lower=0)

    # 4. Pre-dispatch feature boundary (all 17 features verified present)
    ALLOWED_FEATURES = [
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
        "delivery_time_hours",
    ]

    categorical_cols = [
        "hub_name",
        "vehicle_type",
        "vehicle_model",
        "vehicle_status",
        "driver_id",
        "employment_type",
    ]
    numeric_cols = [c for c in ALLOWED_FEATURES if c not in categorical_cols]
    assert len(ALLOWED_FEATURES) == 17 and all(c in merged.columns for c in ALLOWED_FEATURES)

    print(f"Using all {len(ALLOWED_FEATURES)} pre-dispatch features ({len(numeric_cols)} numeric, {len(categorical_cols)} categorical)")

    # 5. Prepare Task A — Classification (is_delayed)
    y_cls = merged["is_delayed"].astype(int)
    X_cls = merged[ALLOWED_FEATURES].copy()

    X_cls_train, X_cls_test, y_cls_train, y_cls_test = train_test_split(
        X_cls, y_cls, test_size=0.2, stratify=y_cls, random_state=42
    )

    pos_weight = float((y_cls_train == 0).sum() / max((y_cls_train == 1).sum(), 1))

    cls_estimators = {
        "DummyClassifier": DummyClassifier(strategy="most_frequent"),
        "LogisticRegression": LogisticRegression(
            class_weight="balanced", max_iter=1000, random_state=42
        ),
        "DecisionTreeClassifier": DecisionTreeClassifier(
            max_depth=10, class_weight="balanced", random_state=42
        ),
        "RandomForestClassifier": RandomForestClassifier(
            n_estimators=150, max_depth=12, class_weight="balanced", n_jobs=-1, random_state=42
        ),
        "ExtraTreesClassifier": ExtraTreesClassifier(
            n_estimators=150, max_depth=12, class_weight="balanced", n_jobs=-1, random_state=42
        ),
        "HistGradientBoostingClassifier": HistGradientBoostingClassifier(
            class_weight="balanced", random_state=42
        ),
        "MLPClassifier": MLPClassifier(
            hidden_layer_sizes=(64, 32), max_iter=300, early_stopping=True, random_state=42
        ),
    }

    try:
        import xgboost as xgb

        cls_estimators["XGBClassifier"] = xgb.XGBClassifier(
            eval_metric="logloss",
            scale_pos_weight=pos_weight,
            random_state=42,
            n_jobs=-1,
        )
    except ImportError:
        print("XGBoost not available, skipping XGBClassifier")

    skf = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)
    cls_results = []
    cls_fitted_pipelines = {}

    print("\n=== Task A: Classification (is_delayed) ===")
    for name, est in cls_estimators.items():
        pipe = Pipeline(
            steps=[
                ("preprocessor", build_preprocessor(numeric_cols, categorical_cols)),
                ("classifier", est),
            ]
        )

        # 5-fold Stratified CV
        cv_out = cross_validate(
            pipe,
            X_cls,
            y_cls,
            cv=skf,
            scoring={"roc_auc": "roc_auc", "pr_auc": "average_precision"},
            n_jobs=1,
        )

        # Fit on holdout training split
        t0 = time.time()
        pipe.fit(X_cls_train, y_cls_train)
        train_time = time.time() - t0
        cls_fitted_pipelines[name] = pipe

        y_pred = pipe.predict(X_cls_test)
        y_proba = (
            pipe.predict_proba(X_cls_test)[:, 1]
            if hasattr(pipe.named_steps["classifier"], "predict_proba")
            else None
        )

        accuracy = accuracy_score(y_cls_test, y_pred)
        precision_pos = precision_score(y_cls_test, y_pred, zero_division=0)
        recall_pos = recall_score(y_cls_test, y_pred, zero_division=0)
        f1_pos = f1_score(y_cls_test, y_pred, zero_division=0)
        f1_weighted = f1_score(y_cls_test, y_pred, average="weighted", zero_division=0)
        roc_auc = roc_auc_score(y_cls_test, y_proba) if y_proba is not None else None
        pr_auc = average_precision_score(y_cls_test, y_proba) if y_proba is not None else None
        brier = brier_score_loss(y_cls_test, y_proba) if y_proba is not None else None

        t0 = time.time()
        _ = pipe.predict(X_cls_test.head(500))
        latency_ms = (time.time() - t0) / min(500, len(X_cls_test)) * 1000.0

        pkl_path = TMP_DIR / f"pipeline_cls_{name}.pkl"
        joblib.dump(pipe, str(pkl_path))
        model_size_mb = os.path.getsize(str(pkl_path)) / (1024 * 1024)

        result = {
            "model": name,
            "is_baseline": name == "DummyClassifier",
            "accuracy": round(float(accuracy), 4),
            "precision_delayed": round(float(precision_pos), 4),
            "recall_delayed": round(float(recall_pos), 4),
            "f1_delayed": round(float(f1_pos), 4),
            "f1": round(float(f1_weighted), 4),
            "roc_auc": round(float(roc_auc), 4) if roc_auc is not None else None,
            "pr_auc": round(float(pr_auc), 4) if pr_auc is not None else None,
            "brier_score": round(float(brier), 4) if brier is not None else None,
            "cv_roc_auc_mean": round(float(cv_out["test_roc_auc"].mean()), 4),
            "cv_roc_auc_std": round(float(cv_out["test_roc_auc"].std()), 4),
            "cv_pr_auc_mean": round(float(cv_out["test_pr_auc"].mean()), 4),
            "train_time_s": round(float(train_time), 4),
            "inference_latency_ms": round(float(latency_ms), 3),
            "model_size_mb": round(float(model_size_mb), 4),
        }
        cls_results.append(result)
        print(
            f"  {name:32s} cv_auc={result['cv_roc_auc_mean']:.4f}±{result['cv_roc_auc_std']:.4f}, "
            f"holdout_auc={result['roc_auc']}, pr_auc={result['pr_auc']}, "
            f"f1_pos={result['f1_delayed']:.4f}, size={result['model_size_mb']:.4f}MB"
        )

    # 6. Prepare Task B — Regression (delivery_time_hours)
    valid_idx = merged["delivery_time_hours"].notna()
    X_reg = merged.loc[valid_idx, ALLOWED_FEATURES].copy()
    y_reg = merged.loc[valid_idx, "delivery_time_hours"].astype(float)

    X_reg_train, X_reg_test, y_reg_train, y_reg_test = train_test_split(
        X_reg, y_reg, test_size=0.2, random_state=42
    )

    reg_estimators = {
        "DummyRegressor": DummyRegressor(strategy="mean"),
        "Ridge": Ridge(random_state=42),
        "RandomForestRegressor": RandomForestRegressor(
            max_depth=12, n_estimators=150, random_state=42, n_jobs=-1
        ),
        "HistGradientBoostingRegressor": HistGradientBoostingRegressor(random_state=42),
    }

    try:
        import xgboost as xgb

        reg_estimators["XGBRegressor"] = xgb.XGBRegressor(
            eval_metric="rmse", random_state=42, n_jobs=-1
        )
    except ImportError:
        print("XGBoost not available, skipping XGBRegressor")

    kf = KFold(n_splits=5, shuffle=True, random_state=42)
    reg_results = []
    reg_fitted_pipelines = {}

    print("\n=== Task B: Regression (delivery_time_hours) ===")
    for name, est in reg_estimators.items():
        pipe = Pipeline(
            steps=[
                ("preprocessor", build_preprocessor(numeric_cols, categorical_cols)),
                ("regressor", est),
            ]
        )

        cv_out = cross_validate(
            pipe,
            X_reg,
            y_reg,
            cv=kf,
            scoring={
                "r2": "r2",
                "neg_mae": "neg_mean_absolute_error",
                "neg_rmse": "neg_root_mean_squared_error",
            },
            n_jobs=1,
        )

        t0 = time.time()
        pipe.fit(X_reg_train, y_reg_train)
        train_time = time.time() - t0
        reg_fitted_pipelines[name] = pipe

        y_pred = pipe.predict(X_reg_test)
        mae = mean_absolute_error(y_reg_test, y_pred)
        rmse = root_mean_squared_error(y_reg_test, y_pred)
        r2 = r2_score(y_reg_test, y_pred)

        t0 = time.time()
        _ = pipe.predict(X_reg_test.head(500))
        latency_ms = (time.time() - t0) / min(500, len(X_reg_test)) * 1000.0

        pkl_path = TMP_DIR / f"pipeline_reg_{name}.pkl"
        joblib.dump(pipe, str(pkl_path))
        model_size_mb = os.path.getsize(str(pkl_path)) / (1024 * 1024)

        result = {
            "model": name,
            "is_baseline": name == "DummyRegressor",
            "mae": round(float(mae), 2),
            "rmse": round(float(rmse), 2),
            "r2": round(float(r2), 4),
            "cv_r2_mean": round(float(cv_out["test_r2"].mean()), 4),
            "cv_r2_std": round(float(cv_out["test_r2"].std()), 4),
            "cv_mae_mean": round(float(-cv_out["test_neg_mae"].mean()), 2),
            "cv_rmse_mean": round(float(-cv_out["test_neg_rmse"].mean()), 2),
            "train_time_s": round(float(train_time), 4),
            "inference_latency_ms": round(float(latency_ms), 3),
            "model_size_mb": round(float(model_size_mb), 4),
        }
        reg_results.append(result)
        print(
            f"  {name:32s} cv_r2={result['cv_r2_mean']:.4f}, "
            f"cv_rmse={result['cv_rmse_mean']:.2f}, holdout_rmse={result['rmse']:.2f}, size={result['model_size_mb']:.4f}MB"
        )

    # 7. Scientific Model Selection (exclude Dummy baselines from deployment candidates,
    #    enforce < 25 MB footprint, rank by 5-fold CV ROC-AUC / CV RMSE)
    cls_candidates = [r for r in cls_results if not r["is_baseline"] and r["model_size_mb"] <= 25]
    best_cls = max(
        cls_candidates,
        key=lambda r: (r["cv_roc_auc_mean"], r["cv_pr_auc_mean"], r["f1_delayed"]),
    )

    reg_candidates = [r for r in reg_results if not r["is_baseline"] and r["model_size_mb"] <= 25]
    best_reg = min(reg_candidates, key=lambda r: (r["cv_rmse_mean"], r["model_size_mb"]))

    best_cls_pipeline = cls_fitted_pipelines[best_cls["model"]]
    best_reg_pipeline = reg_fitted_pipelines[best_reg["model"]]

    joblib.dump(best_cls_pipeline, ARTIFACTS_DIR / "delay_model.joblib")
    joblib.dump(best_reg_pipeline, ARTIFACTS_DIR / "eta_model.joblib")
    print(f"\nSelected Classifier: {best_cls['model']} (CV ROC-AUC={best_cls['cv_roc_auc_mean']}, size={best_cls['model_size_mb']}MB)")
    print(f"Selected Regressor:  {best_reg['model']} (CV RMSE={best_reg['cv_rmse_mean']}, CV R2={best_reg['cv_r2_mean']}, size={best_reg['model_size_mb']}MB)")

    # 8. Confusion matrix, threshold analysis, and permutation feature importances
    y_pred_best = best_cls_pipeline.predict(X_cls_test)
    y_proba_best = best_cls_pipeline.predict_proba(X_cls_test)[:, 1]
    cm = confusion_matrix(y_cls_test, y_pred_best).tolist()

    threshold_analysis = []
    for thr in [0.20, 0.30, 0.50, 0.75]:
        pred_thr = (y_proba_best >= thr).astype(int)
        threshold_analysis.append({
            "threshold": thr,
            "predicted_positive_count": int(pred_thr.sum()),
            "predicted_positive_pct": round(100.0 * float(pred_thr.mean()), 2),
            "precision_delayed": round(float(precision_score(y_cls_test, pred_thr, zero_division=0)), 4),
            "recall_delayed": round(float(recall_score(y_cls_test, pred_thr, zero_division=0)), 4),
            "f1_delayed": round(float(f1_score(y_cls_test, pred_thr, zero_division=0)), 4),
        })

    # Residual summary on holdout regression predictions
    reg_pred_best = best_reg_pipeline.predict(X_reg_test)
    residuals = (y_reg_test - reg_pred_best).to_numpy()
    regression_residual_summary = {
        "mean_error_hrs": round(float(np.mean(residuals)), 3),
        "std_error_hrs": round(float(np.std(residuals)), 2),
        "median_abs_error_hrs": round(float(np.median(np.abs(residuals))), 2),
        "p90_abs_error_hrs": round(float(np.percentile(np.abs(residuals), 90)), 2),
    }

    # Permutation importance on holdout sample (model-agnostic)
    perm = permutation_importance(
        best_cls_pipeline,
        X_cls_test.iloc[:2000],
        y_cls_test.iloc[:2000],
        n_repeats=5,
        scoring="roc_auc",
        random_state=42,
        n_jobs=1,
    )
    perm_idx = perm.importances_mean.argsort()[::-1][:10]
    top_features = [
        {
            "feature": ALLOWED_FEATURES[i],
            "importance": round(float(perm.importances_mean[i]), 5),
        }
        for i in perm_idx
    ]

    # Documented selection & rejection reasons
    rejected_reasons = {}
    for r in cls_results:
        if r["is_baseline"]:
            rejected_reasons[r["model"]] = ["Baseline reference only (majority-class predictor)"]
        elif r["model"] == best_cls["model"]:
            rejected_reasons[r["model"]] = []
        else:
            reasons = []
            if r["cv_roc_auc_mean"] < best_cls["cv_roc_auc_mean"]:
                reasons.append(
                    f"Lower 5-fold CV ROC-AUC ({r['cv_roc_auc_mean']} vs {best_cls['cv_roc_auc_mean']})"
                )
            if r["model_size_mb"] > 25:
                reasons.append("Artifact size exceeds 25 MB free-tier target")
            if not reasons:
                reasons.append("Lower composite CV PR-AUC / minority F1")
            rejected_reasons[r["model"]] = reasons

    for r in reg_results:
        if r["is_baseline"]:
            rejected_reasons[r["model"]] = ["Baseline reference only (constant sample mean predictor)"]
        elif r["model"] == best_reg["model"]:
            rejected_reasons[r["model"]] = []
        else:
            reasons = []
            if r["cv_rmse_mean"] >= best_reg["cv_rmse_mean"]:
                reasons.append(
                    f"Higher/equal 5-fold CV RMSE ({r['cv_rmse_mean']} vs {best_reg['cv_rmse_mean']})"
                )
            if r["model_size_mb"] > best_reg["model_size_mb"] * 10:
                reasons.append(f"Larger artifact footprint ({r['model_size_mb']} MB)")
            rejected_reasons[r["model"]] = reasons

    selection_reason = (
        f"Classifier selected by highest 5-fold CV ROC-AUC ({best_cls['model']}: "
        f"CV ROC-AUC={best_cls['cv_roc_auc_mean']} ± {best_cls['cv_roc_auc_std']}, "
        f"CV PR-AUC={best_cls['cv_pr_auc_mean']}, size={best_cls['model_size_mb']} MB). "
        f"Regressor selected by lowest 5-fold CV RMSE ({best_reg['model']}: "
        f"CV RMSE={best_reg['cv_rmse_mean']} hrs, CV R2={best_reg['cv_r2_mean']}, size={best_reg['model_size_mb']} MB). "
        "Note: Pre-dispatch signal in this synthetic dataset is near chance (ROC-AUC ~0.50-0.52, R2 <= 0); "
        "models are retained as a zero-leakage baseline pending real-time traffic/weather telemetry."
    )

    feature_audit = [
        {"feature": "hub_name", "available_pre_dispatch": True, "leakage_risk": "Low", "decision": "Included"},
        {"feature": "hub_capacity", "available_pre_dispatch": True, "leakage_risk": "Low", "decision": "Included"},
        {"feature": "vehicle_type", "available_pre_dispatch": True, "leakage_risk": "Low", "decision": "Included"},
        {"feature": "vehicle_model", "available_pre_dispatch": True, "leakage_risk": "Low", "decision": "Included"},
        {"feature": "vehicle_status", "available_pre_dispatch": True, "leakage_risk": "Medium (static snapshot)", "decision": "Included with snapshot caveat"},
        {"feature": "breakdown_maintenance_count", "available_pre_dispatch": True, "leakage_risk": "Medium (cumulative snapshot)", "decision": "Included with snapshot caveat"},
        {"feature": "alert", "available_pre_dispatch": True, "leakage_risk": "Medium (static snapshot)", "decision": "Included with snapshot caveat"},
        {"feature": "driver_id", "available_pre_dispatch": True, "leakage_risk": "Low", "decision": "Included"},
        {"feature": "employment_type", "available_pre_dispatch": True, "leakage_risk": "Low", "decision": "Included"},
        {"feature": "experience_years", "available_pre_dispatch": True, "leakage_risk": "Medium (static snapshot)", "decision": "Included with snapshot caveat"},
        {"feature": "performance_rating", "available_pre_dispatch": True, "leakage_risk": "Medium (static snapshot)", "decision": "Included with snapshot caveat"},
        {"feature": "hub_processing_time_hours", "available_pre_dispatch": True, "leakage_risk": "Medium (only valid post-sortation / pre-departure)", "decision": "Included (dispatch-gate boundary)"},
        {"feature": "order_month", "available_pre_dispatch": True, "leakage_risk": "Low", "decision": "Included"},
        {"feature": "order_dayofweek", "available_pre_dispatch": True, "leakage_risk": "Low", "decision": "Included"},
        {"feature": "is_weekend", "available_pre_dispatch": True, "leakage_risk": "Low", "decision": "Included"},
        {"feature": "vehicle_age_days", "available_pre_dispatch": True, "leakage_risk": "Low (clipped >= 0)", "decision": "Included"},
        {"feature": "driver_tenure_days", "available_pre_dispatch": True, "leakage_risk": "Low (clipped >= 0)", "decision": "Included"},
    ]

    benchmark_data = {
        "evaluation_protocol": {
            "cv_scheme": "5-fold StratifiedKFold (classification) / 5-fold KFold (regression), random_state=42",
            "holdout_split": "80/20 split (random_state=42)",
            "preprocessing": "ColumnTransformer(SimpleImputer+StandardScaler on numeric, OneHotEncoder on categorical)",
            "total_samples_classification": int(len(X_cls)),
            "total_samples_regression": int(len(X_reg)),
            "positive_class_rate": round(float(y_cls.mean()), 4),
        },
        "classification_results": cls_results,
        "regression_results": reg_results,
        "best_classifier": {
            "model": best_cls["model"],
            "roc_auc": best_cls["roc_auc"],
            "cv_roc_auc_mean": best_cls["cv_roc_auc_mean"],
            "cv_roc_auc_std": best_cls["cv_roc_auc_std"],
            "pr_auc": best_cls["pr_auc"],
            "f1_delayed": best_cls["f1_delayed"],
            "f1": best_cls["f1"],
            "accuracy": best_cls["accuracy"],
            "brier_score": best_cls["brier_score"],
            "model_size_mb": best_cls["model_size_mb"],
        },
        "best_regressor": {
            "model": best_reg["model"],
            "rmse": best_reg["rmse"],
            "mae": best_reg["mae"],
            "r2": best_reg["r2"],
            "cv_rmse_mean": best_reg["cv_rmse_mean"],
            "cv_mae_mean": best_reg["cv_mae_mean"],
            "cv_r2_mean": best_reg["cv_r2_mean"],
            "model_size_mb": best_reg["model_size_mb"],
        },
        "confusion_matrix": cm,
        "threshold_analysis": threshold_analysis,
        "regression_residual_summary": regression_residual_summary,
        "top_10_feature_importances": top_features,
        "selection_reason": selection_reason,
        "rejected_reasons": rejected_reasons,
        "feature_audit": feature_audit,
        "allowed_classification_features": ALLOWED_FEATURES,
        "forbidden_classification_features": FORBIDDEN_CLASSIFICATION_FEATURES,
        "allowed_regression_features": ALLOWED_FEATURES,
        "forbidden_regression_features": FORBIDDEN_REGRESSION_FEATURES,
        "scientific_limitations": [
            "Pre-dispatch CV ROC-AUC (~0.50-0.52) is near random chance (0.50) and PR-AUC (~0.21-0.22) is near the 0.2112 base rate.",
            "Regression CV R2 is <= 0 across all tested models, performing no better than predicting the constant historical mean (35.78 hrs).",
            "Synthetic benchmark labels (is_delayed and delivery_time_hours) exhibit minimal dependence on static dispatch metadata.",
            "Because predicted delay probabilities cluster near the 21.1% base rate, the >75% Red Alert threshold rarely triggers automatically on organic records.",
        ],
    }

    with open(MODEL_BENCHMARK_PATH, "w", encoding="utf-8") as f:
        json.dump(benchmark_data, f, indent=2)
    print(f"Saved: {MODEL_BENCHMARK_PATH}")

    # 9. Export metadata.json with both backward-compatible lists and rich master details
    hub_details = [
        {
            "hub_id": int(r["hub_id"]),
            "hub_name": str(r["hub_name"]),
            "hub_capacity": int(r["hub_capacity"]),
        }
        for _, r in hubs.sort_values("hub_id").iterrows()
    ]
    vehicle_details = [
        {
            "vehicle_id": int(r["vehicle_id"]),
            "vehicle_code": str(r["vehicle_code"]),
            "vehicle_model": str(r["vehicle_model"]),
            "vehicle_status": str(r["vehicle_status"]),
            "breakdown_maintenance_count": int(r["breakdown"]),
            "alert": int(r["maintenance_count_alert"]),
            "purchase_date": str(r["purchase_date"]),
        }
        for _, r in vehicles.sort_values("vehicle_id").iterrows()
    ]
    driver_details = [
        {
            "driver_id": str(r["driver_id"]),
            "driver_name": str(r["driver_name"]),
            "employment_type": str(r["employment_type"]),
            "experience_years": float(r["experience_years"]),
            "performance_rating": float(r["performance_rating"]),
            "hire_date": str(r["hire_date"]),
        }
        for _, r in drivers.sort_values("driver_id", key=lambda s: s.astype(int)).iterrows()
    ]

    metadata = {
        "hubs": [h["hub_name"] for h in hub_details],
        "vehicles": sorted(vehicles["vehicle_model"].unique().tolist()),
        "drivers": [d["driver_name"] for d in driver_details],
        "vehicle_types": sorted(orders["vehicle_type"].dropna().unique().tolist()),
        "hub_details": hub_details,
        "vehicle_details": vehicle_details,
        "driver_details": driver_details,
    }

    with open(ARTIFACTS_DIR / "metadata.json", "w", encoding="utf-8") as f:
        json.dump(metadata, f, indent=2)

    shutil.copy2(DOCS_DIR / "analytics_summary.json", ARTIFACTS_DIR / "analytics_summary.json")
    shutil.copy2(MODEL_BENCHMARK_PATH, ARTIFACTS_DIR / "model_benchmark.json")
    print(f"Synced artifacts to {ARTIFACTS_DIR}/")


if __name__ == "__main__":
    main()
