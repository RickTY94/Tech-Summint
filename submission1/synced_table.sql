-- Query against the synced Unity Catalog table (gold_subscriber_position)
-- Source: serverless_sandbox_kkoexu_catalog.telco.gold_subscriber_position
-- Synced to Lakebase: public.subscribers

SELECT
    subscriber_id,
    plan_type,
    tenure_months,
    monthly_arpu_usd,
    service_node_id,
    churn_risk_score,
    risk_band,
    clv_at_risk_usd,
    service_summary
FROM public.subscribers
WHERE risk_band = 'critical'
ORDER BY clv_at_risk_usd DESC
LIMIT 10;