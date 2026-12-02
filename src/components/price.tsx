import { discountPercent } from "@/lib/books";
import { formatPrice } from "@/lib/pricing";

// A price, the same way everywhere: what you pay in bold (in red when it's reduced), and next to
// it, crossed out, what the book normally costs.
export function Price({ book, size = "base" }: { book: { priceCents: number; listPriceCents: number }; size?: "base" | "lg" }) {
  const reduced = discountPercent(book) > 0;
  return (
    <span className="inline-flex flex-wrap items-baseline gap-x-2">
      <span className={`font-bold tabular-nums ${size === "lg" ? "text-3xl" : "text-base"} ${reduced ? "text-sale" : "text-ink"}`}>
        {reduced && <span className="sr-only">Now </span>}
        {formatPrice(book.priceCents)}
      </span>
      {reduced && (
        <span className={`text-muted tabular-nums ${size === "lg" ? "text-base" : "text-sm"}`}>
          <span className="sr-only">was </span>
          <s>{formatPrice(book.listPriceCents)}</s>
        </span>
      )}
    </span>
  );
}
