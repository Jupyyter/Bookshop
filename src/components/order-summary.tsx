import Link from "next/link";
import { formatPrice } from "@/lib/pricing";

type Props = {
  order: {
    items: { bookId: string; title: string; quantity: number; unitPriceCents: number }[];
    subtotalCents: number;
    shippingCents: number | null;
    totalCents: number | null;
  };
};

// The list of books and the totals. Used on the confirmation page and on the order page.
export function OrderSummary({ order }: Props) {
  return (
    <>
      <ul className="divide-y divide-line border-y border-line">
        {order.items.map((item) => (
          <li key={item.bookId} className="flex justify-between gap-4 py-3">
            <span>
              {/* Books bought before the catalogue changed keep their title but have no page any more. */}
              {/^\d+$/.test(item.bookId) ? (
                <Link href={`/books/${item.bookId}`} className="font-semibold hover:underline">
                  {item.title}
                </Link>
              ) : (
                <span className="font-semibold">{item.title}</span>
              )}
              <span className="block text-sm text-muted">
                {item.quantity} × {formatPrice(item.unitPriceCents)}
              </span>
            </span>
            <span className="font-semibold tabular-nums">{formatPrice(item.unitPriceCents * item.quantity)}</span>
          </li>
        ))}
      </ul>

      <dl className="mt-4 ml-auto max-w-xs space-y-1.5 text-[0.9375rem]">
        <div className="flex justify-between text-ink-soft">
          <dt>Books</dt>
          <dd className="tabular-nums">{formatPrice(order.subtotalCents)}</dd>
        </div>
        <div className="flex justify-between text-ink-soft">
          <dt>Delivery</dt>
          <dd className="tabular-nums">{order.shippingCents === null ? "—" : order.shippingCents === 0 ? "Free" : formatPrice(order.shippingCents)}</dd>
        </div>
        <div className="flex justify-between border-t border-line pt-2 text-lg font-bold">
          <dt>Total paid</dt>
          <dd className="tabular-nums">{order.totalCents !== null ? formatPrice(order.totalCents) : "—"}</dd>
        </div>
      </dl>
    </>
  );
}
