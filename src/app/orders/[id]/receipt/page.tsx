import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import type Stripe from "stripe";
import { Logo } from "@/components/logo";
import { PrintButton } from "@/components/print-button";
import { stripeAddressLines } from "@/lib/addresses";
import { brandName } from "@/lib/card-brands";
import { formatDate, formatDateTime } from "@/lib/dates";
import { getOrderDetails, orderNumber } from "@/lib/orders";
import { formatPrice, SHIPPING_LABEL } from "@/lib/pricing";
import { refundsForOrders } from "@/lib/returns";
import { getStripe } from "@/lib/stripe";
import { viewerTimeZone } from "@/lib/visitor";

export const metadata: Metadata = { title: "Receipt", robots: { index: false } };

type Props = PageProps<"/orders/[id]/receipt">;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function ReceiptPage({ params }: Props) {
  return (
    <main className="wrap page print:py-0">
      <Suspense fallback={<div className="skeleton h-96" />}>
        <Receipt params={params} />
      </Suspense>
    </main>
  );
}

// Which card paid, and Stripe's own receipt, straight from Stripe. Optional extras: if Stripe can't
// be reached, the receipt still shows everything from our own database.
async function paymentDetails(paymentIntentId: string | null) {
  if (!paymentIntentId) return null;
  try {
    const intent = await getStripe().paymentIntents.retrieve(paymentIntentId, { expand: ["latest_charge"] });
    const charge = intent.latest_charge as Stripe.Charge | null;
    const card = charge?.payment_method_details?.card;
    return { card: card ? `${card.brand ? brandName(card.brand) : "Card"} ending in ${card.last4}` : null, stripeReceipt: charge?.receipt_url ?? null };
  } catch (error) {
    console.error("Could not load the payment from Stripe:", error);
    return null;
  }
}

async function Receipt({ params }: Pick<Props, "params">) {
  await connection();
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const order = await getOrderDetails(id); // like the order page: the link itself is the key
  const timeZone = await viewerTimeZone();
  if (!order) notFound();

  const [refunds, payment] = await Promise.all([refundsForOrders([order.id]), paymentDetails(order.stripePaymentIntentId)]);
  const refunded = refunds.reduce((sum, refund) => sum + refund.refundCents, 0);
  const total = order.totalCents ?? order.subtotalCents;
  const address = order.shippingAddress;

  // Centred on the page, with the links above it lined up with its edges. Printed, it takes the
  // whole width of the paper.
  return (
    <div className="mx-auto max-w-4xl print:max-w-none">
      <div className="flex flex-wrap items-center justify-between gap-4 print:hidden">
        <Link href={`/orders/${order.id}`} className="link">
          Back to order {orderNumber(order.id)}
        </Link>
        <PrintButton />
      </div>

      <div className="panel mt-6 sm:p-9 print:mt-0 print:border-0 print:p-0">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b-[3px] border-ink pb-6">
          <Logo />
          <div className="text-right text-[0.9375rem]">
            <h1 className="text-2xl">Receipt</h1>
            <p className="mt-1 font-semibold">Order {orderNumber(order.id)}</p>
            {order.paidAt && <p className="text-muted">Paid on {formatDate(order.paidAt, timeZone)}</p>}
          </div>
        </div>

        <div className="mt-7 grid gap-6 text-[0.9375rem] sm:grid-cols-2">
          <div>
            <h2 className="font-sans text-base font-bold tracking-normal">Sold and delivered to</h2>
            <p className="mt-1.5 text-ink-soft">
              {[order.shippingName, ...stripeAddressLines(address), order.email].filter(Boolean).map((line) => (
                <span key={line} className="block">
                  {line}
                </span>
              ))}
            </p>
          </div>
          <div>
            <h2 className="font-sans text-base font-bold tracking-normal">Payment</h2>
            <p className="mt-1.5 text-ink-soft first-letter:uppercase">{payment?.card ?? "Card"}</p>
            {order.paidAt && <p className="text-ink-soft">{formatDateTime(order.paidAt, timeZone)}</p>}
            {order.shippingMethod && <p className="mt-2 text-ink-soft">{SHIPPING_LABEL[order.shippingMethod]}</p>}
          </div>
        </div>

        <table className="mt-8 w-full text-[0.9375rem]">
          <thead>
            <tr className="border-b border-ink text-left text-muted">
              <th className="py-2 font-semibold">Book</th>
              <th className="py-2 pl-3 text-right font-semibold">Quantity</th>
              <th className="py-2 pl-3 text-right font-semibold">Price</th>
              <th className="py-2 pl-3 text-right font-semibold">Amount</th>
            </tr>
          </thead>
          <tbody>
            {order.items.map((item) => (
              <tr key={item.bookId} className="border-b border-line">
                <td className="py-2.5">{item.title}</td>
                <td className="py-2.5 pl-3 text-right tabular-nums">{item.quantity}</td>
                <td className="py-2.5 pl-3 text-right tabular-nums">{formatPrice(item.unitPriceCents)}</td>
                <td className="py-2.5 pl-3 text-right tabular-nums">{formatPrice(item.unitPriceCents * item.quantity)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <dl className="mt-5 ml-auto w-full max-w-xs space-y-1.5 text-[0.9375rem]">
          <Row label="Books" value={formatPrice(order.subtotalCents)} />
          <Row label="Delivery" value={formatPrice(order.shippingCents ?? 0)} />
          <Row label="Total paid" value={formatPrice(total)} strong />
          {refunds.map((refund) => (
            <Row key={refund.returnCode} label={`Refund ${refund.returnCode}${refund.refundStatus === "succeeded" ? "" : " (on its way)"}`} value={`−${formatPrice(refund.refundCents)}`} />
          ))}
          {refunds.length > 0 && <Row label="Net paid" value={formatPrice(total - refunded)} strong />}
        </dl>

        <p className="mt-8 text-sm text-muted">This receipt confirms your payment. It is not a tax invoice.</p>
      </div>

      {payment?.stripeReceipt && (
        <p className="mt-4 text-[0.9375rem] print:hidden">
          <a href={payment.stripeReceipt} className="link" target="_blank" rel="noreferrer">
            Open Stripe&apos;s receipt for this payment
          </a>
        </p>
      )}
    </div>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={`flex justify-between gap-4 ${strong ? "border-t border-line pt-2 font-bold" : "text-ink-soft"}`}>
      <dt>{label}</dt>
      <dd className="tabular-nums">{value}</dd>
    </div>
  );
}
