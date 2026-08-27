/**
 * Streamline Telco subscriber + care-action queries.
 *
 * Query helpers called by the agent tools in server/agent/caredesk.ts.
 * Uses Drizzle ORM against the Lakebase `app` schema.
 */

import { eq, desc } from 'drizzle-orm';
import type { AppDb } from '../index.js';
import {
  openAtrisk,
  subscriberPosition,
  retentionRecommendations,
  careActions,
} from '../schema.js';
import type { AuditEntry } from '../schema.js';

// ── Types ────────────────────────────────────────────────────────────────

export type AtriskSubscriber = typeof openAtrisk.$inferSelect;
export type SubscriberRow = typeof subscriberPosition.$inferSelect;
export type RetentionRecommendation = typeof retentionRecommendations.$inferSelect;
export type OfferType = 'bill_credit' | 'plan_upgrade_discount' | 'device_upgrade';

// ── Build 2: Read helpers ────────────────────────────────────────────────

/** Read an at-risk subscriber by subscriber_id from app.open_atrisk. */
export async function getAtriskSubscriber(
  db: AppDb,
  subscriberId: string,
): Promise<AtriskSubscriber | null> {
  const rows = await db
    .select()
    .from(openAtrisk)
    .where(eq(openAtrisk.subscriberId, subscriberId))
    .limit(1);
  return rows[0] ?? null;
}

/** Return the worst at-risk subscriber by CLV at risk. */
export async function worstAtriskSubscriber(
  db: AppDb,
): Promise<AtriskSubscriber | null> {
  const rows = await db
    .select()
    .from(openAtrisk)
    .orderBy(desc(openAtrisk.clvAtRiskUsd))
    .limit(1);
  return rows[0] ?? null;
}

/** Read the live subscriber position (risk, reason, tickets, geo, CLV). */
export async function getSubscriberPosition(
  db: AppDb,
  subscriberId: string,
): Promise<SubscriberRow | null> {
  const rows = await db
    .select()
    .from(subscriberPosition)
    .where(eq(subscriberPosition.subscriberId, subscriberId))
    .limit(1);
  return rows[0] ?? null;
}

/** Read the ML model's retention recommendation for a subscriber. */
export async function getRecommendation(
  db: AppDb,
  subscriberId: string,
): Promise<RetentionRecommendation | null> {
  const rows = await db
    .select()
    .from(retentionRecommendations)
    .where(eq(retentionRecommendations.subscriberId, subscriberId))
    .limit(1);
  return rows[0] ?? null;
}

/** Placeholder for Lakebase Search over subscriber service history. */
export const searchHistory = async () => {
  throw new Error('Not implemented — Build 2 Assist task (Lakebase Search)');
};

// ── Build 3: Write helper ────────────────────────────────────────────────

/** Record an approved retention action to app.care_actions (transactional). */
export async function recordRetentionAction(
  db: AppDb,
  args: {
    subscriberId: string;
    offerType: OfferType;
    offerId: string | null;
    draftedSummary: string;
    predictedRetainedClvUsd: number | null;
    userEmail: string;
  },
): Promise<{ actionId: string }> {
  const now = new Date().toISOString();
  const auditEntry: AuditEntry = {
    at: now,
    by: args.userEmail,
    action: 'approved',
    notes: 'Retention action recorded',
    tool: 'execute_retention_action',
  };

  const result = await db
    .insert(careActions)
    .values({
      subscriberId: args.subscriberId,
      offerType: args.offerType,
      offerId: args.offerId,
      draftedSummary: args.draftedSummary,
      predictedRetainedClvUsd: args.predictedRetainedClvUsd,
      status: 'approved',
      approvedBy: args.userEmail,
      auditTrail: [auditEntry],
      decidedAt: new Date(),
    })
    .returning({ id: careActions.id });

  return { actionId: result[0]!.id };
}
