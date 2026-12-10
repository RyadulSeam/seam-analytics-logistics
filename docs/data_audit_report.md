# Seam Analytics — Data Integrity & Cleaning Audit Report

Generated automatically by [`ml/01_eda_and_clean.py`](../ml/01_eda_and_clean.py) from raw source files in `data/raw/` (raw CSVs preserved unmodified).

## 1. Raw Dataset Inventory & Ingestion

All four raw files are **UTF-16** encoded with tab-delimited columns embedded inside single CSV rows.

| Dataset | Raw Rows | Columns | Duplicate Rows | Date Format Observed |
| :--- | ---: | ---: | ---: | :--- |
| `Drivers.csv` | 55 | 6 | 0 | 100% `DD-MM-YYYY` (55/55) |
| `Hubs.csv` | 6 | 3 | 0 | N/A |
| `Orders.csv` | 27979 | 15 | 0 | 100% `DD-MM-YYYY` (27,979/27,979 order; 27,727/27,727 delivery) |
| `Vehicles.csv` | 45 | 7 | 0 | 100% `DD-MM-YYYY` (45/45) |

*Note on slash-separated dates:* 0 slash-separated dates were found in the actual raw CSVs (`order_date`: 0, `actual_delivery_date`: 0, `hire_date`: 0, `purchase_date`: 0). All dates are converted deterministically with `format="%d-%m-%Y"` and exported as ISO `YYYY-MM-DD`.

## 2. Verified Operational Metrics

- **Date Range:** `2023-01-01` to `2024-12-31`
- **Total Orders:** 27,979 (27,727 Delivered, 252 Cancelled)
- **On-Time Rate:** 78.88% (22,071 orders)
- **Delayed Rate:** 21.12% (5,908 orders)
- **Delivery Time Hours (Delivered):** Mean 35.78 hrs, Median 33.06 hrs
- **Hub Processing Time Hours:** Mean 1.97 hrs
- **Average CSAT:** 4.17 / 5.0
- **Fleet Status:** 33 Active, 12 Maintenance (12 with Maintenance Alert = 1)

## 3. Data Integrity Findings & Treatment Decisions

| Issue Investigated | Detection Method | Affected Records | Treatment Decision | Reason & Downstream Impact |
| :--- | :--- | ---: | :--- | :--- |
| UTF-16 & tab-embedded headers | Raw ingestion parser | All 4 files | Parsed UTF-16 + split on `\t`; standardized to `snake_case` | Preserves raw files untouched; outputs clean UTF-8 CSVs in `data/processed/`. |
| Missing `actual_delivery_date` & `delivery_time_hours` | Null check vs `order_status` | 252 | Retained in `orders_clean.csv`; excluded from regression target training (`notna()` filter) | All 252 rows are `order_status == "Cancelled"`, `is_delayed == 1`, `csat == 1`. |
| `is_delayed` vs `is_on_time` contradictions | Cross-tabulation | 0 | Verified consistent | 22,071 (`0/1`) and 5,908 (`1/0`); zero contradictions. |
| Numeric values in `delay_reason` | Regex numeric check | 0 | Verified clean | All 5,908 non-empty values belong to 10 textual delay categories; 22,071 on-time orders have empty reason. |
| Foreign-key ID integrity (`driver_id`, `hub_name`, `vehicle_name`) | Set membership vs master tables | 0 | Verified 100% FK ID match | 0 orphaned `driver_id`, `hub_name`, or `vehicle_code` records. |
| `Orders.driver_name` vs `Drivers.driver_name` on `driver_id` join | Equality check after `driver_id` join | 27,979 / 27,979 (100%) | Documented; join strictly on `driver_id` and use `Drivers.csv` as canonical master | In synthetic generation, `Orders.driver_name` was mapped independently of `Drivers.driver_name`. ML uses `driver_id` (not `driver_name`). |
| Duplicate `driver_name` in `Drivers.csv` | `duplicated("driver_name")` | 4 rows (2 names: Charles Harris, Daniel Martin) | Group driver KPIs by `driver_id` rather than `driver_name` | Prevents merging distinct drivers (`Charles Harris` IDs 14/47, `Daniel Martin` IDs 17/49). |
| Orders predating vehicle `purchase_date` | `(order_date - purchase_date).days < 0` | 782 | Retained in `orders_clean.csv`; clipped at `0` in feature engineering | Synthetic assignment artifact; prevents negative `vehicle_age_days` distorting linear/MLP scaling. |
| Orders predating driver `hire_date` | `(order_date - hire_date).days < 0` | 1193 | Retained in `orders_clean.csv`; clipped at `0` in feature engineering | Synthetic assignment artifact; prevents negative `driver_tenure_days`. |
| `hub_processing_time_hours > delivery_time_hours` | Numeric comparison | 66 | Retained and flagged | Synthetic independent sampling artifact; impacts pre-dispatch boundary evaluation. |
| `Orders.vehicle_type` varies per `Vehicles.vehicle_model` | `groupby("vehicle_model")["vehicle_type"].nunique() > 1` | 6 / 9 models | Retained both `vehicle_type` (order-level) and `vehicle_model` (vehicle-level) | Synthetic order generation assigned multiple `vehicle_type` values across vehicles sharing the same `vehicle_model`. |
