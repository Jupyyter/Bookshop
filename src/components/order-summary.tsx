import Link from "next/link";
import { BookCover } from "@/components/book-cover";
import { authorLine, bookPath } from "@/lib/books";
import { formatPrice } from "@/lib/pricing";

type Item = {
  bookId: string;
  title: string;
  quantity: number;
  unitPriceCents: number;
  // From the catalogue, when the book is still in it (see getOrderDetails in lib/orders.ts).
  slug?: string | null;
  authors?: string[] | null;
  coverUrl?: string | null;
  isbn?: string | null;
};

type Totals = { subtotalCents: number; shippingCents: number | null; totalCents: number | null };

// The books of an order, each with its cover: on the order page, the thank-you page and the
// receipt's screen version. `returned` says how many copies of each book were sent back.
export function OrderItems({ items, returned = {} }: { items: Item[]; returned?: Record<string, number> }) {
  return (
    <ul className="divide-y divide-line border-y border-line">
      {items.map((item) => {
        // Books bought before the catalogue changed keep their title but have no page any more.
        const href = item.slug ? bookPath({ id: item.bookId, slug: item.slug }) : null;
        const back = returned[item.bookId] ?? 0;
        return (
          <li key={item.bookId} className="flex gap-4 py-4">
            <span className="w-14 shrink-0 sm:w-16">
              {href ? (
                <Link href={href} tabIndex={-1} aria-hidden="true" className="block">
                  <BookCover id={item.bookId} title={item.title} author={item.authors?.[0]} src={item.coverUrl ?? null} isbn={item.isbn} />
                </Link>
              ) : (
                <BookCover id={item.bookId} title={item.title} author={item.authors?.[0]} src={item.coverUrl ?? null} isbn={item.isbn} />
              )}
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="flex items-start justify-between gap-4">
                <span className="min-w-0">
                  {href ? (
                    <Link href={href} className="font-serif leading-snug font-semibold hover:underline">
                      {item.title}
                    </Link>
                  ) : (
                    <span className="font-serif leading-snug font-semibold">{item.title}</span>
                  )}
                  {item.authors && item.authors.length > 0 && <span className="block truncate text-sm text-muted">{authorLine(item.authors)}</span>}
                </span>
                <span className="font-semibold tabular-nums">{formatPrice(item.unitPriceCents * item.quantity)}</span>
              </span>
              <span className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 pt-2 text-sm text-ink-soft">
                <span>
                  {item.quantity} × {formatPrice(item.unitPriceCents)}
                </span>
                {back > 0 && <span className="tag">{back === item.quantity ? "Returned" : `${back} of ${item.quantity} returned`}</span>}
              </span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

// Books, delivery and the total, plus what came back for returned books.
export function OrderTotals({ order, refundedCents = 0, className = "" }: { order: Totals; refundedCents?: number; className?: string }) {
  const total = order.totalCents ?? order.subtotalCents + (order.shippingCents ?? 0);
  return (
    <dl className={`space-y-1.5 text-[0.9375rem] ${className}`}>
      <div className="flex justify-between gap-4 text-ink-soft">
        <dt>Books</dt>
        <dd className="tabular-nums">{formatPrice(order.subtotalCents)}</dd>
      </div>
      <div className="flex justify-between gap-4 text-ink-soft">
        <dt>Delivery</dt>
        <dd className="tabular-nums">{order.shippingCents === null ? "—" : order.shippingCents === 0 ? "Free" : formatPrice(order.shippingCents)}</dd>
      </div>
      <div className="flex justify-between gap-4 border-t border-line pt-2 text-lg font-bold">
        <dt>Total paid</dt>
        <dd className="tabular-nums">{order.totalCents !== null ? formatPrice(order.totalCents) : "—"}</dd>
      </div>
      {refundedCents > 0 && (
        <>
          <div className="flex justify-between gap-4 text-ink-soft">
            <dt>Refunded</dt>
            <dd className="tabular-nums">−{formatPrice(refundedCents)}</dd>
          </div>
          <div className="flex justify-between gap-4 font-semibold">
            <dt>You paid in the end</dt>
            <dd className="tabular-nums">{formatPrice(total - refundedCents)}</dd>
          </div>
        </>
      )}
    </dl>
  );
}

// The list and the totals together (the thank-you page).
export function OrderSummary({ order }: { order: Totals & { items: Item[] } }) {
  return (
    <>
      <OrderItems items={order.items} />
      <OrderTotals order={order} className="mt-4 ml-auto max-w-xs" />
    </>
  );
}
