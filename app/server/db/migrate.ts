import { sql } from 'drizzle-orm';
import type { AppDb } from './index.js';

/**
 * Idempotent DDL migration — runs on every boot.
 *
 * Uses `IF NOT EXISTS` / `ADD COLUMN IF NOT EXISTS` throughout so the app can
 * redeploy (or evolve its schema) without crashing on already-existing objects.
 * Drizzle's file-based migrator is NOT used: it generates a fresh migration
 * file with a random hash on each build, which causes `42P06` (duplicate
 * schema) on the second deploy because the meta-table has the OLD hash.
 *
 * Schema evolution: to add a column, append an ALTER TABLE … ADD COLUMN IF NOT
 * EXISTS statement at the bottom of the relevant section. Existing deployments
 * pick up the new column; fresh deployments get it in the CREATE TABLE.
 */
export async function runMigrations(db: AppDb): Promise<void> {
  // ── Schema ───────────────────────────────────────────────────────────
  await db.execute(sql`CREATE SCHEMA IF NOT EXISTS app`);

  // ── Chat state ──────────────────────────────────────────────────────
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS app.conversations (
      id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_email    TEXT NOT NULL,
      title         TEXT NOT NULL,
      kind          TEXT NOT NULL DEFAULT 'default',
      created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);
  await db.execute(sql`CREATE INDEX IF NOT EXISTS conversations_user_idx    ON app.conversations (user_email, updated_at)`);
  await db.execute(sql`CREATE INDEX IF NOT EXISTS conversations_kind_idx    ON app.conversations (user_email, kind)`);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS app.messages (
      id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      conversation_id  UUID NOT NULL REFERENCES app.conversations(id) ON DELETE CASCADE,
      role             TEXT NOT NULL,
      content          TEXT NOT NULL,
      position         INTEGER NOT NULL,
      trace_id         TEXT,
      thinking         JSONB NOT NULL DEFAULT '[]'::jsonb,
      error            TEXT,
      canceled         BOOLEAN NOT NULL DEFAULT false,
      created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);
  await db.execute(sql`CREATE UNIQUE INDEX IF NOT EXISTS messages_convo_pos_uq ON app.messages (conversation_id, position)`);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS app.feedback (
      id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      message_id            UUID NOT NULL REFERENCES app.messages(id) ON DELETE CASCADE,
      user_email            TEXT NOT NULL,
      value                 TEXT NOT NULL,
      rationale             TEXT,
      trace_id              TEXT,
      mlflow_assessment_id  TEXT,
      created_at            TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);
  await db.execute(sql`CREATE INDEX IF NOT EXISTS feedback_message_idx ON app.feedback (message_id)`);

  // ── Synced read-only mirrors ────────────────────────────────────────
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS app.subscriber_position (
      id                 TEXT PRIMARY KEY,
      subscriber_id      TEXT NOT NULL,
      plan_type          TEXT,
      tenure_months      INTEGER,
      monthly_arpu_usd   DOUBLE PRECISION,
      service_node_id    TEXT,
      home_metro         TEXT,
      sub_lat            DOUBLE PRECISION,
      sub_lng            DOUBLE PRECISION,
      service_summary    TEXT,
      churn_risk_score   DOUBLE PRECISION,
      churn_reason       TEXT,
      open_ticket_count  INTEGER,
      has_open_outage    BOOLEAN,
      has_open_billing   BOOLEAN,
      churn_signal_score DOUBLE PRECISION,
      clv_at_risk_usd    DOUBLE PRECISION,
      risk_band          TEXT NOT NULL DEFAULT 'healthy'
    )
  `);
  await db.execute(sql`CREATE INDEX IF NOT EXISTS position_subscriber_idx ON app.subscriber_position (subscriber_id)`);
  await db.execute(sql`CREATE INDEX IF NOT EXISTS position_risk_band_idx  ON app.subscriber_position (risk_band)`);
  await db.execute(sql`CREATE INDEX IF NOT EXISTS position_node_idx       ON app.subscriber_position (service_node_id)`);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS app.open_atrisk (
      id                 TEXT PRIMARY KEY,
      subscriber_id      TEXT NOT NULL,
      plan_type          TEXT,
      tenure_months      INTEGER,
      monthly_arpu_usd   DOUBLE PRECISION,
      home_metro         TEXT,
      sub_lat            DOUBLE PRECISION,
      sub_lng            DOUBLE PRECISION,
      churn_risk_score   DOUBLE PRECISION,
      churn_reason       TEXT,
      has_open_outage    BOOLEAN,
      has_open_billing   BOOLEAN,
      clv_at_risk_usd    DOUBLE PRECISION,
      candidate_offer_id TEXT
    )
  `);
  await db.execute(sql`CREATE INDEX IF NOT EXISTS atrisk_subscriber_idx ON app.open_atrisk (subscriber_id)`);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS app.retention_recommendations (
      id                          TEXT PRIMARY KEY,
      subscriber_id               TEXT NOT NULL,
      recommended_offer           TEXT,
      predicted_retained_clv_usd  DOUBLE PRECISION,
      predicted_net_value_usd     DOUBLE PRECISION,
      offer_ranking               JSONB NOT NULL DEFAULT '[]'::jsonb,
      scored_at                   TIMESTAMPTZ
    )
  `);
  await db.execute(sql`CREATE INDEX IF NOT EXISTS recommendations_subscriber_idx ON app.retention_recommendations (subscriber_id)`);

  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS app.offers (
      id          TEXT PRIMARY KEY,
      offer_id    TEXT NOT NULL,
      offer_name  TEXT,
      offer_type  TEXT,
      value_usd   DOUBLE PRECISION,
      segment     TEXT,
      description TEXT,
      is_active   BOOLEAN
    )
  `);
  await db.execute(sql`CREATE INDEX IF NOT EXISTS offers_type_idx ON app.offers (offer_type)`);

  // ── Writable operational table ──────────────────────────────────────
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS app.care_actions (
      id                          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      subscriber_id               TEXT NOT NULL,
      offer_type                  TEXT NOT NULL,
      offer_id                    TEXT,
      drafted_summary             TEXT,
      predicted_retained_clv_usd  DOUBLE PRECISION,
      status                      TEXT NOT NULL DEFAULT 'approved',
      approved_by                 TEXT,
      audit_trail                 JSONB NOT NULL DEFAULT '[]'::jsonb,
      created_at                  TIMESTAMPTZ NOT NULL DEFAULT now(),
      decided_at                  TIMESTAMPTZ
    )
  `);
  await db.execute(sql`CREATE INDEX IF NOT EXISTS care_actions_subscriber_idx ON app.care_actions (subscriber_id)`);
  await db.execute(sql`CREATE INDEX IF NOT EXISTS care_actions_created_idx    ON app.care_actions (created_at)`);

  // ── Schema-evolution additions (append new ALTER TABLE here) ────────
  // Example: await db.execute(sql`ALTER TABLE app.care_actions ADD COLUMN IF NOT EXISTS foo TEXT`);
}
