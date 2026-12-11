import type { ShipmentEventType } from "@/db/schema";
import { progressFor } from "@/lib/courier";

// Where an order stands, in one short label, wherever orders are listed (the account page, the
// guest's orders page). Returns are part of the order: an order with a return on its way says so,
// and one whose books came back says how much was refunded, instead of a plain "Delivered".

// How an order's returns stand, counted by the database (see listOrders in lib/orders.ts).
export type ReturnSummary = {
  count: number;
  open: number; // started, refund not paid yet
  problem: number; // the refund failed
  refundedCents: number;
  returnedQuantity: number; // copies sent back, over all returns
};

export type StatusTone = "ok" | "warn" | "sale" | "plain";

export function orderStatus(order: { latestEvent: ShipmentEventType | null; itemCount: number; returns: ReturnSummary | null }): {
  label: string;
  tone: StatusTone;
} {
  const returns = order.returns;
  if (returns && returns.count > 0) {
    if (returns.problem > 0) return { label: "Refund problem", tone: "sale" };
    if (returns.open > 0) return { label: "Return in progress", tone: "warn" };
    if (returns.returnedQuantity >= order.itemCount) return { label: "Refunded", tone: "plain" };
    return { label: "Partly refunded", tone: "plain" };
  }
  const progress = progressFor(order.latestEvent);
  return { label: progress.label, tone: progress.step === 4 ? "ok" : "plain" };
}

export const TONE_CLASS: Record<StatusTone, string> = {
  ok: "tag tag-ok",
  warn: "tag tag-warn",
  sale: "tag tag-sale",
  plain: "tag",
};
