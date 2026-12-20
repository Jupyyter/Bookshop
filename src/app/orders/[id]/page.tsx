import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { after, connection } from "next/server";
import { Suspense } from "react";
import { AutoRefresh } from "@/components/auto-refresh";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { ReturnIcon } from "@/components/icons";
import { OrderItems, OrderTotals } from "@/components/order-summary";
import { ReturnButton } from "@/components/return-form";
import { type RouteStop, RouteTimeline } from "@/components/route-timeline";
import { stripeAddressLines } from "@/lib/addresses";
import { progressFor } from "@/lib/courier";
import { formatDate, formatDateTime, when } from "@/lib/dates";
import { getOrderDetails, type OrderDetails, orderNumber } from "@/lib/orders";
import { formatPrice, SHIPPING_LABEL } from "@/lib/pricing";
import { RETURN_REASON_LABELS, RETURN_WINDOW_DAYS } from "@/lib/return-rules";
import { listReturnsWithItems, ownsOrder, processDueRefunds, returnableLines, returnProgress, type ReturnWithItems, returnWindow } from "@/lib/returns";
import { getCurrentUser } from "@/lib/session";
import { CONTACT, DELIVERY_SERVICE, WAREHOUSE_NAME } from "@/lib/site";
import { DEMO_SPEED } from "@/lib/speed";
import { viewerTimeZone } from "@/lib/visitor";

export const metadata: Metadata = {
  title: "Your order",
  robots: { index: false },
};

type Props = PageProps<"/orders/[id]">;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// One order: where the parcel is, what is in it, its returns and refunds, and the receipt.
// Everything about an order lives here, returns included: a return is part of its order.
export default function OrderPage({ params, searchParams }: Props) {
  return (
    <main className="wrap page">
      <Suspense fallback={<div className="skeleton h-96" />}>
        <Order params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Order({ params, searchParams }: Pick<Props, "params" | "searchParams">) {
  // What this page shows depends on the current time, so it is built fresh for every visit.
  await connection();

  const [{ id }, { return: justStarted }] = await Promise.all([params, searchParams]);
  if (!UUID_PATTERN.test(id)) notFound();
  const [order, orderReturns, timeZone] = await Promise.all([getOrderDetails(id), listReturnsWithItems(id), viewerTimeZone()]);
  if (!order) notFound();
  after(processDueRefunds); // refunds whose books have arrived go out right after this page is sent

  // The whole trip is stored in advance; a step counts once its time has passed.
  const now = new Date();
  const happened = order.events.filter((event) => event.happensAt <= now);
  const latest = happened.at(-1) ?? null;
  const progress = progressFor(latest?.type ?? null);
  const delivery = order.events.find((event) => event.type === "delivered");
  const isDelivered = latest?.type === "delivered";

  // Returns: how many copies of each book went back, and the money that came back so far.
  const returned: Record<string, number> = {};
  for (const ret of orderReturns) for (const item of ret.items) returned[item.bookId] = (returned[item.bookId] ?? 0) + item.quantity;
  const refundedCents = orderReturns.filter((ret) => ret.refundStatus === "succeeded").reduce((sum, ret) => sum + ret.refundCents, 0);
  const openReturn = orderReturns.find((ret) => !returnProgress(ret, now).done);
  const bookCount = order.items.reduce((sum, item) => sum + item.quantity, 0);
  const allBack = orderReturns.length > 0 && Object.values(returned).reduce((sum, n) => sum + n, 0) >= bookCount;

  // The headline says what matters most right now.
  let title: string;
  let summary: React.ReactNode;
  const city = order.shippingAddress?.city;
  if (openReturn) {
    title = "Return in progress";
    summary = <>Return {openReturn.returnCode}: {returnProgress(openReturn, now).label.toLowerCase()}. Your refund of {formatPrice(openReturn.refundCents)} goes out once the books are back with us.</>;
  } else if (allBack && refundedCents > 0) {
    title = "Returned and refunded";
    summary = <>{formatPrice(refundedCents)} went back to the card you paid with.</>;
  } else if (isDelivered && latest) {
    title = "Delivered";
    summary = <>Delivered {when(latest.happensAt, "on", timeZone)}{city && <> in {city}</>}.</>;
  } else if (progress.step === 3) {
    title = "Out for delivery";
    summary = <>Our driver is bringing it to {city ?? "your address"} today.</>;
  } else {
    title = delivery ? `Arrives ${when(delivery.happensAt, "by", timeZone)}` : progress.label;
    summary = <>{progress.step === 0 ? "We're getting your books ready." : `${progress.label}.`}</>;
  }

  return (
    <>
      {/* Keep the page up to date while something is still happening: it refreshes at the moment
          each planned step comes due (a step, a return collected, a refund). */}
      {(!isDelivered || openReturn) && (
        <AutoRefresh at={[...order.events.map((event) => event.happensAt.getTime()), ...orderReturns.flatMap((ret) => [ret.droppedOffAt.getTime(), ret.receivedAt.getTime(), ret.refundDueAt.getTime()])]} seconds={DEMO_SPEED ? 15 : undefined} />
      )}

      <Breadcrumbs
        trail={[
          { href: "/orders", label: "Your orders" },
          { href: `/orders/${order.id}`, label: `Order ${orderNumber(order.id)}` },
        ]}
      />
      {/* Wide: the headline, the tracking, the books and the returns on the left; the money, the
          address and help on the right, from the top of the page. */}
      <div className="mt-3 grid gap-x-12 gap-y-10 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0">
          <h1 className="page-title">{title}</h1>
          {/* One sentence: as wide as the column, so it stays on one line wherever it fits. */}
          <p className="lead max-w-none">
            {summary} Order {orderNumber(order.id)}
            {order.paidAt && <>, placed on {formatDate(order.paidAt, timeZone)}</>}.
          </p>
          {/* Right after starting a return (the form sends the buyer back here with ?return=RT-…). */}
          {orderReturns.some((ret) => ret.returnCode === justStarted) && (
            <p className="notice notice-ok mt-5 max-w-3xl" role="status">
              Your return <strong>{justStarted}</strong> has started. We&apos;ve emailed you the details, and what to do next is{" "}
              <a href={`#return-${justStarted}`} className="link font-semibold">
                under your books
              </a>
              .
            </p>
          )}

          <div className="mt-8 space-y-12">
            {/* The parcel's trip, from left to right: every place it passes through, what happened
                there and when, and the places still ahead of it. */}
            <section aria-labelledby="tracking">
              <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
                <h2 id="tracking" className="section-title">
                  Tracking
                </h2>
                {order.shipment && (
                  <p className="text-sm text-muted">
                    {order.shipment.carrier}, tracking number <strong className="font-semibold text-ink-soft">{order.shipment.trackingNumber}</strong>
                  </p>
                )}
              </div>
              {order.shipment ? (
                <div className="mt-4">
                  <RouteTimeline stops={deliveryStops(order, now, timeZone)} label="Where your parcel has been and where it goes next" />
                </div>
              ) : (
                <p className="notice mt-4">Tracking details appear once the parcel is packed.</p>
              )}
            </section>

            <section aria-labelledby="parcel">
              <h2 id="parcel" className="section-title">
                In this parcel <span className="font-sans text-base font-semibold text-muted">{bookCount === 1 ? "1 book" : `${bookCount} books`}</span>
              </h2>
              <div className="mt-4">
                <OrderItems items={order.items} returned={returned} />
              </div>
            </section>

            {orderReturns.length > 0 && (
              <section id="returns" aria-labelledby="returns-title">
                <h2 id="returns-title" className="section-title">
                  {orderReturns.length === 1 ? "Your return" : "Your returns"}
                </h2>
                <div className="mt-4 space-y-4">
                  {orderReturns.map((ret) => (
                    <ReturnCard key={ret.id} ret={ret} address={order.shippingAddress} now={now} timeZone={timeZone} />
                  ))}
                </div>
              </section>
            )}
          </div>
        </div>

        <aside className="min-w-0 space-y-4 lg:sticky lg:top-[calc(var(--header-bar)+1.5rem)] lg:self-start" aria-label="About this order">
          <section className="panel" aria-labelledby="payment">
            <h2 id="payment" className="font-sans text-base font-bold tracking-normal">
              Payment
            </h2>
            <OrderTotals order={order} refundedCents={refundedCents} className="mt-3" />
            <p className="mt-4 border-t border-line pt-3 text-[0.9375rem] text-ink-soft">
              Paid by card{order.email && <>; the confirmation went to {order.email}</>}.{" "}
              <Link href={`/orders/${order.id}/receipt`} className="link font-semibold whitespace-nowrap">
                View the receipt
              </Link>
            </p>
          </section>

          <section className="panel" aria-labelledby="delivered-to">
            <h2 id="delivered-to" className="font-sans text-base font-bold tracking-normal">
              {order.shippingMethod ? SHIPPING_LABEL[order.shippingMethod] : "Delivery"} to
            </h2>
            <p className="mt-1.5 text-[0.9375rem] text-ink-soft">
              <strong className="block text-ink">{order.shippingName}</strong>
              {stripeAddressLines(order.shippingAddress).map((line) => (
                <span key={line} className="block">
                  {line}
                </span>
              ))}
              {order.shippingPhone && <span className="block">Phone {order.shippingPhone}</span>}
            </p>
          </section>

          <Suspense fallback={null}>
            <OrderHelp order={order} />
          </Suspense>
        </aside>
      </div>
    </>
  );
}

// One return: what is in it, its trip back from left to right (from the buyer's address to our
// warehouse, then the refund), and the money.
function ReturnCard({ ret, address, now, timeZone }: { ret: ReturnWithItems; address: OrderDetails["shippingAddress"]; now: Date; timeZone: string }) {
  const progress = returnProgress(ret, now);
  const copies = ret.items.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <article id={`return-${ret.returnCode}`} className="panel" aria-labelledby={`return-${ret.id}`}>
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div>
          <h3 id={`return-${ret.id}`} className="font-sans text-base font-bold tracking-normal">
            Return {ret.returnCode}
          </h3>
          <p className="text-[0.9375rem] text-ink-soft">
            {copies === 1 ? "1 book" : `${copies} books`}: {ret.items.map((item) => item.title).join(", ")}
          </p>
        </div>
        <span className={`tag ${progress.step === 3 ? "tag-ok" : progress.done ? "tag-sale" : "tag-warn"}`}>{progress.label}</span>
      </div>

      {ret.droppedOffAt > now && (
        <p className="notice notice-warn mt-4">
          Pack the books and write <strong>{ret.returnCode}</strong> on the parcel. One of our {DELIVERY_SERVICE} drivers collects it from your delivery address {when(ret.droppedOffAt, "on", timeZone)}. There is nothing to pay.
        </p>
      )}

      <div className="mt-5">
        <RouteTimeline stops={returnStops(ret, address, now, timeZone)} label={`The way back of return ${ret.returnCode}`} />
      </div>

      {/* The route already says when the money comes; once Stripe has been asked, what it said. */}
      <div className="mt-3 space-y-1 border-t border-line pt-4">
        {ret.refundStatus && (
          <p className="text-[0.9375rem] text-ink-soft">
            {refundMessage(ret.refundStatus, ret.refundFailure)}
            {ret.includesShipping && " The refund includes what you paid for delivery."}
          </p>
        )}
        {!ret.refundStatus && ret.includesShipping && <p className="text-[0.9375rem] text-ink-soft">The refund includes what you paid for delivery.</p>}
        <p className="text-sm text-muted">
          Reason: {RETURN_REASON_LABELS[ret.reason]}.{ret.note && <> Your note: &ldquo;{ret.note}&rdquo;</>}
        </p>
      </div>
    </article>
  );
}

// "Strada Memorandumului 28, Cluj-Napoca": the street and the town of a delivery address.
function streetAndTown(address: OrderDetails["shippingAddress"]): string {
  return [address?.line1, address?.city].filter(Boolean).join(", ");
}

// The parcel's trip as places, in order. The planned steps at the same place make one stop
// (arrived, then sent on). The places it has reached show what happened there and when; the ones
// ahead show only their name, and the buyer's address when the parcel is expected.
function deliveryStops(order: OrderDetails, now: Date, timeZone: string): RouteStop[] {
  const groups: OrderDetails["events"][] = [];
  for (const event of order.events) {
    const first = groups.at(-1)?.[0];
    if (first && first.locationName === event.locationName && first.lat === event.lat && first.lng === event.lng) groups.at(-1)!.push(event);
    else groups.push([event]);
  }
  // Where the parcel is now: the last place where something has happened (the warehouse before that).
  const current = groups.reduce((found, events, index) => (events.some((event) => event.happensAt <= now) ? index : found), 0);

  return groups.map((events, index) => {
    const delivered = events.find((event) => event.type === "delivered");
    const steps = events.filter((event) => event.happensAt <= now).map((event) => ({ label: shortLabel(event.description), at: formatDateTime(event.happensAt, timeZone) }));
    if (index === 0 && order.paidAt) steps.unshift({ label: "Order paid", at: formatDateTime(order.paidAt, timeZone) });
    return {
      key: `${index}-${events[0].locationName}`,
      place: delivered ? "Your address" : events[0].locationName,
      detail: delivered ? streetAndTown(order.shippingAddress) || events[0].locationName : undefined,
      steps,
      note: delivered && delivered.happensAt > now ? `Expected ${when(delivered.happensAt, "by", timeZone)}` : undefined,
      state: index < current ? "done" : index === current ? "current" : "ahead",
    };
  });
}

// The place is written above its steps, so "Arrived at the regional hub" only needs "Arrived".
function shortLabel(description: string): string {
  if (description.startsWith("Arrived")) return "Arrived";
  return description.replace(/ at the warehouse$/, "");
}

// A return's way back: collected at the buyer's address, checked at our warehouse, refunded.
function returnStops(ret: ReturnWithItems, address: OrderDetails["shippingAddress"], now: Date, timeZone: string): RouteStop[] {
  const amount = formatPrice(ret.refundCents);
  const collected = ret.droppedOffAt <= now;
  const received = ret.receivedAt <= now;
  const refundedAt = ret.refundStatus === "succeeded" ? ret.refundedAt : null;
  const current = refundedAt ? 2 : received ? 1 : 0;
  const state = (index: number): RouteStop["state"] => (index < current ? "done" : index === current ? "current" : "ahead");
  const at = (date: Date) => formatDateTime(date, timeZone);

  return [
    {
      key: "address",
      place: "Your address",
      detail: streetAndTown(address) || undefined,
      // When the driver comes is in the instructions right above the route.
      steps: [{ label: "Return started", at: at(ret.createdAt) }, ...(collected ? [{ label: "Collected by our driver", at: at(ret.droppedOffAt) }] : [])],
      state: state(0),
    },
    {
      key: "warehouse",
      place: WAREHOUSE_NAME,
      steps: received ? [{ label: "Arrived and checked", at: at(ret.receivedAt) }] : [],
      note: received ? undefined : `Expected ${when(ret.receivedAt, "by", timeZone)}`,
      state: state(1),
    },
    {
      key: "refund",
      place: "Your card",
      steps: refundedAt ? [{ label: `${amount} refunded`, at: at(refundedAt) }] : [],
      note: refundedAt
        ? undefined
        : ret.refundStatus === "failed" || ret.refundStatus === "canceled"
          ? "The refund didn't go through"
          : ret.stripeRefundId
            ? "The refund is on its way"
            : `${amount} back, once the books are checked`,
      state: state(2),
    },
  ];
}

function refundMessage(status: string | null, failure: string | null): string {
  switch (status) {
    case "succeeded":
      return "Sent back to the card you paid with. Banks usually take 5 to 10 working days to show it on your statement.";
    case "pending":
    case "requires_action":
    case "processing":
      return "We've asked our payment provider to send the money back. This usually takes a few seconds.";
    case "failed":
    case "canceled":
      return `The refund couldn't be completed${failure ? ` (${failure.replaceAll("_", " ")})` : ""}. We'll get in touch to sort it out.`;
    default:
      return "";
  }
}

// The quiet box at the end: sending books back, and who to ask. Returning is possible for a while
// after delivery, for the order's owner, while copies are left that haven't been sent back.
async function OrderHelp({ order }: { order: OrderDetails }) {
  const [user, lines, timeZone] = await Promise.all([getCurrentUser(), returnableLines(order.id), viewerTimeZone()]);
  const timing = returnWindow(order);
  const left = lines.filter((line) => line.left > 0);

  let action: React.ReactNode;
  if (!timing.ok && timing.why === "not-delivered") {
    action = <p>You can send books back for {RETURN_WINDOW_DAYS} days after they&apos;re delivered, free of charge.</p>;
  } else if (!timing.ok) {
    action = <p>The {RETURN_WINDOW_DAYS}-day return window for this order closed on {formatDate(timing.deadline!, timeZone)}.</p>;
  } else if (left.length === 0) {
    action = <p>Every book in this order is already on its way back or returned.</p>;
  } else if (!user) {
    action = (
      <>
        <p>Returns are free until {formatDate(timing.deadline, timeZone)}.</p>
        <p className="mt-2">
          <Link href={`/sign-in?next=${encodeURIComponent(`/orders/${order.id}/return`)}`} className="link inline-flex items-center gap-1.5 font-semibold">
            <ReturnIcon className="size-4" />
            Sign in to return books
          </Link>
        </p>
      </>
    );
  } else if (ownsOrder(user, order)) {
    action = (
      <>
        <p>Returns are free until {formatDate(timing.deadline, timeZone)}. Our driver collects the parcel from your address.</p>
        {/* A <div>, not a <p>: the button brings its pop-up (a <dialog>) along. Keyed by what is
            left, so after a return the pop-up starts closed and up to date. */}
        <div className="mt-2">
          <ReturnButton
            key={left.map((line) => `${line.bookId}:${line.left}`).join(",")}
            orderId={order.id}
            lines={left}
            shippingCents={order.shippingCents ?? 0}
            deadline={formatDate(timing.deadline, timeZone)}
          />
        </div>
      </>
    );
  } else {
    action = <p>Only the account that placed this order can send its books back.</p>;
  }

  return (
    <section className="panel-quiet text-[0.9375rem] text-ink-soft" aria-labelledby="order-help">
      <h2 id="order-help" className="font-sans text-base font-bold tracking-normal text-ink">
        Need to send something back?
      </h2>
      <div className="mt-1.5">{action}</div>
      <p className="mt-4 border-t border-ink/10 pt-3">
        Something wrong with the order? Write to{" "}
        <a href={`mailto:${CONTACT.email}?subject=${encodeURIComponent(`Order ${orderNumber(order.id)}`)}`} className="link">
          {CONTACT.email}
        </a>
        .
      </p>
    </section>
  );
}
