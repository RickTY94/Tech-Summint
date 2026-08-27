-- Layer 1: Visualize — ranked at-risk care queue
-- Lakebase VIEW: app.v_care_queue
-- Joins subscriber_position (synced mirror) with care_actions (writable)
-- to produce a live ranked queue that updates as agents approve offers.

CREATE OR REPLACE VIEW app.v_care_queue AS
SELECT
  sp.subscriber_id,
  sp.plan_type,
  sp.tenure_months,
  sp.monthly_arpu_usd,
  sp.home_metro,
  sp.service_node_id,
  sp.sub_lat,
  sp.sub_lng,
  sp.churn_risk_score,
  sp.churn_reason,
  sp.open_ticket_count,
  sp.has_open_outage,
  sp.has_open_billing,
  sp.clv_at_risk_usd,
  sp.risk_band,
  -- Live action status: 'open' if no care action yet, else latest status
  COALESCE(ca.status, 'open')   AS action_status,
  ca.action_type                AS applied_offer,
  ca.notes                      AS drafted_summary,
  ca.created_at                 AS action_at,
  ca.approved_by
FROM app.subscriber_position sp
LEFT JOIN LATERAL (
  SELECT *
  FROM   app.care_actions
  WHERE  subscriber_id = sp.subscriber_id
  ORDER  BY created_at DESC
  LIMIT  1
) ca ON true
WHERE sp.risk_band IN ('critical', 'elevated')
ORDER BY sp.churn_risk_score DESC, sp.clv_at_risk_usd DESC;

-- Sample query (top 10 from the queue)
SELECT subscriber_id, churn_risk_score, clv_at_risk_usd, risk_band,
       churn_reason, plan_type, home_metro, action_status, applied_offer
FROM   app.v_care_queue
LIMIT  10;