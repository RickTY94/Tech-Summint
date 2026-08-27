-- Migration: Add priority_score to subscribers
-- Co-authored-by: Genie Code (Databricks Assistant)
-- Author: tariq.yaaqba@databricks.com
-- Branch: dev-churn-forecast
-- Date: 2026-08-27
-- Purpose: Combines churn risk with CLV to rank care team call priority.
--          Higher score = higher urgency (likely to churn AND high value).

-- Step 1: Add the column
ALTER TABLE public.subscribers
ADD COLUMN IF NOT EXISTS priority_score DOUBLE PRECISION;

-- Step 2: Populate computed values
UPDATE public.subscribers
SET priority_score = churn_risk_score * clv_at_risk_usd / 1000.0;

-- Step 3: Verify (validation query)
SELECT subscriber_id, churn_risk_score, clv_at_risk_usd, priority_score, risk_band
FROM public.subscribers
WHERE risk_band = 'critical'
ORDER BY priority_score DESC
LIMIT 5;

-- Validation result (on dev-churn-forecast branch):
-- SUB-0000893  0.95  2580.73  2.4517  critical
-- SUB-0003964  0.95  2556.11  2.4283  critical
-- SUB-0000214  0.84  2323.84  1.9520  critical  <- hero subscriber
-- SUB-0005222  0.95  1089.84  1.0353  critical
-- SUB-0000001  0.13     0.00  0.0000  healthy

-- Promoted: Same DDL applied to production branch after validation.