import { and, eq, gt, isNull, lte } from "drizzle-orm";
import { db } from "@/db";
import { orders, shipmentEvents, shipments } from "@/db/schema";
import { orderDeliveredEmail } from "@/emails/delivered";
import { sendEmail } from "@/lib/email";
import { getOrderDetails } from "@/lib/orders";

// The "your order was delivered" email. A parcel's whole trip is planned when the order is paid
// (lib/courier.ts), so nothing actually happens at the moment it arrives. Instead the shop's clock
// (lib/clock.ts) calls this every few seconds, and each order whose parcel has arrived since then
// gets its email, once.

// After a failed send (mail server down, say), when to try that order again: 1 minute later, then
// 2, 4… up to an hour. Kept in memory: a restart simply tries again straight away.
const retries = new Map<string, { failures: number; next: number }>();

export async function sendDeliveredEmails(siteUrl: string): Promise<void> {
  const now = new Date();
  const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60_000); // older than that: too late to be news
  const due = await db
    .select({ id: orders.id, deliveredAt: shipmentEvents.happensAt })
    .from(orders)
    .innerJoin(shipments, eq(shipments.orderId, orders.id))
    .innerJoin(shipmentEvents, and(eq(shipmentEvents.shipmentId, shipments.id), eq(shipmentEvents.type, "delivered")))
    .where(and(isNull(orders.deliveredEmailAt), lte(shipmentEvents.happensAt, now), gt(shipmentEvents.happensAt, weekAgo)))
    .limit(20);

  for (const { id, deliveredAt } of due) {
    if ((retries.get(id)?.next ?? 0) > Date.now()) continue;

    // Claim the order first, so two servers (or two ticks) can never send the same email twice.
    const [claimed] = await db
      .update(orders)
      .set({ deliveredEmailAt: new Date() })
      .where(and(eq(orders.id, id), isNull(orders.deliveredEmailAt)))
      .returning({ id: orders.id });
    if (!claimed) continue;

    try {
      const order = await getOrderDetails(id);
      if (order?.email) await sendEmail({ to: order.email, ...orderDeliveredEmail(order, deliveredAt, siteUrl) });
      retries.delete(id);
    } catch (error) {
      // Release the claim, so a later tick tries again.
      await db.update(orders).set({ deliveredEmailAt: null }).where(eq(orders.id, id));
      const failures = (retries.get(id)?.failures ?? 0) + 1;
      retries.set(id, { failures, next: Date.now() + Math.min(60_000 * 2 ** (failures - 1), 60 * 60_000) });
      console.error(`Could not send the "delivered" email for order ${id}:`, error);
    }
  }
}
