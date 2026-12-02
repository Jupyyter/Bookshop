import Link from "next/link";
import { ChevronRightIcon } from "@/components/icons";
import { progressFor } from "@/lib/courier";
import { formatDate } from "@/lib/dates";
import { type listOrdersForUser, orderNumber } from "@/lib/orders";
import { formatPrice } from "@/lib/pricing";

type Row = Awaited<ReturnType<typeof listOrdersForUser>>[number];

// A list of orders, one row each: on the account page, and on the orders page for guests.
export function OrderRows({ orders, timeZone, compact = false }: { orders: Row[]; timeZone: string; compact?: boolean }) {
  return (
    <ul className={`divide-y divide-line ${compact ? "" : "border-y border-line"}`}>
      {orders.map((order) => {
        const progress = progressFor(order.latestEvent);
        return (
          <li key={order.id}>
            {compact ? (
              // In a narrow box: number and total on the first line, date, books and status under them.
              <Link href={`/orders/${order.id}`} className="group block py-2 text-[0.9375rem]">
                <span className="flex items-baseline justify-between gap-3">
                  <span className="font-semibold whitespace-nowrap group-hover:underline">Order {orderNumber(order.id)}</span>
                  {order.totalCents !== null && <span className="font-bold tabular-nums">{formatPrice(order.totalCents)}</span>}
                </span>
                <span className="mt-0.5 flex items-center justify-between gap-3">
                  <span className="min-w-0 truncate text-sm text-muted">
                    {order.paidAt && `${formatDate(order.paidAt, timeZone)}, `}
                    {order.firstTitle}
                    {order.itemCount > 1 && ` and ${order.itemCount - 1} more`}
                  </span>
                  <span className={`tag shrink-0 ${progress.step === 4 ? "tag-ok" : ""}`}>{progress.label}</span>
                </span>
              </Link>
            ) : (
              <Link href={`/orders/${order.id}`} className="group flex items-center gap-4 py-4">
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold group-hover:underline">
                    Order {orderNumber(order.id)}
                    {order.paidAt && <span className="font-normal text-muted">, {formatDate(order.paidAt, timeZone)}</span>}
                  </span>
                  <span className="block truncate text-[0.9375rem] text-ink-soft">
                    {order.firstTitle}
                    {order.itemCount > 1 && ` and ${order.itemCount - 1} more`}
                  </span>
                </span>
                <span className="text-right">
                  {order.totalCents !== null && <span className="block font-bold tabular-nums">{formatPrice(order.totalCents)}</span>}
                  <span className={`tag mt-1 ${progress.step === 4 ? "tag-ok" : ""}`}>{progress.label}</span>
                </span>
                <ChevronRightIcon className="size-5 text-muted" />
              </Link>
            )}
          </li>
        );
      })}
    </ul>
  );
}
