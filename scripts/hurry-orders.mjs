// `npm run orders:hurry`: for trying the shop out. Deliveries and returns take working days, like
// in a real shop (lib/courier.ts); this makes the ones still under way happen sooner, so a whole
// order, return and refund can be followed in minutes: every step that hasn't happened yet comes
// as many times sooner as DELIVERY_SPEEDUP says (1800 unless .env.local sets another: two days
// become about two minutes). Finished ones are left as they are.

import pg from "pg";

try {
  process.loadEnvFile(".env.local");
} catch {
  // no .env.local: DATABASE_URL must already be set
}
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set. Copy .env.example to .env.local.");

const speed = Math.max(1, Number(process.env.DELIVERY_SPEEDUP) || 1800);
const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
try {
  await client.query("BEGIN");
  // Each step keeps its place in the trip, measured from the payment, only shorter. A step already
  // passed can't move into the future, so the trip only ever gets further along.
  const deliveries = await client.query(
    `UPDATE shipment_events e
        SET happens_at = least(e.happens_at, o.paid_at + (e.happens_at - o.paid_at) / $1::float8)
       FROM shipments s JOIN orders o ON o.id = s.order_id
      WHERE e.shipment_id = s.id AND o.paid_at IS NOT NULL
        AND EXISTS (SELECT 1 FROM shipment_events d WHERE d.shipment_id = s.id AND d.type = 'delivered' AND d.happens_at > now())`,
    [speed],
  );
  const returns = await client.query(
    `UPDATE returns
        SET dropped_off_at = least(dropped_off_at, created_at + (dropped_off_at - created_at) / $1::float8),
            received_at = least(received_at, created_at + (received_at - created_at) / $1::float8),
            refund_due_at = least(refund_due_at, created_at + (refund_due_at - created_at) / $1::float8)
      WHERE refunded_at IS NULL AND refund_due_at > now()`,
    [speed],
  );
  await client.query("COMMIT");
  console.log(`Replanned at ${speed}× speed: ${deliveries.rowCount} delivery steps, ${returns.rowCount} returns.`);
} catch (error) {
  await client.query("ROLLBACK").catch(() => {});
  throw error;
} finally {
  await client.end();
}
