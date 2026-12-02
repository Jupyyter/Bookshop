import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { ReturnForm } from "@/components/return-form";
import { formatDate } from "@/lib/dates";
import { getOrderDetails, orderNumber } from "@/lib/orders";
import { ownsOrder, returnableLines, returnWindow } from "@/lib/returns";
import { requireUser } from "@/lib/session";
import { viewerTimeZone } from "@/lib/visitor";

export const metadata: Metadata = { title: "Return books", robots: { index: false } };

type Props = PageProps<"/orders/[id]/return">;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default function ReturnPage({ params }: Props) {
  return (
    <main className="wrap page">
      <Suspense fallback={<div className="skeleton h-96" />}>
        <ReturnContent params={params} />
      </Suspense>
    </main>
  );
}

async function ReturnContent({ params }: Pick<Props, "params">) {
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const user = await requireUser(`/orders/${id}/return`); // returns are started from an account

  const order = await getOrderDetails(id);
  const timeZone = await viewerTimeZone();
  // Someone else's order looks exactly like one that doesn't exist.
  if (!order || !ownsOrder(user, order)) notFound();

  const timing = returnWindow(order);
  const lines = (await returnableLines(order.id)).filter((line) => line.left > 0);

  let blocked: string | null = null;
  if (!timing.ok) {
    blocked = timing.why === "too-late" ? `The return window for this order closed on ${formatDate(timing.deadline!, timeZone)}.` : "You can return books once they've been delivered.";
  } else if (lines.length === 0) {
    blocked = "Every book in this order is already being returned.";
  }

  return (
    <>
      <Breadcrumbs
        trail={[
          { href: "/orders", label: "Your orders" },
          { href: `/orders/${order.id}`, label: `Order ${orderNumber(order.id)}` },
        ]}
      />
      <h1 className="page-title mt-3">Return books</h1>
      {blocked ? (
        <p className="notice mt-6">{blocked}</p>
      ) : (
        <>
          <p className="lead">Returns are free until {timing.ok && formatDate(timing.deadline, timeZone)}. Choose what you&apos;re sending back and our driver collects it from your address.</p>
          <div className="max-w-3xl">
            <ReturnForm orderId={order.id} lines={lines} shippingCents={order.shippingCents ?? 0} />
          </div>
        </>
      )}
    </>
  );
}
