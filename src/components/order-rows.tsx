import Link from "next/link";
import { BookCover } from "@/components/book-cover";
import { ChevronRightIcon } from "@/components/icons";
import { formatDate, when } from "@/lib/dates";
import { type OrderCover, type OrderListRow, orderNumber } from "@/lib/orders";
import { orderStatus, TONE_CLASS } from "@/lib/order-status";
import { formatPrice } from "@/lib/pricing";

// A list of orders, one row each: on the account page, and on the orders page for guests. Each row
// shows the covers of what was bought, when it was placed, where it stands (returns included) and
// what it cost, with what was refunded under it.
export function OrderRows({ orders, timeZone }: { orders: OrderListRow[]; timeZone: string }) {
  const now = new Date();
  return (
    <ul className="divide-y divide-line">
      {orders.map((order) => {
        const status = orderStatus(order);
        const arriving = order.deliveryAt && order.deliveryAt > now && order.latestEvent !== "delivered";
        const refunded = order.returns?.refundedCents ?? 0;
        return (
          <li key={order.id}>
            <Link href={`/orders/${order.id}`} className="group flex items-center gap-4 py-4 sm:gap-5">
              <CoverStack covers={order.covers} />
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
                  <span className="font-semibold group-hover:underline">Order {orderNumber(order.id)}</span>
                  {order.totalCents !== null && <span className="font-bold tabular-nums">{formatPrice(order.totalCents)}</span>}
                </span>
                <span className="mt-0.5 block truncate text-[0.9375rem] text-ink-soft">
                  {order.firstTitle}
                  {order.itemCount > 1 && <span className="text-muted"> and {order.itemCount - 1} more</span>}
                </span>
                <span className="mt-1.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 text-sm text-muted">
                  <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className={TONE_CLASS[status.tone]}>{status.label}</span>
                    <span>
                      {arriving ? `Arrives ${when(order.deliveryAt!, "by", timeZone)}` : order.paidAt ? `Placed on ${formatDate(order.paidAt, timeZone)}` : null}
                    </span>
                  </span>
                  {refunded > 0 && <span className="font-semibold text-ink-soft tabular-nums">{formatPrice(refunded)} refunded</span>}
                </span>
              </span>
              <ChevronRightIcon className="size-5 shrink-0 text-muted transition-transform group-hover:translate-x-0.5" />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

// Up to three covers of an order, fanned out a little like books put down on a counter.
export function CoverStack({ covers, size = "md" }: { covers: OrderCover[]; size?: "md" | "sm" }) {
  const width = size === "md" ? "w-11 sm:w-12" : "w-9";
  return (
    <span className={`relative flex shrink-0 items-end ${size === "md" ? "h-[4.75rem] w-[5.75rem] sm:h-20 sm:w-24" : "h-14 w-16"}`} aria-hidden="true">
      {covers.slice(0, 3).map((cover, index, all) => (
        <span
          key={cover.id}
          className={`absolute bottom-0 block ${width} shadow-sm`}
          style={{
            left: `${all.length === 1 ? 22 : index * (all.length === 2 ? 38 : 26)}%`,
            transform: `rotate(${all.length === 1 ? 0 : (index - (all.length - 1) / 2) * 5}deg)`,
            zIndex: 3 - index,
          }}
        >
          <BookCover id={cover.id} title={cover.title} author={cover.author ?? undefined} src={cover.coverUrl} isbn={cover.isbn} />
        </span>
      ))}
    </span>
  );
}
