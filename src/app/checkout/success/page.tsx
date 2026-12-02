import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { CheckIcon } from "@/components/icons";
import { OrderSummary } from "@/components/order-summary";
import { RefreshOnce } from "@/components/refresh-once";
import { stripeAddressLines } from "@/lib/addresses";
import { when } from "@/lib/dates";
import { findOpenCheckout, fulfillCheckout, getOrderBySessionId, orderNumber } from "@/lib/orders";
import { SHIPPING_LABEL } from "@/lib/pricing";
import { viewerTimeZone } from "@/lib/visitor";

export const metadata: Metadata = { title: "Order confirmation", robots: { index: false } };

type Props = PageProps<"/checkout/success">;

// Where Stripe sends the buyer after its payment page.
export default function CheckoutSuccessPage({ searchParams }: Props) {
  return (
    <main className="wrap page">
      <Suspense fallback={<p className="lead">Confirming your payment with Stripe…</p>}>
        <OrderConfirmation searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function OrderConfirmation({ searchParams }: Pick<Props, "searchParams">) {
  // This page talks to Stripe and updates the database, so it must only run for a real visitor,
  // never while Next.js pre-renders pages in the background.
  await connection();

  const { session_id: sessionId } = await searchParams;
  if (typeof sessionId !== "string" || !/^cs_(test|live)_[A-Za-z0-9]+$/.test(sessionId)) notFound();

  // The webhook normally creates the order first. Doing it here too means this page is right
  // even when the webhook is a few seconds late (or not set up). Running it twice is harmless.
  let stripeUnreachable = false;
  try {
    await fulfillCheckout(sessionId);
  } catch (error) {
    console.error("Could not check the payment with Stripe:", error);
    stripeUnreachable = true;
  }

  const order = await getOrderBySessionId(sessionId);
  const timeZone = await viewerTimeZone();

  if (!order) {
    // No order: either the payment isn't finished, or this isn't a payment of ours at all.
    if (!(await findOpenCheckout(sessionId))) notFound();
    return (
      <>
        <h1 className="page-title">{stripeUnreachable ? "We're still confirming your payment" : "This payment wasn't completed"}</h1>
        <p className="lead">
          {stripeUnreachable
            ? "We couldn't reach Stripe just now. If you paid, your order appears as soon as Stripe confirms it: reload this page in a moment."
            : "Nothing was charged and no order was placed. Everything is still in your cart."}
        </p>
        <Link href="/cart" className="btn btn-primary mt-6">
          Back to your cart
        </Link>
      </>
    );
  }

  const delivery = order.events.find((event) => event.type === "delivered");
  const address = stripeAddressLines(order.shippingAddress);

  return (
    <>
      <RefreshOnce />
      <p className="tag tag-ok">
        <CheckIcon className="size-4" />
        Payment received
      </p>
      <h1 className="page-title mt-3">Thank you, your order is placed</h1>
      <p className="lead">
        Order number <strong className="text-ink">{orderNumber(order.id)}</strong>.{order.email && <> We&apos;ve sent the confirmation to {order.email}.</>}
      </p>

      {/* Wide: what happens next on the left, what was ordered on the right. */}
      <div className="mt-8 grid gap-x-12 gap-y-10 lg:grid-cols-[minmax(0,1fr)_25rem] lg:items-start">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
          <section className="panel" aria-labelledby="arrives">
            <h2 id="arrives" className="font-sans text-base font-bold tracking-normal">
              {order.shippingMethod ? SHIPPING_LABEL[order.shippingMethod] : "Delivery"}
            </h2>
            <p className="mt-1.5 text-ink-soft">{delivery ? <>Arrives {when(delivery.happensAt, "by", timeZone)}.</> : "We'll email you when it ships."}</p>
          </section>
          <section className="panel" aria-labelledby="goes-to">
            <h2 id="goes-to" className="font-sans text-base font-bold tracking-normal">
              Delivered to
            </h2>
            <p className="mt-1.5 text-[0.9375rem] text-ink-soft">
              <strong className="block text-ink">{order.shippingName}</strong>
              {address.join(", ")}
            </p>
          </section>
          <p className="flex flex-wrap items-center gap-3 sm:col-span-2 lg:col-span-1 xl:col-span-2">
            <Link href={`/orders/${order.id}`} className="btn btn-primary">
              Track your order
            </Link>
            <Link href="/" className="btn btn-secondary">
              Keep browsing
            </Link>
          </p>
        </div>
        <div className="min-w-0">
          <h2 className="section-title mb-4">What you ordered</h2>
          <OrderSummary order={order} />
        </div>
      </div>
    </>
  );
}
