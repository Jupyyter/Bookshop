import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { after, connection } from "next/server";
import { Suspense } from "react";
import { AutoRefresh } from "@/components/auto-refresh";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { OrderSummary } from "@/components/order-summary";
import { ReturnButton } from "@/components/return-form";
import { type MapStop, TrackingMap } from "@/components/tracking-map";
import { stripeAddressLines } from "@/lib/addresses";
import { PROGRESS_STEPS, progressFor } from "@/lib/courier";
import { formatDate, formatDateTime, when } from "@/lib/dates";
import { getOrderDetails, type OrderDetails, orderNumber } from "@/lib/orders";
import { formatPrice, SHIPPING_LABEL } from "@/lib/pricing";
import { RETURN_WINDOW_DAYS } from "@/lib/return-rules";
import { listReturnsForOrder, ownsOrder, processDueRefunds, returnableLines, returnProgress, returnWindow } from "@/lib/returns";
import { getCurrentUser } from "@/lib/session";
import { viewerTimeZone } from "@/lib/visitor";

export const metadata: Metadata = {
  title: "Your order",
  robots: { index: false },
};

type Props = PageProps<"/orders/[id]">;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function OrderPage({ params }: Props) {
  return (
    <main className="wrap page">
      <Suspense fallback={<div className="skeleton h-96" />}>
        <Order params={params} />
      </Suspense>
    </main>
  );
}

async function Order({ params }: Pick<Props, "params">) {
  // What this page shows depends on the current time, so it is built fresh for every visit.
  await connection();

  const { id } = await params;
  if (!UUID_PATTERN.test(id)) notFound();
  const order = await getOrderDetails(id);
  const timeZone = await viewerTimeZone();
  if (!order) notFound();

  // The whole trip is stored in advance; a step counts once its time has passed.
  const now = new Date();
  const happened = order.events.filter((event) => event.happensAt <= now);
  const latest = happened.at(-1) ?? null;
  const progress = progressFor(latest?.type ?? null);
  const delivery = order.events.find((event) => event.type === "delivered");
  const isDelivered = latest?.type === "delivered";

  // The route on the map: each place the parcel passes through, in order, with when it gets there
  // and when it leaves. The map moves the parcel between them as the time passes.
  const stops: MapStop[] = [];
  for (const event of order.events) {
    const at = event.happensAt.getTime();
    const previous = stops.at(-1);
    if (previous && previous.lat === event.lat && previous.lng === event.lng) {
      previous.leave = at; // same place, later step (packed, then collected)
    } else {
      stops.push({ name: event.locationName, lat: event.lat, lng: event.lng, arrive: at, leave: at, flight: false });
    }
    // "Flown out to …": the stretch after this stop is a flight, not a road.
    if (event.description.startsWith("Flown out")) stops[stops.length - 1].flight = true;
  }

  return (
    <>
      {/* Keep the page up to date until the parcel arrives: it updates the moment each step happens
          (the map's parcel moves on its own in between). Every half minute as well, just in case. */}
      {order.shipment && !isDelivered && <AutoRefresh at={order.events.map((event) => event.happensAt.getTime())} seconds={30} />}

      <Breadcrumbs
        trail={[
          { href: "/orders", label: "Your orders" },
          {
            href: `/orders/${order.id}`,
            label: `Order ${orderNumber(order.id)}`,
          },
        ]}
      />
      <h1 className="page-title mt-3">{progress.label}</h1>
      <p className="lead">
        {isDelivered && latest ? (
          <>
            Delivered {when(latest.happensAt, "on", timeZone)}
            {order.shippingAddress?.city && <> in {order.shippingAddress.city}</>}.
          </>
        ) : delivery ? (
          <>Arrives {when(delivery.happensAt, "by", timeZone)}.</>
        ) : null}{" "}
        Order {orderNumber(order.id)}
        {order.paidAt && <>, placed on {formatDate(order.paidAt, timeZone)}</>}.
      </p>

      {/* Wide: where the parcel is on the left, what was ordered on the right. */}
      <div className="mt-7 grid gap-x-12 gap-y-10 lg:grid-cols-[minmax(0,1fr)_25rem]">
        <div className="min-w-0">
          <ol className="grid grid-cols-5 gap-1.5 text-xs sm:text-sm" aria-label="Progress of your order">
            {PROGRESS_STEPS.map((label, index) => (
              <li key={label} className="flex flex-col gap-2" aria-current={index === progress.step ? "step" : undefined}>
                <span className={`h-1.5 rounded-full ${index <= progress.step ? "bg-brand" : "bg-line"}`} />
                <span className={index <= progress.step ? "font-semibold" : "text-muted"}>{label}</span>
              </li>
            ))}
          </ol>

          {order.shipment ? (
            <>
              <TrackingMap stops={stops} />
              <p className="mt-2 text-sm text-muted">
                Delivered by {order.shipment.carrier}. Tracking number <strong className="font-semibold text-ink-soft">{order.shipment.trackingNumber}</strong>
              </p>

              <h2 className="section-title mt-10">Tracking history</h2>
              <ol className="mt-4 space-y-4 border-l-2 border-line pl-5">
                {[...happened].reverse().map((event, index) => (
                  <li key={event.id} className="relative">
                    <span className={`absolute top-1.5 -left-[1.6875rem] size-3 rounded-full border-2 border-paper ${index === 0 ? "bg-brand" : "bg-line"}`} aria-hidden="true" />
                    <p className="font-semibold">{event.description}</p>
                    <p className="text-sm text-muted">
                      {event.locationName}, {formatDateTime(event.happensAt, timeZone)}
                    </p>
                  </li>
                ))}
                {order.paidAt && (
                  <li className="relative">
                    <span
                      className={`absolute top-1.5 -left-[1.6875rem] size-3 rounded-full border-2 border-paper ${happened.length === 0 ? "bg-brand" : "bg-line"}`}
                      aria-hidden="true"
                    />
                    <p className="font-semibold">Order placed and paid</p>
                    <p className="text-sm text-muted">{formatDateTime(order.paidAt, timeZone)}</p>
                  </li>
                )}
              </ol>
            </>
          ) : (
            <p className="notice mt-6">Tracking details appear once the parcel is packed.</p>
          )}
        </div>

        <div className="min-w-0 space-y-4">
          <section className="panel" aria-labelledby="delivered-to">
            <h2 id="delivered-to" className="font-sans text-base font-bold tracking-normal">
              Delivery address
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
          <section className="panel" aria-labelledby="method">
            <h2 id="method" className="font-sans text-base font-bold tracking-normal">
              Delivery and payment
            </h2>
            <p className="mt-1.5 text-[0.9375rem] text-ink-soft">
              {order.shippingMethod ? SHIPPING_LABEL[order.shippingMethod] : "Delivery"}
              <span className="block">
                Paid by card
                {order.totalCents !== null && <>, {formatPrice(order.totalCents)}</>}
              </span>
              {order.email && <span className="block break-all">Confirmation sent to {order.email}</span>}
            </p>
          </section>

          <h2 className="section-title pt-6">Your books</h2>
          <OrderSummary order={order} />

          <ReturnsAndReceipt order={order} />
        </div>
      </div>
    </>
  );
}

// Receipt link, the order's returns, and the "Return books" button when returning is possible.
async function ReturnsAndReceipt({ order }: { order: OrderDetails }) {
  after(processDueRefunds); // refunds whose books have arrived go out right after this page is sent

  const [user, orderReturns, lines, timeZone] = await Promise.all([getCurrentUser(), listReturnsForOrder(order.id), returnableLines(order.id), viewerTimeZone()]);
  const timing = returnWindow(order);
  const anythingLeft = lines.some((line) => line.left > 0);

  let action: React.ReactNode = null;
  if (!timing.ok && timing.why === "not-delivered") {
    action = <span className="text-[0.9375rem] text-muted">You can return books for {RETURN_WINDOW_DAYS} days after they&apos;re delivered.</span>;
  } else if (!timing.ok) {
    action = <span className="text-[0.9375rem] text-muted">The return window closed on {formatDate(timing.deadline!, timeZone)}.</span>;
  } else if (anythingLeft && !user) {
    action = (
      <Link href={`/sign-in?next=${encodeURIComponent(`/orders/${order.id}/return`)}`} className="btn btn-secondary">
        Sign in to return books
      </Link>
    );
  } else if (anythingLeft && user && ownsOrder(user, order)) {
    action = (
      <ReturnButton orderId={order.id} lines={lines.filter((line) => line.left > 0)} shippingCents={order.shippingCents ?? 0} deadline={formatDate(timing.deadline, timeZone)} />
    );
  }

  return (
    <section className="pt-6" aria-labelledby="returns-receipt">
      <h2 id="returns-receipt" className="section-title">
        Receipt and returns
      </h2>
      <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-3">
        <Link href={`/orders/${order.id}/receipt`} className="btn btn-secondary">
          View receipt
        </Link>
        {action}
      </div>
      {orderReturns.length > 0 && (
        <ul className="mt-5 divide-y divide-line border-y border-line">
          {orderReturns.map((ret) => (
            <li key={ret.id}>
              <Link href={`/account/returns/${ret.id}`} className="group flex items-center justify-between gap-4 py-3">
                <span>
                  <span className="font-semibold group-hover:underline">Return {ret.returnCode}</span>
                  <span className="text-[0.9375rem] text-muted">, {formatPrice(ret.refundCents)}</span>
                </span>
                <span className="tag">{returnProgress(ret).label}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
