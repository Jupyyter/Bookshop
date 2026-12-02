import { StarIcon } from "@/components/icons";

const whole = new Intl.NumberFormat("en");
const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });

// Reader ratings come with the book data, from Goodreads. They are shown as what they are:
// nobody has rated anything on this shop.
export function Rating({ rating, count, detailed = false }: { rating: number | null; count: number; detailed?: boolean }) {
  if (!rating || count < 5) return null;
  if (detailed) {
    return (
      <span className="inline-flex flex-wrap items-center gap-x-1.5 text-[0.9375rem] text-ink-soft">
        <StarIcon className="size-4 text-marker-dark" />
        <strong className="text-ink">{rating.toFixed(2)}</strong>
        <span>out of 5, from {whole.format(count)} ratings on Goodreads</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-sm text-muted" title={`${rating.toFixed(2)} out of 5 from ${whole.format(count)} Goodreads ratings`}>
      <StarIcon className="size-3.5 text-marker-dark" />
      <span className="font-semibold text-ink-soft">{rating.toFixed(1)}</span>
      <span aria-hidden="true">({compact.format(count)})</span>
      <span className="sr-only">out of 5, from {whole.format(count)} Goodreads ratings</span>
    </span>
  );
}
