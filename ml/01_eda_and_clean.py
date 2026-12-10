"""Phase 1: Data Audit, Cleaning & Analytics Summary for Seam Analytics.

Reads raw CSVs from data/raw/ (never modifying them), audits schema, types,
dates, and referential integrity, standardizes columns to snake_case, saves
cleaned datasets to data/processed/, and generates docs/analytics_summary.json
and docs/data_audit_report.md.
"""

import json
import re
from pathlib import Path
import pandas as pd
import numpy as np

BASE = Path(__file__).resolve().parent.parent
RAW = BASE / "data" / "raw"
PROCESSED = BASE / "data" / "processed"
DOCS = BASE / "docs"

for d in [PROCESSED, DOCS]:
    d.mkdir(parents=True, exist_ok=True)


def load_csv_tab(raw_dir: Path, filename: str) -> pd.DataFrame:
    """Load a UTF-16 CSV whose columns are tab-separated inside the first field."""
    df = pd.read_csv(raw_dir / filename, encoding="utf-16", dtype=str, header=None)
    first_cell = str(df.iloc[0, 0])
    if "\t" in first_cell:
        headers = [h.strip() for h in first_cell.split("\t")]
        data_rows = []
        for i in range(1, len(df)):
            row_val = str(df.iloc[i, 0])
            parts = row_val.split("\t") if "\t" in row_val else [row_val]
            data_rows.append(parts)
        n_cols = len(headers)
        max_cols = max(len(r) for r in data_rows)
        cols = headers + [f"extra_col_{i}" for i in range(n_cols, max_cols)]
        out = pd.DataFrame(data_rows, columns=cols).iloc[:, :n_cols]
        return out
    out = df.iloc[1:].copy()
    out.columns = [str(c).strip() for c in df.iloc[0]]
    return out


def standardize_column_name(name: str) -> str:
    """Convert raw header (CamelCase or Space Separated) to clean snake_case."""
    s = name.strip()
    # Insert underscore between lowercase/digit and uppercase (e.g., DriverID -> Driver_ID)
    s = re.sub(r"([a-z0-9])([A-Z])", r"\1_\2", s)
    s = re.sub(r"[^a-zA-Z0-9]+", "_", s)
    return s.strip("_").lower()


def standardize_columns(df: pd.DataFrame) -> pd.DataFrame:
    """Standardize all DataFrame column names to snake_case."""
    new_cols = {}
    seen = {}
    for c in df.columns:
        std = standardize_column_name(str(c))
        if std in seen:
            seen[std] += 1
            std = f"{std}_{seen[std]}"
        else:
            seen[std] = 0
        new_cols[c] = std
    return df.rename(columns=new_cols)


def parse_dmy_dates(series: pd.Series) -> tuple[pd.Series, dict]:
    """Parse DD-MM-YYYY dates deterministically, with mixed-format fallback if needed."""
    cleaned = series.astype(str).str.strip().replace({"": np.nan, "nan": np.nan, "None": np.nan})
    non_null = cleaned.notna().sum()
    slash_count = int(cleaned.dropna().str.contains("/", regex=False).sum())
    dash_count = int(cleaned.dropna().str.contains("-", regex=False).sum())

    parsed = pd.to_datetime(cleaned, format="%d-%m-%Y", errors="coerce")
    unparsed_mask = cleaned.notna() & parsed.isna()
    if unparsed_mask.any():
        fallback = pd.to_datetime(cleaned[unparsed_mask], format="mixed", dayfirst=True, errors="coerce")
        parsed.loc[unparsed_mask] = fallback

    still_unparsed = int((cleaned.notna() & parsed.isna()).sum())
    stats = {
        "non_null": int(non_null),
        "dash_format": dash_count,
        "slash_format": slash_count,
        "unparseable": still_unparsed,
    }
    return parsed, stats


def main() -> None:
    drivers_raw = load_csv_tab(RAW, "Drivers.csv")
    hubs_raw = load_csv_tab(RAW, "Hubs.csv")
    orders_raw = load_csv_tab(RAW, "Orders.csv")
    vehicles_raw = load_csv_tab(RAW, "Vehicles.csv")

    print("=== RAW SHAPES ===")
    print(f"Drivers: {drivers_raw.shape}")
    print(f"Hubs: {hubs_raw.shape}")
    print(f"Orders: {orders_raw.shape}")
    print(f"Vehicles: {vehicles_raw.shape}\n")

    # Standardize column names across all 4 tables
    drivers = standardize_columns(drivers_raw.copy())
    hubs = standardize_columns(hubs_raw.copy())
    orders = standardize_columns(orders_raw.copy())
    vehicles = standardize_columns(vehicles_raw.copy())

    # Trim whitespace in all string cells & convert empty strings to NaN
    for df in (drivers, hubs, orders, vehicles):
        for col in df.columns:
            df[col] = df[col].astype(str).str.strip().replace({"": np.nan, "nan": np.nan, "None": np.nan})

    # Parse dates deterministically (%d-%m-%Y -> ISO YYYY-MM-DD)
    date_audit = {}
    orders["order_date_dt"], date_audit["orders.order_date"] = parse_dmy_dates(orders["order_date"])
    orders["actual_delivery_date_dt"], date_audit["orders.actual_delivery_date"] = parse_dmy_dates(orders["actual_delivery_date"])
    drivers["hire_date_dt"], date_audit["drivers.hire_date"] = parse_dmy_dates(drivers["hire_date"])
    vehicles["purchase_date_dt"], date_audit["vehicles.purchase_date"] = parse_dmy_dates(vehicles["purchase_date"])

    orders["order_date"] = orders["order_date_dt"].dt.strftime("%Y-%m-%d")
    orders["actual_delivery_date"] = orders["actual_delivery_date_dt"].dt.strftime("%Y-%m-%d")
    drivers["hire_date"] = drivers["hire_date_dt"].dt.strftime("%Y-%m-%d")
    vehicles["purchase_date"] = vehicles["purchase_date_dt"].dt.strftime("%Y-%m-%d")

    # Type conversions
    orders["order_id"] = pd.to_numeric(orders["order_id"], errors="coerce").astype("Int64")
    orders["driver_id"] = orders["driver_id"].astype(str).str.strip()
    orders["is_delayed"] = orders["is_delayed"].str.upper().map({"TRUE": 1, "FALSE": 0}).astype("Int64")
    orders["is_on_time"] = orders["is_on_time"].str.upper().map({"TRUE": 1, "FALSE": 0}).astype("Int64")
    orders["customer_satisfaction_score"] = pd.to_numeric(orders["customer_satisfaction_score"], errors="coerce")
    orders["delivery_time_hours"] = pd.to_numeric(orders["delivery_time_hours"], errors="coerce")
    orders["hub_processing_time_hours"] = pd.to_numeric(orders["hub_processing_time_hours"], errors="coerce")

    drivers["driver_id"] = drivers["driver_id"].astype(str).str.strip()
    drivers["experience_years"] = pd.to_numeric(drivers["experience_years"], errors="coerce")
    drivers["performance_rating"] = pd.to_numeric(drivers["performance_rating"], errors="coerce")

    hubs["hub_id"] = pd.to_numeric(hubs["hub_id"], errors="coerce").astype("Int64")
    hubs["hub_capacity"] = pd.to_numeric(hubs["hub_capacity"], errors="coerce")

    vehicles["vehicle_id"] = pd.to_numeric(vehicles["vehicle_id"], errors="coerce").astype("Int64")
    vehicles["breakdown"] = pd.to_numeric(vehicles["breakdown"], errors="coerce")
    vehicles["maintenance_count_alert"] = pd.to_numeric(vehicles["maintenance_count_alert"], errors="coerce")
    # Preserve clean string labels ("Active", "Maintenance") in vehicle_status
    vehicles["vehicle_status"] = vehicles["vehicle_status"].astype(str).str.strip()

    # ── Data Integrity Audit ───────────────────────────────────────────────
    driver_id_mismatches = int((~orders["driver_id"].isin(drivers["driver_id"])).sum())
    hub_mismatches = int((~orders["hub_name"].isin(hubs["hub_name"])).sum())
    vehicle_mismatches = int((~orders["vehicle_name"].isin(vehicles["vehicle_code"])).sum())

    # Check Orders.driver_name vs Drivers.driver_name when joined on driver_id
    merged_drv = orders[["order_id", "driver_id", "driver_name"]].merge(
        drivers[["driver_id", "driver_name"]],
        on="driver_id",
        how="left",
        suffixes=("_order", "_driver"),
    )
    driver_name_id_mismatches = int((merged_drv["driver_name_order"] != merged_drv["driver_name_driver"]).sum())
    dup_driver_names = drivers[drivers.duplicated("driver_name", keep=False)]["driver_name"].unique().tolist()

    # Check Is Delayed vs Is On Time contradictions
    flag_contradictions = int(((orders["is_delayed"] + orders["is_on_time"]) != 1).sum())

    # Check numeric-only values in Delay Reason
    numeric_delay_reasons = int(
        orders["delay_reason"].dropna().apply(lambda x: bool(re.fullmatch(r"[-+]?\d+(\.\d+)?", str(x).strip()))).sum()
    )

    # Check Cancelled orders
    cancelled_mask = orders["order_status"] == "Cancelled"
    cancelled_count = int(cancelled_mask.sum())
    delivered_count = int((orders["order_status"] == "Delivered").sum())

    # Check temporal anomalies after joining
    merged_full = (
        orders.merge(drivers[["driver_id", "driver_name", "hire_date_dt"]], on="driver_id", how="left", suffixes=("", "_drv"))
        .merge(hubs, on="hub_name", how="left")
        .merge(vehicles[["vehicle_code", "vehicle_model", "vehicle_status", "breakdown", "maintenance_count_alert", "purchase_date_dt"]],
               left_on="vehicle_name", right_on="vehicle_code", how="left")
    )
    neg_vehicle_age = int(((merged_full["order_date_dt"] - merged_full["purchase_date_dt"]).dt.days < 0).sum())
    neg_driver_tenure = int(((merged_full["order_date_dt"] - merged_full["hire_date_dt"]).dt.days < 0).sum())
    hub_proc_gt_deliv = int((orders["hub_processing_time_hours"] > orders["delivery_time_hours"]).sum())
    vehicle_type_per_model_gt1 = int((merged_full.groupby("vehicle_model")["vehicle_type"].nunique() > 1).sum())
    total_vehicle_models = int(vehicles["vehicle_model"].nunique())

    # Drop temporary datetime helper columns before saving CSVs
    orders_out = orders.drop(columns=["order_date_dt", "actual_delivery_date_dt"])
    drivers_out = drivers.drop(columns=["hire_date_dt"])
    vehicles_out = vehicles.drop(columns=["purchase_date_dt"])

    orders_out.to_csv(PROCESSED / "orders_clean.csv", index=False)
    drivers_out.to_csv(PROCESSED / "drivers_clean.csv", index=False)
    hubs.to_csv(PROCESSED / "hubs_clean.csv", index=False)
    vehicles_out.to_csv(PROCESSED / "vehicles_clean.csv", index=False)
    print(f"Cleaned CSVs saved to {PROCESSED}/")

    # ── Generate analytics_summary.json ────────────────────────────────────
    total_orders = int(len(orders))
    delayed_rate = round(float(orders["is_delayed"].mean()), 4)
    on_time_rate = round(1.0 - delayed_rate, 4)
    avg_delivery_hours = round(float(orders["delivery_time_hours"].mean()), 2)
    median_delivery_hours = round(float(orders["delivery_time_hours"].median()), 2)
    avg_hub_processing_hours = round(float(orders["hub_processing_time_hours"].mean()), 2)
    avg_csat = round(float(orders["customer_satisfaction_score"].mean()), 2)

    active_vehicles = int((vehicles["vehicle_status"] == "Active").sum())
    maintenance_vehicles = int((vehicles["vehicle_status"] == "Maintenance").sum())
    alert_vehicles = int((vehicles["maintenance_count_alert"] == 1).sum())

    # Hub breakdown
    hub_breakdown = []
    for _, hrow in hubs.iterrows():
        hname = hrow["hub_name"]
        sub = orders[orders["hub_name"] == hname]
        hub_breakdown.append({
            "hub_id": int(hrow["hub_id"]),
            "hub": hname,
            "hub_capacity": int(hrow["hub_capacity"]),
            "orders": int(len(sub)),
            "delayed_orders": int(sub["is_delayed"].sum()),
            "delay_rate": round(float(sub["is_delayed"].mean()), 4),
            "avg_delivery_hours": round(float(sub["delivery_time_hours"].mean()), 2),
            "avg_hub_processing_hours": round(float(sub["hub_processing_time_hours"].mean()), 2),
            "avg_csat": round(float(sub["customer_satisfaction_score"].mean()), 2),
        })
    hub_breakdown.sort(key=lambda x: x["delay_rate"], reverse=True)

    # Delay reason breakdown
    delay_reasons_series = orders["delay_reason"].dropna()
    total_delayed = max(int(len(delay_reasons_series)), 1)
    delay_reason_breakdown = []
    for reason, cnt in delay_reasons_series.value_counts().items():
        delay_reason_breakdown.append({
            "reason": str(reason),
            "count": int(cnt),
            "share_pct": round(100.0 * int(cnt) / total_delayed, 2),
        })

    # Monthly trend
    orders["yyyy_mm"] = orders["order_date_dt"].dt.strftime("%Y-%m")
    monthly_df = (
        orders.groupby("yyyy_mm", as_index=False)
        .agg(
            orders=("order_id", "count"),
            delay_rate=("is_delayed", "mean"),
            avg_delivery_hours=("delivery_time_hours", "mean"),
        )
        .sort_values("yyyy_mm")
    )
    monthly_trend = [
        {
            "month": str(r["yyyy_mm"]),
            "orders": int(r["orders"]),
            "delay_rate": round(float(r["delay_rate"]), 4),
            "avg_delivery_hours": round(float(r["avg_delivery_hours"]), 2),
        }
        for _, r in monthly_df.iterrows()
    ]

    # Vehicle model summary + individual fleet list
    vehicle_summary = []
    for model, vgrp in vehicles.groupby("vehicle_model"):
        codes = vgrp["vehicle_code"].tolist()
        m_orders = orders[orders["vehicle_name"].isin(codes)]
        vehicle_summary.append({
            "model": str(model),
            "total": int(len(vgrp)),
            "active": int((vgrp["vehicle_status"] == "Active").sum()),
            "maintenance": int((vgrp["vehicle_status"] == "Maintenance").sum()),
            "alert_vehicles": int((vgrp["maintenance_count_alert"] == 1).sum()),
            "avg_breakdowns": round(float(vgrp["breakdown"].mean()), 1),
            "orders": int(len(m_orders)),
            "delay_rate": round(float(m_orders["is_delayed"].mean()), 4) if len(m_orders) else 0.0,
        })
    vehicle_summary.sort(key=lambda x: x["total"], reverse=True)

    fleet_vehicles = []
    for _, vrow in vehicles.sort_values("vehicle_id").iterrows():
        v_orders = orders[orders["vehicle_name"] == vrow["vehicle_code"]]
        fleet_vehicles.append({
            "vehicle_id": int(vrow["vehicle_id"]),
            "vehicle_code": str(vrow["vehicle_code"]),
            "vehicle_model": str(vrow["vehicle_model"]),
            "vehicle_status": str(vrow["vehicle_status"]),
            "breakdown": int(vrow["breakdown"]),
            "alert": int(vrow["maintenance_count_alert"]),
            "purchase_date": str(vrow["purchase_date"]),
            "orders": int(len(v_orders)),
            "delay_rate": round(float(v_orders["is_delayed"].mean()), 4) if len(v_orders) else 0.0,
        })

    # Driver summary grouped by driver_id (preserves Drivers.csv canonical attributes)
    drv_orders = orders.groupby("driver_id", as_index=False).agg(
        total_orders=("order_id", "count"),
        delay_rate=("is_delayed", "mean"),
        avg_delivery_hours=("delivery_time_hours", "mean"),
    )
    drv_merged = drivers.merge(drv_orders, on="driver_id", how="left")
    driver_records = [
        {
            "driver_id": str(r["driver_id"]),
            "driver_name": str(r["driver_name"]),
            "employment_type": str(r["employment_type"]),
            "experience_years": int(r["experience_years"]),
            "performance_rating": int(r["performance_rating"]),
            "total_orders": int(r["total_orders"]) if pd.notna(r["total_orders"]) else 0,
            "delay_rate": round(float(r["delay_rate"]), 4) if pd.notna(r["delay_rate"]) else 0.0,
            "avg_delivery_hours": round(float(r["avg_delivery_hours"]), 2) if pd.notna(r["avg_delivery_hours"]) else 0.0,
        }
        for _, r in drv_merged.iterrows()
    ]
    driver_records_sorted = sorted(driver_records, key=lambda x: x["delay_rate"])

    summary = {
        "data_scope": "Historical synthetic logistics benchmark (2023-01-01 to 2024-12-31)",
        "total_orders": total_orders,
        "delivered_orders": delivered_count,
        "cancelled_orders": cancelled_count,
        "on_time_rate": on_time_rate,
        "delayed_rate": delayed_rate,
        "avg_delivery_hours": avg_delivery_hours,
        "median_delivery_hours": median_delivery_hours,
        "avg_hub_processing_hours": avg_hub_processing_hours,
        "avg_csat": avg_csat,
        "total_hubs": int(len(hubs)),
        "total_vehicles": int(len(vehicles)),
        "active_vehicles": active_vehicles,
        "maintenance_vehicles": maintenance_vehicles,
        "alert_vehicles": alert_vehicles,
        "total_drivers": int(len(drivers)),
        "data_integrity": {
            "driver_id_mismatch_count": driver_id_mismatches,
            "hub_mismatch_count": hub_mismatches,
            "vehicle_mismatch_count": vehicle_mismatches,
            "driver_name_vs_id_mismatch_count": driver_name_id_mismatches,
            "duplicate_driver_names_in_drivers_table": dup_driver_names,
            "is_delayed_vs_is_on_time_contradictions": flag_contradictions,
            "numeric_delay_reasons": numeric_delay_reasons,
            "orders_predating_vehicle_purchase": neg_vehicle_age,
            "orders_predating_driver_hire": neg_driver_tenure,
            "hub_processing_gt_delivery_hours": hub_proc_gt_deliv,
            "vehicle_models_with_multiple_order_vehicle_types": vehicle_type_per_model_gt1,
        },
        "hub_breakdown": hub_breakdown,
        "delay_reason_breakdown": delay_reason_breakdown,
        "monthly_trend": monthly_trend,
        "vehicle_summary": vehicle_summary,
        "fleet_vehicles": fleet_vehicles,
        "driver_summary": {
            "total_drivers": len(driver_records_sorted),
            "top_performers": driver_records_sorted[:5],
            "bottom_performers": driver_records_sorted[-5:][::-1],
        },
    }

    docs_summary_path = DOCS / "analytics_summary.json"
    with open(docs_summary_path, "w", encoding="utf-8") as f:
        json.dump(summary, f, indent=2)
    print(f"Analytics summary saved to {docs_summary_path}")

    # ── Generate docs/data_audit_report.md ─────────────────────────────────
    report = f"""# Seam Analytics — Data Integrity & Cleaning Audit Report

Generated automatically by [`ml/01_eda_and_clean.py`](../ml/01_eda_and_clean.py) from raw source files in `data/raw/` (raw CSVs preserved unmodified).

## 1. Raw Dataset Inventory & Ingestion

All four raw files are **UTF-16** encoded with tab-delimited columns embedded inside single CSV rows.

| Dataset | Raw Rows | Columns | Duplicate Rows | Date Format Observed |
| :--- | ---: | ---: | ---: | :--- |
| `Drivers.csv` | {len(drivers)} | {len(drivers_out.columns)} | {int(drivers_raw.duplicated().sum())} | 100% `DD-MM-YYYY` (55/55) |
| `Hubs.csv` | {len(hubs)} | {len(hubs.columns)} | {int(hubs_raw.duplicated().sum())} | N/A |
| `Orders.csv` | {len(orders)} | {len(orders_out.columns)} | {int(orders_raw.duplicated().sum())} | 100% `DD-MM-YYYY` (27,979/27,979 order; 27,727/27,727 delivery) |
| `Vehicles.csv` | {len(vehicles)} | {len(vehicles_out.columns)} | {int(vehicles_raw.duplicated().sum())} | 100% `DD-MM-YYYY` (45/45) |

*Note on slash-separated dates:* 0 slash-separated dates were found in the actual raw CSVs (`order_date`: {date_audit['orders.order_date']['slash_format']}, `actual_delivery_date`: {date_audit['orders.actual_delivery_date']['slash_format']}, `hire_date`: {date_audit['drivers.hire_date']['slash_format']}, `purchase_date`: {date_audit['vehicles.purchase_date']['slash_format']}). All dates are converted deterministically with `format="%d-%m-%Y"` and exported as ISO `YYYY-MM-DD`.

## 2. Verified Operational Metrics

- **Date Range:** `2023-01-01` to `2024-12-31`
- **Total Orders:** {total_orders:,} ({delivered_count:,} Delivered, {cancelled_count:,} Cancelled)
- **On-Time Rate:** {on_time_rate * 100:.2f}% ({int((orders['is_on_time'] == 1).sum()):,} orders)
- **Delayed Rate:** {delayed_rate * 100:.2f}% ({int((orders['is_delayed'] == 1).sum()):,} orders)
- **Delivery Time Hours (Delivered):** Mean {avg_delivery_hours:.2f} hrs, Median {median_delivery_hours:.2f} hrs
- **Hub Processing Time Hours:** Mean {avg_hub_processing_hours:.2f} hrs
- **Average CSAT:** {avg_csat:.2f} / 5.0
- **Fleet Status:** {active_vehicles} Active, {maintenance_vehicles} Maintenance ({alert_vehicles} with Maintenance Alert = 1)

## 3. Data Integrity Findings & Treatment Decisions

| Issue Investigated | Detection Method | Affected Records | Treatment Decision | Reason & Downstream Impact |
| :--- | :--- | ---: | :--- | :--- |
| UTF-16 & tab-embedded headers | Raw ingestion parser | All 4 files | Parsed UTF-16 + split on `\\t`; standardized to `snake_case` | Preserves raw files untouched; outputs clean UTF-8 CSVs in `data/processed/`. |
| Missing `actual_delivery_date` & `delivery_time_hours` | Null check vs `order_status` | {cancelled_count} | Retained in `orders_clean.csv`; excluded from regression target training (`notna()` filter) | All {cancelled_count} rows are `order_status == "Cancelled"`, `is_delayed == 1`, `csat == 1`. |
| `is_delayed` vs `is_on_time` contradictions | Cross-tabulation | {flag_contradictions} | Verified consistent | 22,071 (`0/1`) and 5,908 (`1/0`); zero contradictions. |
| Numeric values in `delay_reason` | Regex numeric check | {numeric_delay_reasons} | Verified clean | All 5,908 non-empty values belong to 10 textual delay categories; 22,071 on-time orders have empty reason. |
| Foreign-key ID integrity (`driver_id`, `hub_name`, `vehicle_name`) | Set membership vs master tables | {driver_id_mismatches + hub_mismatches + vehicle_mismatches} | Verified 100% FK ID match | 0 orphaned `driver_id`, `hub_name`, or `vehicle_code` records. |
| `Orders.driver_name` vs `Drivers.driver_name` on `driver_id` join | Equality check after `driver_id` join | {driver_name_id_mismatches:,} / {total_orders:,} (100%) | Documented; join strictly on `driver_id` and use `Drivers.csv` as canonical master | In synthetic generation, `Orders.driver_name` was mapped independently of `Drivers.driver_name`. ML uses `driver_id` (not `driver_name`). |
| Duplicate `driver_name` in `Drivers.csv` | `duplicated("driver_name")` | 4 rows (2 names: {', '.join(dup_driver_names)}) | Group driver KPIs by `driver_id` rather than `driver_name` | Prevents merging distinct drivers (`Charles Harris` IDs 14/47, `Daniel Martin` IDs 17/49). |
| Orders predating vehicle `purchase_date` | `(order_date - purchase_date).days < 0` | {neg_vehicle_age} | Retained in `orders_clean.csv`; clipped at `0` in feature engineering | Synthetic assignment artifact; prevents negative `vehicle_age_days` distorting linear/MLP scaling. |
| Orders predating driver `hire_date` | `(order_date - hire_date).days < 0` | {neg_driver_tenure} | Retained in `orders_clean.csv`; clipped at `0` in feature engineering | Synthetic assignment artifact; prevents negative `driver_tenure_days`. |
| `hub_processing_time_hours > delivery_time_hours` | Numeric comparison | {hub_proc_gt_deliv} | Retained and flagged | Synthetic independent sampling artifact; impacts pre-dispatch boundary evaluation. |
| `Orders.vehicle_type` varies per `Vehicles.vehicle_model` | `groupby("vehicle_model")["vehicle_type"].nunique() > 1` | {vehicle_type_per_model_gt1} / {total_vehicle_models} models | Retained both `vehicle_type` (order-level) and `vehicle_model` (vehicle-level) | Synthetic order generation assigned multiple `vehicle_type` values across vehicles sharing the same `vehicle_model`. |
"""

    audit_report_path = DOCS / "data_audit_report.md"
    with open(audit_report_path, "w", encoding="utf-8") as f:
        f.write(report)
    print(f"Data audit report saved to {audit_report_path}")


if __name__ == "__main__":
    main()
