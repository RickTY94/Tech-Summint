-- Which subscribers on outage node NODE-OHIO-14 have highest churn risk
-- and what retention offer should we make them?

SELECT
    s.subscriber_id,
    s.plan_type,
    s.tenure_months,
    s.monthly_arpu_usd,
    s.service_node_id,
    s.churn_risk_score,
    s.risk_band,
    s.clv_at_risk_usd,
    r.offer_type,
    r.offer_value_usd,
    r.status AS action_status,
    r.resolution_summary
FROM public.subscribers s
LEFT JOIN public.retention_actions r ON s.subscriber_id = r.subscriber_id
WHERE s.service_node_id = 'NODE-OHIO-14'
  AND s.risk_band = 'critical'
ORDER BY s.clv_at_risk_usd DESC;