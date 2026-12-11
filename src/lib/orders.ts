import { and, asc, desc, eq, getTableColumns, inArray, isNull, lt, or, type SQL, sql } from "drizzle-orm";
import { after } from "next/server";
import { db } from "@/db";
import { books, cartItems, checkouts, orderItems, orders, type ShipmentEventType, shipmentEvents, shipments } from "@/db/schema";
import { orderConfirmationEmail } from "@/emails/order-confirmation";
import { rememberAddress } from "@/lib/addresses";
import { CARRIER_NAME, planShipment } from "@/lib/courier";
import type { ReturnSummary } from "@/lib/order-status";
import { sendEmail } from "@/lib/email";
import { getStripe } from "@/lib/stripe";

// An order exists only once it has been paid.
//
// Pressing "Pay" at the checkout does NOT create an order. It saves a "checkout": a snapshot of
// what the buyer was about to pay for (books, prices, address, delivery), and opens Stripe's
// payment page for exactly that. Then one of two things happens:
//   - Stripe confirms the payment → fulfillCheckout() turns the snapshot into an order;
//   - the buyer leaves or the payment page expires → the snapshot is thrown away, and the cart is
//     exactly as they left it, because nothing ever touched it.

// The short number people see and quote: the first 8 characters of the order's ID.
export function orderNumber(orderId: string): string {
  return orderId.slice(0, 8).toUpperCase();
}

// Called by the webhook AND by the thank-you page. Whichever arrives first does the work;
// the second call finds the snapshot gone and changes nothing (and sends no second email).
export async function fulfillCheckout(sessionId: string): Promise<void> {
  // Always ask Stripe directly. Never trust payment information that came through a browser.
  const session = await getStripe().checkout.sessions.retrieve(sessionId);
  if (session.mode !== "payment") return; // e.g. the "add a card" page: no order involved
  if (session.payment_status === "unpaid") return; // not paid (yet), nothing to do

  const checkoutId = session.metadata?.checkoutId;
  if (!checkoutId) return;

  const paymentIntentId = typeof session.payment_intent === "string" ? session.payment_intent : (session.payment_intent?.id ?? null);
  const paidAt = new Date();

  // The transaction returns the new order's id only if THIS call is the one that created it.
  const newOrderId = await db.transaction(async (tx) => {
    // Deleting the snapshot is what makes repeats harmless: only the first call gets the row back.
    // A second call running at the same moment waits here, then finds nothing to delete.
    const [checkout] = await tx
      .delete(checkouts)
      .where(and(eq(checkouts.id, checkoutId), eq(checkouts.stripeSessionId, session.id)))
      .returning();
    if (!checkout) return null; // already turned into an order earlier

    // The order takes over the snapshot's ID, so the number the buyer saw stays the same.
    await tx.insert(orders).values({
      id: checkout.id,
      cartId: checkout.cartId,
      userId: checkout.userId,
      currency: checkout.currency,
      subtotalCents: checkout.subtotalCents,
      shippingCents: checkout.shippingCents,
      totalCents: session.amount_total ?? checkout.totalCents, // what Stripe actually charged
      shippingMethod: checkout.shippingMethod,
      email: checkout.email,
      shippingName: checkout.shippingName,
      shippingPhone: checkout.shippingPhone,
      shippingAddress: checkout.shippingAddress,
      timeZone: checkout.timeZone,
      stripeSessionId: session.id,
      stripePaymentIntentId: paymentIntentId,
      paidAt,
    });
    await tx.insert(orderItems).values(checkout.lines.map((line) => ({ orderId: checkout.id, ...line })));

    // Take the copies off the shelf. The rows are locked first, so two orders for the last copy
    // are handled one after the other, each seeing the stock the other one left.
    const bookIds = checkout.lines.map((line) => line.bookId);
    const shelf = await tx.select({ id: books.id, availability: books.availability, stock: books.stock }).from(books).where(inArray(books.id, bookIds)).for("update");
    const onShelf = new Map(shelf.map((book) => [book.id, book]));
    // If any book has to come from the publisher first, the whole parcel waits for it.
    const waitsForSupplier = checkout.lines.some((line) => {
      const book = onShelf.get(line.bookId);
      return !book || book.availability !== "in_stock" || book.stock < line.quantity;
    });
    for (const line of checkout.lines) {
      // Selling the last copy turns "in stock" into "ordered on request" instead of showing zero.
      await tx.execute(sql`
        update books set
          availability = case when availability = 'in_stock' and stock <= ${line.quantity} then 'supplier' else availability end,
          stock = greatest(stock - ${line.quantity}, 0)
        where id = ${line.bookId}`);
    }

    // Hand the parcel to the delivery service: plan every step of the trip to the buyer's door.
    const plan = planShipment(checkout.shippingAddress, paidAt, checkout.shippingMethod, waitsForSupplier);
    const [shipment] = await tx
      .insert(shipments)
      .values({ orderId: checkout.id, carrier: CARRIER_NAME, trackingNumber: plan.trackingNumber })
      .returning({ id: shipments.id });
    await tx.insert(shipmentEvents).values(
      plan.events.map((event) => ({
        shipmentId: shipment.id,
        type: event.type,
        description: event.description,
        locationName: event.place.name,
        lat: event.place.lat,
        lng: event.place.lng,
        happensAt: event.happensAt,
      })),
    );

    // Signed-in customer: keep the address they used, so next time it's already in their address book.
    // It runs in a "savepoint" (a transaction inside the transaction): if saving the address fails,
    // only that part is undone. A bad address must never undo recording a real payment.
    const userId = checkout.userId;
    if (userId) {
      await tx
        .transaction((savepoint) => rememberAddress(savepoint, userId, checkout.shippingName, checkout.shippingAddress, checkout.shippingPhone))
        .catch((error) => console.error("Could not save the order's address:", error));
    }

    // Take the books that were just bought out of the cart. Anything added since stays there.
    if (checkout.cartId) {
      await tx.delete(cartItems).where(and(eq(cartItems.cartId, checkout.cartId), inArray(cartItems.bookId, bookIds)));
    }

    return checkout.id;
  });

  if (!newOrderId) {
    // Normally this just means the other caller (webhook or thank-you page) got here first.
    // If there is no order either, a payment arrived that we have no record of: that must never
    // pass silently, because someone paid and has to be refunded by hand.
    const [existing] = await db.select({ id: orders.id }).from(orders).where(eq(orders.stripeSessionId, session.id));
    if (!existing) console.error(`PAID WITHOUT AN ORDER: Stripe session ${session.id} is paid, but checkout ${checkoutId} no longer exists. Refund it in the Stripe dashboard.`);
    return;
  }

  // Email the buyer. after() runs this once the response has been sent, so neither Stripe (waiting
  // on the webhook) nor the buyer (waiting on the thank-you page) waits for the mail server.
  // It sits outside the transaction on purpose: the email only goes out once the order is saved,
  // and a mail server that's down can't undo a payment that already happened.
  after(async () => {
    try {
      await sendOrderConfirmation(newOrderId);
    } catch (error) {
      console.error(`Could not send the confirmation email for order ${newOrderId}:`, error);
    }
  });
}

async function sendOrderConfirmation(orderId: string): Promise<void> {
  const order = await getOrderDetails(orderId);
  if (!order?.email) return;

  const siteUrl = process.env.SITE_URL;
  if (!siteUrl) throw new Error("SITE_URL is not set, so the email can't link back to the shop.");

  await sendEmail({ to: order.email, ...orderConfirmationEmail(order, siteUrl) });
}

// The buyer never paid and Stripe closed the payment page: forget the snapshot.
export async function expireCheckout(sessionId: string): Promise<void> {
  await db.delete(checkouts).where(eq(checkouts.stripeSessionId, sessionId));
}

// Before a new payment page is opened for a cart, close the ones opened for it earlier, so a
// forgotten browser tab can't pay for an older version of the same cart a second time.
// Returns "paid" in the rare case one of them turns out to have been paid a moment ago.
export async function retireOpenCheckouts(cartId: string): Promise<"clear" | "paid"> {
  const open = await db.select({ id: checkouts.id, stripeSessionId: checkouts.stripeSessionId }).from(checkouts).where(eq(checkouts.cartId, cartId));
  let outcome: "clear" | "paid" = "clear";

  for (const checkout of open) {
    if (!checkout.stripeSessionId) {
      // Never reached Stripe (the request was interrupted): nothing can be paid, just remove it.
      await db.delete(checkouts).where(eq(checkouts.id, checkout.id));
      continue;
    }
    try {
      await getStripe().checkout.sessions.expire(checkout.stripeSessionId);
      await db.delete(checkouts).where(eq(checkouts.id, checkout.id));
    } catch {
      // Stripe refuses to expire a page that is already finished. Find out which way it finished.
      try {
        const session = await getStripe().checkout.sessions.retrieve(checkout.stripeSessionId);
        if (session.status === "complete") {
          await fulfillCheckout(session.id);
          outcome = "paid";
        } else if (session.status === "expired") {
          await db.delete(checkouts).where(eq(checkouts.id, checkout.id));
        }
        // Still open and Stripe unreachable: keep the snapshot. If that page does get paid, the
        // order can still be created from it; if not, it is cleaned up below once it's too old.
      } catch (error) {
        console.error(`Could not close payment page ${checkout.stripeSessionId}:`, error);
      }
    }
  }

  // Payment pages live for one hour, so a snapshot older than three can never be paid any more.
  await db.delete(checkouts).where(lt(checkouts.createdAt, sql`now() - interval '3 hours'`));
  return outcome;
}

// The payment page this session id belongs to is still waiting (or was abandoned): used by the
// thank-you page to tell "not paid yet" apart from "no such payment".
export async function findOpenCheckout(sessionId: string) {
  const [checkout] = await db.select({ id: checkouts.id }).from(checkouts).where(eq(checkouts.stripeSessionId, sessionId));
  return checkout ?? null;
}

export async function getOrderBySessionId(sessionId: string) {
  const [order] = await db.select({ id: orders.id }).from(orders).where(eq(orders.stripeSessionId, sessionId));
  return order ? getOrderDetails(order.id) : null;
}

// Everything the order page needs: the order, its books (with their covers, when the book is still
// in the catalogue), the parcel and every step of its trip.
export async function getOrderDetails(orderId: string) {
  const [order] = await db.select().from(orders).where(eq(orders.id, orderId));
  if (!order) return null;

  const [items, [shipment]] = await Promise.all([
    db
      .select({ ...getTableColumns(orderItems), slug: books.slug, authors: books.authors, coverUrl: books.coverUrl, isbn: books.isbn })
      .from(orderItems)
      .leftJoin(books, eq(books.id, orderItems.bookId))
      .where(eq(orderItems.orderId, order.id))
      .orderBy(asc(orderItems.title)),
    db.select().from(shipments).where(eq(shipments.orderId, order.id)),
  ]);
  const events = shipment
    ? await db.select().from(shipmentEvents).where(eq(shipmentEvents.shipmentId, shipment.id)).orderBy(asc(shipmentEvents.happensAt))
    : [];

  return { ...order, items, shipment: shipment ?? null, events };
}

export type OrderDetails = NonNullable<Awaited<ReturnType<typeof getOrderDetails>>>;

// A signed-in customer's orders: the ones placed while signed in, plus the ones placed as a guest
// with the same email. Safe because nobody can sign in before proving they own that email.
export async function listOrdersForUser(user: { id: string; email: string; emailVerified: boolean }) {
  const placedSignedIn = eq(orders.userId, user.id);
  const placedAsGuest = and(isNull(orders.userId), sql`lower(${orders.email}) = lower(${user.email})`);
  return listOrders(user.emailVerified ? or(placedSignedIn, placedAsGuest)! : placedSignedIn);
}

// Without an account: the orders placed from this browser (they share the cart cookie).
export async function listOrdersForCart(cartId: string) {
  return listOrders(eq(orders.cartId, cartId));
}

// The orders matching `which`, newest first, each with the latest step its parcel has reached, when
// it arrives, up to three covers, and how its returns stand.
async function listOrders(which: SQL) {
  // Two small subqueries in plain SQL. The table aliases (e, s, oi) keep every column name
  // unambiguous; "orders"."id" refers to the order in the row being listed.
  const latestEvent = sql<ShipmentEventType | null>`(
    select e.type from shipment_events e
    join shipments s on s.id = e.shipment_id
    where s.order_id = "orders"."id" and e.happens_at <= now()
    order by e.happens_at desc
    limit 1
  )`;
  const itemCount = sql<number>`(
    select coalesce(sum(oi.quantity), 0)::int from order_items oi where oi.order_id = "orders"."id"
  )`;
  const firstTitle = sql<string | null>`(
    select oi.title from order_items oi where oi.order_id = "orders"."id" order by oi.title limit 1
  )`;
  const deliveryAt = sql<Date | null>`(
    select e.happens_at from shipment_events e
    join shipments s on s.id = e.shipment_id
    where s.order_id = "orders"."id" and e.type = 'delivered'
    limit 1
  )`.mapWith((value: string | null) => (value ? new Date(value) : null)); // the driver hands times over as text
  // The dearest three books first: usually the ones worth recognising.
  const covers = sql<OrderCover[]>`(
    select coalesce(json_agg(c), '[]'::json) from (
      select oi.book_id as "id", oi.title, b.cover_url as "coverUrl", b.isbn, b.authors[1] as "author"
      from order_items oi left join books b on b.id = oi.book_id
      where oi.order_id = "orders"."id"
      order by oi.unit_price_cents desc, oi.title
      limit 3
    ) c
  )`;
  const returnSummary = sql<ReturnSummary>`(
    select json_build_object(
      'count', count(*),
      'open', count(*) filter (where r.refund_status is null or r.refund_status not in ('succeeded', 'failed', 'canceled')),
      'problem', count(*) filter (where r.refund_status in ('failed', 'canceled')),
      'refundedCents', coalesce(sum(r.refund_cents) filter (where r.refund_status = 'succeeded'), 0),
      'returnedQuantity', coalesce((select sum(ri.quantity) from return_items ri join returns r2 on r2.id = ri.return_id where r2.order_id = "orders"."id"), 0)
    )
    from returns r where r.order_id = "orders"."id"
  )`;

  return db
    .select({ id: orders.id, paidAt: orders.paidAt, totalCents: orders.totalCents, latestEvent, itemCount, firstTitle, deliveryAt, covers, returns: returnSummary })
    .from(orders)
    .where(which)
    .orderBy(desc(orders.paidAt));
}

export type OrderCover = { id: string; title: string; coverUrl: string | null; isbn: string | null; author: string | null };
export type OrderListRow = Awaited<ReturnType<typeof listOrders>>[number];
