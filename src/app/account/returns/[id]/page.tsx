import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { after } from "next/server";
import { Suspense } from "react";
import { AutoRefresh } from "@/components/auto-refresh";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { formatDateTime, when } from "@/lib/dates";
import { DEMO_SPEED } from "@/lib/speed";
import { orderNumber } from "@/lib/orders";
import { formatPrice } from "@/lib/pricing";
import { RETURN_REASON_LABELS, RETURN_STEPS } from "@/lib/return-rules";
import { getReturn, processDueRefunds, returnProgress } from "@/lib/returns";
import { requireUser } from "@/lib/session";
import { DELIVERY_SERVICE } from "@/lib/site";
import { viewerTimeZone } from "@/lib/visitor";

export const metadata: Metadata = { title: "Your return", robots: { index: false } };

type Props = PageProps<"/account/returns/[id]">;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function ReturnPage({ params }: Props) {
  return (
    <main className="wrap page">
      <Suspense fallback={<div className="skeleton h-96" />}>
        <ReturnDetails params={params} />
      </Suspense>
    </main>
  );
}

async function ReturnDetails({ params }: Pick<Props, "params">) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const user = await requireUser(`/account/returns/${id}`);
  const ret = await getReturn(id);
  const timeZone = await viewerTimeZone();
  if (!ret || ret.userId !== user.id) notFound(); // someone else's return looks like no return at all

  after(processDueRefunds); // if the books have arrived, the refund goes out right after this page is sent

  const now = new Date();
  const progress = returnProgress(ret, now);
  const amount = formatPrice(ret.refundCents);

  // The history so far, newest first.
  const history = [
    ret.refundedAt && { label: `${amount} refunded to your card`, at: ret.refundedAt },
    ret.receivedAt <= now && { label: "Your books arrived at our warehouse", at: ret.receivedAt },
    ret.droppedOffAt <= now && { label: "Our driver collected your parcel", at: ret.droppedOffAt },
    { label: "Return started", at: ret.createdAt },
  ].filter((entry): entry is { label: string; at: Date } => Boolean(entry));

  return (
    <>
      {!progress.done && <AutoRefresh seconds={DEMO_SPEED ? 5 : 30} />}
      <Breadcrumbs
        trail={[
          { href: "/account", label: "Your account" },
          { href: "/account#returns", label: "Your returns" },
        ]}
      />
      <h1 className="page-title mt-3">{progress.label}</h1>
      <p className="lead">
        Return {ret.returnCode}, for order{" "}
        <Link href={`/orders/${ret.orderId}`} className="link">
          {orderNumber(ret.orderId)}
        </Link>
        .
      </p>

      {/* Wide: where the return is on the left, what is in it and the money on the right. */}
      <div className="mt-7 grid gap-x-12 gap-y-10 lg:grid-cols-[minmax(0,1fr)_25rem]">
        <div className="min-w-0">
          <ol className="grid grid-cols-4 gap-1.5 text-xs sm:text-sm" aria-label="Progress of your return">
            {RETURN_STEPS.map((label, index) => (
              <li key={label} className="flex flex-col gap-2" aria-current={index === progress.step ? "step" : undefined}>
                <span className={`h-1.5 rounded-full ${index <= progress.step ? "bg-brand" : "bg-line"}`} />
                <span className={index <= progress.step ? "font-semibold" : "text-muted"}>{label}</span>
              </li>
            ))}
          </ol>

          {ret.droppedOffAt > now && (
            <section className="panel mt-7" aria-labelledby="what-now">
              <h2 id="what-now" className="font-sans text-base font-bold tracking-normal">
                What to do now
              </h2>
              <p className="mt-1.5 text-ink-soft">
                Pack the books and write <strong className="text-ink">{ret.returnCode}</strong> on the parcel. One of our {DELIVERY_SERVICE} drivers collects it from your delivery address{" "}
                {when(ret.droppedOffAt, "on", timeZone)}. There is nothing to pay.
              </p>
            </section>
          )}

          <h2 className="section-title mt-10">History</h2>
          <ol className="mt-4 space-y-4 border-l-2 border-line pl-5">
            {history.map((entry, index) => (
              <li key={entry.label} className="relative">
                <span className={`absolute top-1.5 -left-[1.6875rem] size-3 rounded-full border-2 border-paper ${index === 0 ? "bg-brand" : "bg-line"}`} aria-hidden="true" />
                <p className="font-semibold">{entry.label}</p>
                <p className="text-sm text-muted">{formatDateTime(entry.at, timeZone)}</p>
              </li>
            ))}
          </ol>
        </div>

        <div className="min-w-0">
          <div className="panel-quiet">
            <p className="text-lg">
              Refund: <strong>{amount}</strong>
              {ret.includesShipping && <span className="text-[0.9375rem] text-muted"> (including delivery)</span>}
            </p>
            <p className="mt-1 text-[0.9375rem] text-ink-soft">{refundMessage(ret.refundStatus, ret.refundFailure)}</p>
          </div>

          <h2 className="section-title mt-10">Books in this return</h2>
          <ul className="mt-4 divide-y divide-line border-y border-line">
            {ret.items.map((item) => (
              <li key={item.bookId} className="flex justify-between gap-4 py-3">
                <span>
                  <span className="font-semibold">{item.title}</span>
                  <span className="block text-sm text-muted">
                    {item.quantity} × {formatPrice(item.unitPriceCents)}
                  </span>
                </span>
                <span className="font-semibold tabular-nums">{formatPrice(item.unitPriceCents * item.quantity)}</span>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-[0.9375rem] text-ink-soft">
            Reason: {RETURN_REASON_LABELS[ret.reason]}.{ret.note && <> Your note: &quot;{ret.note}&quot;</>}
          </p>
        </div>
      </div>
    </>
  );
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
      return "We send the refund once your books are back at our warehouse and checked.";
  }
}
