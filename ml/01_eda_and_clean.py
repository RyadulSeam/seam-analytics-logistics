"""Phase 1: Data Audit, Cleaning & Analytics Summary for Seam Analytics.

Reads raw CSVs from data/raw/, audits them, cleans column names to snake_case,
saves cleaned files to data/processed/, and generates an analytics summary JSON.
Handles tab-separated headers embedded in single CSV columns.
"""

import json
from pathlib import Path
import pandas as pd
import numpy as np

BASE = Path(__file__).resolve().parent.parent
RAW = BASE / "data" / "raw"
PROCESSED = BASE / "data" / "processed"
DOCS = BASE / "docs"

for d in [PROCESSED, DOCS]:
    d.mkdir(parents=True, exist_ok=True)


def load_csv_tab(path, filename):
    """Load a tab-separated CSV with multi-row headers."""
    df = pd.read_csv(RAW / filename, encoding="utf-16", dtype=str, header=None)
    first_cell = str(df.iloc[0, 0])
    if "\t" in first_cell:
        headers = first_cell.split("\t")
        data_rows = []
        for i in range(1, len(df)):
            row_val = str(df.iloc[i, 0])
            if "\t" in row_val:
                data_rows.append(row_val.split("\t"))
            else:
                data_rows.append([row_val])
        n_cols = len(headers)
        data_df = pd.DataFrame(data_rows, columns=headers + [f"col_{i}" for i in range(n_cols, max(len(r) for r in data_rows))])
        data_df = data_df.iloc[:, :n_cols]
    else:
        data_df = df.iloc[1:].copy()
        if data_df.shape[1] > 0:
            data_df.columns = df.iloc[0]
            data_df = data_df.iloc[1:]
    return data_df


# ── Load CSVs ──────────────────────────────────────────────────────────────
drivers = load_csv_tab(RAW, "Drivers.csv")
hubs = load_csv_tab(RAW, "Hubs.csv")
orders = load_csv_tab(RAW, "Orders.csv")
vehicles = load_csv_tab(RAW, "Vehicles.csv")

print("=== RAW SHAPES ===")
print(f"Drivers: {drivers.shape}")
print(f"Hubs: {hubs.shape}")
print(f"Orders: {orders.shape}")
print(f"Vehicles: {vehicles.shape}\n")

# Show column names before standardization
print(f"Drivers columns: {list(drivers.columns)}")
print(f"Hubs columns: {list(hubs.columns)}")
print(f"Orders columns: {list(orders.columns)}")
print(f"Vehicles columns: {list(vehicles.columns)}\n")


# ── Basic audit ────────────────────────────────────────────────────────────
def audit(df, name):
    print(f"=== {name} ===")
    print(f"  Shape: {df.shape}")
    print(f"  Columns: {list(df.columns)}")
    nulls = df.isnull().sum()
    null_cols = nulls[nulls > 0]
    if len(null_cols) > 0:
        print(f"  Nulls per column:\n{null_cols}")
    else:
        print(f"  Nulls: None")
    print(f"  Duplicates: {df.duplicated().sum()}")
    print()


audit(drivers, "DRIVERS")
audit(hubs, "HUBS")
audit(orders, "ORDERS")
audit(vehicles, "VEHICLES")


# ── Date parsing ────────────────────────────────────────────────────────────
print("=== DATE PARSE AUDIT ===")
for col in orders.columns:
    if any(kw in col.lower() for kw in ["date", "delivered", "created", "order"]):
        print(f"Orders column '{col}':")
        parsed = pd.to_datetime(orders[col], dayfirst=False, errors="coerce")
        unparsed = parsed.isna().sum()
        pct = 100 * unparsed / len(orders) if len(orders) > 0 else 0
        print(f"  Unparseable dates: {unparsed}/{len(orders)} ({pct:.1f}%)")
        if unparsed < len(orders):
            sample = parsed.dropna().head(3).tolist()
            print(f"  Sample parsed: {sample}")
        print()

for col in drivers.columns:
    if "date" in col.lower():
        print(f"Drivers column '{col}':")
        parsed = pd.to_datetime(drivers[col], dayfirst=False, errors="coerce")
        unparsed = parsed.isna().sum()
        pct = 100 * unparsed / len(drivers) if len(drivers) > 0 else 0
        print(f"  Unparseable dates: {unparsed}/{len(drivers)} ({pct:.1f}%)")
        print()

for col in vehicles.columns:
    if "date" in col.lower():
        print(f"Vehicles column '{col}':")
        parsed = pd.to_datetime(vehicles[col], dayfirst=False, errors="coerce")
        unparsed = parsed.isna().sum()
        pct = 100 * unparsed / len(vehicles) if len(vehicles) > 0 else 0
        print(f"  Unparseable dates: {unparsed}/{len(vehicles)} ({pct:.1f}%)")
        print()

for col in hubs.columns:
    if "date" in col.lower():
        print(f"Hubs column '{col}':")
        parsed = pd.to_datetime(hubs[col], dayfirst=False, errors="coerce")
        unparsed = parsed.isna().sum()
        pct = 100 * unparsed / len(hubs) if len(hubs) > 0 else 0
        print(f"  Unparseable dates: {unparsed}/{len(hubs)} ({pct:.1f}%)")
        print()


# ── Referential Integrity ──────────────────────────────────────────────────
print("=== REFERENTIAL INTEGRITY ===")
print(f"Orders columns: {list(orders.columns)}")
print(f"Drivers columns: {list(drivers.columns)}")
print(f"Hubs columns: {list(hubs.columns)}")
print(f"Vehicles columns: {list(vehicles.columns)}\n")

# Orders.Driver ID vs Drivers.DriverID
if "Driver ID" in orders.columns and "DriverID" in drivers.columns:
    odriver = orders["Driver ID"].dropna()
    ddriver = drivers["DriverID"].dropna()
    matched_drivers = odriver.isin(ddriver)
    driver_mismatch_count = (~matched_drivers).sum()
    driver_mismatch_pct = 100 * driver_mismatch_count / len(orders) if len(orders) > 0 else 0
    print(f"Orders.Driver ID matches Drivers.DriverID: {int(matched_drivers.sum())}/{len(orders)} "
          f"({100 - driver_mismatch_pct:.1f}% match, {driver_mismatch_pct:.1f}% mismatch)")
    print(f"  Mismatch count/percentage: {driver_mismatch_count} ({driver_mismatch_pct:.1f}%)")
else:
    print("Could not check Driver ID referential integrity - columns missing")

# Orders.Hub Name vs Hubs.HubName
if "Hub Name" in orders.columns and "HubName" in hubs.columns:
    ohub = orders["Hub Name"].dropna()
    dhub = hubs["HubName"].dropna()
    matched_hubs = ohub.isin(dhub)
    hub_mismatch_count = (~matched_hubs).sum()
    hub_mismatch_pct = 100 * hub_mismatch_count / len(orders) if len(orders) > 0 else 0
    print(f"\nOrders.Hub Name matches Hubs.HubName: {int(matched_hubs.sum())}/{len(orders)} "
          f"({100 - hub_mismatch_pct:.1f}% match, {hub_mismatch_pct:.1f}% mismatch)")
    print(f"  Mismatch count/percentage: {hub_mismatch_count} ({hub_mismatch_pct:.1f}%)")
else:
    print("\nCould not check Hub referential integrity - columns missing")

# Orders.Vehicle Name vs Vehicles.Vehicle Code
if "Vehicle Name" in orders.columns and "Vehicle Code" in vehicles.columns:
    oveh = orders["Vehicle Name"].dropna()
    dveh = vehicles["Vehicle Code"].dropna()
    matched_veh = oveh.isin(dveh)
    veh_mismatch_count = (~matched_veh).sum()
    veh_mismatch_pct = 100 * veh_mismatch_count / len(orders) if len(orders) > 0 else 0
    print(f"\nOrders.Vehicle Name matches Vehicles.Vehicle Code: {int(matched_veh.sum())}/{len(orders)} "
          f"({100 - veh_mismatch_pct:.1f}% match, {veh_mismatch_pct:.1f}% mismatch)")
    print(f"  Mismatch count/percentage: {veh_mismatch_count} ({veh_mismatch_pct:.1f}%)")
else:
    print("\nCould not check Vehicle referential integrity - columns missing")


# ── Target distributions ────────────────────────────────────────────────────
print("=== TARGET DISTRIBUTIONS ===")
if "Is Delayed" in orders.columns:
    print(f"Is Delayed:\n{orders['Is Delayed'].value_counts()}")
if "Order Status" in orders.columns:
    print(f"\nOrder Status:\n{orders['Order Status'].value_counts()}")
if "Delay Reason" in orders.columns:
    print(f"\nDelay Reason:\n{orders['Delay Reason'].value_counts()}")
if "Delivery Time Hours" in orders.columns:
    deliv_hours = pd.to_numeric(orders["Delivery Time Hours"], errors="coerce")
    print(f"\nDelivery Time Hours:\n{deliv_hours.describe()}")
    print(f"  Mean: {deliv_hours.mean():.2f}")
    print(f"  Median: {deliv_hours.median():.2f}")
if "Customer Satisfaction Score" in orders.columns:
    csat = pd.to_numeric(orders["Customer Satisfaction Score"], errors="coerce")
    print(f"\nCustomer Satisfaction Score:\n{csat.describe()}")
    print(f"  Mean: {csat.mean():.2f}")

if "Alert" in vehicles.columns:
    print(f"\nVehicles.Alert:\n{vehicles['Alert'].value_counts()}")


# ── Standardize column names to snake_case ──────────────────────────────────
def standardize_columns(df, name):
    """Standardize to snake_case, handle duplicates, document anomalies."""
    new_cols = {}
    seen = {}
    for c in df.columns:
        standardized = c.strip().lower()
        standardized = standardized.replace(" ", "_")
        standardized = "".join(ch if ch.isalnum() or ch == "_" else "_" for ch in standardized)
        standardized = standardized.lstrip("_")
        if standardized in seen:
            seen[standardized] += 1
            standardized = f"{standardized}_{seen[standardized]}"
        else:
            seen[standardized] = 0
        new_cols[c] = standardized
    df.rename(columns=new_cols, inplace=True)
    print(f"  {name} columns standardized: {list(df.columns)}")
    return df


drivers = standardize_columns(drivers, "drivers")
hubs = standardize_columns(hubs, "hubs")
orders = standardize_columns(orders, "orders")
vehicles = standardize_columns(vehicles, "vehicles")


# ── Convert key columns to numeric for reliable computing ───────────────────
# Map "FALSE"/"TRUE" string values to 0/1 before numeric conversion
if "is_delayed" in orders.columns:
    orders["is_delayed"] = orders["is_delayed"].replace({"FALSE": 0, "TRUE": 1})
    orders["is_delayed"] = pd.to_numeric(orders["is_delayed"], errors="coerce")

if "delivery_time_hours" in orders.columns:
    orders["delivery_time_hours"] = pd.to_numeric(orders["delivery_time_hours"], errors="coerce")

if "customer_satisfaction_score" in orders.columns:
    orders["customer_satisfaction_score"] = pd.to_numeric(orders["customer_satisfaction_score"], errors="coerce")

if "vehicle_status" in vehicles.columns:
    # Map string status values to numeric codes
    vehicles["vehicle_status"] = vehicles["vehicle_status"].replace({"Active": 1, "Maintenance": 2, "Delayed": 3, "Alert": 4})
    vehicles["vehicle_status"] = pd.to_numeric(vehicles["vehicle_status"], errors="coerce")

if "maintenance_count_alert" in vehicles.columns:
    vehicles["maintenance_count_alert"] = pd.to_numeric(vehicles["maintenance_count_alert"], errors="coerce")


# ── Save cleaned CSVs ───────────────────────────────────────────────────────
orders.to_csv(PROCESSED / "orders_clean.csv", index=False)
drivers.to_csv(PROCESSED / "drivers_clean.csv", index=False)
hubs.to_csv(PROCESSED / "hubs_clean.csv", index=False)
vehicles.to_csv(PROCESSED / "vehicles_clean.csv", index=False)
print(f"\nCleaned CSVs saved to {PROCESSED}/")


# ── Generate analytics_summary.json ────────────────────────────────────────
def safe_float(s):
    try:
        return float(s)
    except:
        return None


# Ensure key columns are numeric before computing rates
orders["is_delayed"] = pd.to_numeric(orders["is_delayed"], errors="coerce")
orders["delivery_time_hours"] = pd.to_numeric(orders["delivery_time_hours"], errors="coerce")
orders["customer_satisfaction_score"] = pd.to_numeric(orders["customer_satisfaction_score"], errors="coerce")

total_orders = len(orders)
delayed_rate = round(float(orders["is_delayed"].mean()), 4) if "is_delayed" in orders.columns and orders["is_delayed"].notna().any() else None
on_time_rate = round(1 - delayed_rate, 4) if delayed_rate is not None else None
avg_delivery_hours = round(float(orders["delivery_time_hours"].mean()), 2) if "delivery_time_hours" in orders.columns and orders["delivery_time_hours"].notna().any() else None
avg_csat = round(float(orders["customer_satisfaction_score"].mean()), 2) if "customer_satisfaction_score" in orders.columns and orders["customer_satisfaction_score"].notna().any() else None

# Compute vehicle status counts based on numeric codes after mapping
if "vehicle_status" in vehicles.columns:
    active_vehicles = int((vehicles["vehicle_status"] == 1).sum())
    maintenance_vehicles = int((vehicles["vehicle_status"] == 2).sum())
else:
    active_vehicles = 0
    maintenance_vehicles = 0

# Alert vehicles count: maintenance_count_alert == 1 indicates an alert
alert_vehicles = int((vehicles["maintenance_count_alert"] == 1).sum()) if "maintenance_count_alert" in vehicles.columns else 0

summary = {
    "total_orders": total_orders,
    "on_time_rate": on_time_rate,
    "delayed_rate": delayed_rate,
    "avg_delivery_hours": avg_delivery_hours,
    "avg_hub_processing_hours": None,
    "avg_csat": avg_csat,
    "active_vehicles": active_vehicles,
    "maintenance_vehicles": maintenance_vehicles,
    "alert_vehicles": alert_vehicles,
    "driver_delay_mismatch_count": int(driver_mismatch_count) if "Driver ID" in orders.columns and "DriverID" in drivers.columns else 0,
    "driver_delay_mismatch_pct": round(driver_mismatch_pct, 2) if "Driver ID" in orders.columns and "DriverID" in drivers.columns else None,
    "hub_mismatch_count": int(hub_mismatch_count) if "Hub Name" in orders.columns and "HubName" in hubs.columns else 0,
    "hub_mismatch_pct": round(hub_mismatch_pct, 2) if "Hub Name" in orders.columns and "HubName" in hubs.columns else None,
    "vehicle_mismatch_count": int(veh_mismatch_count) if "Vehicle Name" in orders.columns and "Vehicle Code" in vehicles.columns else 0,
    "vehicle_mismatch_pct": round(veh_mismatch_pct, 2) if "Vehicle Name" in orders.columns and "Vehicle Code" in vehicles.columns else None,
}


# Breakdown by Hub
if "Hub Name" in orders.columns and "is_delayed" in orders.columns:
    hub_stats = []
    for hub in orders["Hub Name"].unique():
        hub_orders = orders[orders["Hub Name"] == hub]
        hub_delay_rate = hub_orders["is_delayed"].mean() if "is_delayed" in hub_orders.columns else 0
        avg_del = hub_orders["delivery_time_hours"].mean() if "delivery_time_hours" in hub_orders.columns else 0
        hub_stats.append({
            "hub": str(hub),
            "orders": int(len(hub_orders)),
            "delay_rate": round(float(hub_delay_rate), 4),
            "avg_delivery_hours": round(float(avg_del), 2)
        })
    summary["hub_breakdown"] = hub_stats


# Breakdown by Delay Reason
if "Delay Reason" in orders.columns and "is_delayed" in orders.columns:
    delay_reasons = []
    for reason in orders["Delay Reason"].dropna().unique():
        count = int((orders["Delay Reason"] == reason).sum())
        delay_rate = round(float(orders.loc[orders["Delay Reason"] == reason, "is_delayed"].mean()), 4) if "is_delayed" in orders.columns else 0
        delay_reasons.append({"reason": str(reason), "count": count, "delay_rate": delay_rate})
    summary["delay_reason_breakdown"] = delay_reasons


# Monthly trend
if "Order Date" in orders.columns or "order_date" in orders.columns:
    date_col = "order_date" if "order_date" in orders.columns else "Order Date"
    try:
        orders_copy = orders.copy()
        orders_copy["parsed_date"] = pd.to_datetime(orders_copy[date_col], errors="coerce")
        orders_copy["YYYY-MM"] = orders_copy["parsed_date"].dt.strftime("%Y-%m")
        monthly = (
            orders_copy.groupby("YYYY-MM")
            .agg(
                orders=("Order ID", "count"),
                delay_rate=("is_delayed", "mean"),
                avg_delivery_hours=("delivery_time_hours", "mean"),
            )
            .reset_index()
            .sort_values("YYYY-MM")
            .to_dict(orient="records")
        )
        for m in monthly:
            m["delay_rate"] = round(float(m["delay_rate"]), 4) if pd.notna(m.get("delay_rate")) else None
            m["avg_delivery_hours"] = round(float(m["avg_delivery_hours"]), 2) if pd.notna(m.get("avg_delivery_hours")) else None
        summary["monthly_trend"] = monthly
    except Exception as e:
        print(f"Monthly trend error: {e}")


# Vehicle summary
vehicle_summary = []
if "Vehicle Model" in vehicles.columns and "vehicle_status" in vehicles.columns:
    for model in vehicles["Vehicle Model"].unique():
        model_vehicles = vehicles[vehicles["Vehicle Model"] == model]
        status_counts = model_vehicles["vehicle_status"].value_counts().to_dict()
        alert_count = int(model_vehicles["maintenance_count_alert"].value_counts().get(True, 0)) if "maintenance_count_alert" in model_vehicles.columns else 0
        vehicle_summary.append({
            "model": str(model),
            "status": {str(k): int(v) for k, v in status_counts.items()},
            "alert_vehicles": alert_count,
            "total": int(len(model_vehicles)),
        })
summary["vehicle_summary"] = vehicle_summary


# Driver summary
driver_summary = []
if "Driver Name" in drivers.columns and "is_delayed" in orders.columns and "driver_id" in orders.columns:
    try:
        merged = orders.merge(drivers, left_on="driver_id", right_on="driverid", how="left")
        for driver_name in merged["Driver Name"].dropna().unique():
            d = merged[merged["Driver Name"] == driver_name]
            delay_rate = float(d["is_delayed"].mean()) if "is_delayed" in d.columns else 0
            avg_del = float(d["delivery_time_hours"].mean()) if "delivery_time_hours" in d.columns else 0
            driver_summary.append({
                "driver": str(driver_name),
                "total_orders": int(len(d)),
                "delay_rate": round(delay_rate, 4),
                "avg_delivery_hours": round(avg_del, 2),
            })
        driver_summary.sort(key=lambda x: x["delay_rate"])
        summary["driver_summary"] = {
            "bottom_performers": driver_summary[:3],
            "top_performers": driver_summary[-3:],
            "all": driver_summary,
        }
    except Exception as e:
        print(f"Driver summary error: {e}")


DOCS_PATH = DOCS / "analytics_summary.json"
with open(DOCS_PATH, "w") as f:
    json.dump(summary, f, indent=2)

print(f"\nAnalytics summary saved to {DOCS_PATH}")
print("\n=== Phase 1 Complete ===")