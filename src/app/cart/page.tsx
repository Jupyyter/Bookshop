import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { updateQuantity } from "@/app/actions/cart";
import { saveForLater } from "@/app/actions/wishlist";
import { BookCover } from "@/components/book-cover";
import { LockIcon } from "@/components/icons";
import { Shelf } from "@/components/shelf";
import { AVAILABILITY_LABEL, authorLine, bookPath, pickForShelf } from "@/lib/books";
import { getCollectionShelf, getCollectionStats } from "@/lib/collections";
import { readCartLines } from "@/lib/cart";
import { countryName, deliveryZoneOf } from "@/lib/countries";
import { DELIVERY, formatPrice, shippingCentsFor } from "@/lib/pricing";
import { getCurrentUser } from "@/lib/session";
import { likelyDeliveryCountry } from "@/lib/visitor";

export const metadata: Metadata = { title: "Your cart", robots: { index: false } };

export default function CartPage() {
  return (
    <main className="wrap page">
      <h1 className="page-title">Your cart</h1>
      <Suspense fallback={<div className="skeleton mt-6 h-72" />}>
        <CartContents />
      </Suspense>
    </main>
  );
}

async function CartContents() {
  // Prices and stock come from the database as they are right now. The cart itself only holds
  // book IDs and quantities, so a visitor can't change what they pay.
  const [lines, user] = await Promise.all([readCartLines(), getCurrentUser()]);

  if (lines.length === 0) {
    return (
      <div className="mt-6">
        <p className="lead">Your cart is empty. Here are two good places to start filling it.</p>
        <p className="mt-6 flex flex-wrap gap-3">
          <Link href="/c/bestsellers" className="btn btn-primary">
            Browse the bestsellers
          </Link>
          <Link href="/c/deals" className="btn btn-secondary">
            See the deals
          </Link>
        </p>
        <div className="mt-14">
          <EmptyCartDeals />
        </div>
      </div>
    );
  }

  const subtotal = lines.reduce((sum, line) => sum + (line.problem === "out-of-stock" ? 0 : line.lineTotalCents), 0);
  const blocked = lines.some((line) => line.problem);
  // Delivery as it would be to the likeliest country; the checkout prices the real address.
  const country = await likelyDeliveryCountry(user?.id);
  const standardShipping = shippingCentsFor("standard", subtotal, country);
  const freeFromCents = DELIVERY[deliveryZoneOf(country)].standard.freeFromCents;
  const missingForFree = freeFromCents === null ? 0 : freeFromCents - subtotal;

  return (
    <div className="mt-6 grid gap-x-10 gap-y-8 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
      <ul className="divide-y divide-line border-y border-line">
        {lines.map(({ book, quantity, lineTotalCents, limit, problem }) => (
          <li key={book.id} className="flex gap-4 py-5">
            <Link href={bookPath(book)} className="block w-20 shrink-0 self-start sm:w-24" tabIndex={-1} aria-hidden="true">
              <BookCover id={book.id} title={book.title} author={book.authors[0]} src={book.coverUrl} isbn={book.isbn} />
            </Link>

            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-1">
                <div className="min-w-0">
                  <Link href={bookPath(book)} className="font-serif text-lg leading-snug font-semibold hover:underline">
                    {book.title}
                  </Link>
                  <p className="text-[0.9375rem] text-muted">
                    {authorLine(book.authors)}, {book.format.toLowerCase()}
                  </p>
                </div>
                <p className="text-right">
                  <span className="block text-lg font-bold tabular-nums">{formatPrice(lineTotalCents)}</span>
                  {quantity > 1 && <span className="block text-sm text-muted tabular-nums">{formatPrice(book.priceCents)} each</span>}
                </p>
              </div>

              {problem === "out-of-stock" ? (
                <p className="notice notice-error w-fit py-1.5 text-sm font-medium">This book sold out since you added it. Remove it to continue.</p>
              ) : problem === "too-many" ? (
                <p className="notice notice-error w-fit py-1.5 text-sm font-medium">
                  Only {limit} {limit === 1 ? "copy is" : "copies are"} left. Lower the quantity to continue.
                </p>
              ) : (
                <p className={`text-sm ${book.availability === "in_stock" ? "text-ok" : "text-warn"}`}>{AVAILABILITY_LABEL[book.availability]}</p>
              )}

              {/* A plain form: works even before the page's JavaScript has loaded. */}
              <form action={updateQuantity} className="mt-auto flex flex-wrap items-center gap-x-5 gap-y-2 pt-1">
                <input type="hidden" name="bookId" value={book.id} />
                <span className="inline-flex items-center rounded-md border border-ink/25">
                  <button name="quantity" value={quantity - 1} aria-label={`One copy less of ${book.title}`} className="grid size-10 cursor-pointer place-items-center rounded-l-md text-lg hover:bg-mist">
                    −
                  </button>
                  <span className="min-w-9 text-center font-semibold tabular-nums" aria-label={`Quantity: ${quantity}`}>
                    {quantity}
                  </span>
                  <button
                    name="quantity"
                    value={quantity + 1}
                    disabled={quantity >= limit}
                    aria-label={`One copy more of ${book.title}`}
                    className="grid size-10 cursor-pointer place-items-center rounded-r-md text-lg hover:bg-mist disabled:cursor-not-allowed disabled:opacity-35"
                  >
                    +
                  </button>
                </span>
                <button name="quantity" value={0} className="btn-text">
                  Remove
                </button>
                {user && (
                  // formAction sends this one button's click to a different action than the rest of the form.
                  <button formAction={saveForLater} className="btn-text">
                    Save for later
                  </button>
                )}
              </form>
            </div>
          </li>
        ))}
      </ul>

      <aside className="panel lg:sticky lg:top-[calc(var(--header-bar)+1.5rem)]" aria-label="Summary">
        <h2 className="section-title">Summary</h2>
        <dl className="mt-4 space-y-1.5 text-[0.9375rem]">
          <div className="flex justify-between text-ink-soft">
            <dt>Books</dt>
            <dd className="tabular-nums">{formatPrice(subtotal)}</dd>
          </div>
          <div className="flex justify-between text-ink-soft">
            <dt>Standard delivery to {countryName(country)}</dt>
            <dd className="tabular-nums">{standardShipping === 0 ? "Free" : formatPrice(standardShipping)}</dd>
          </div>
          <div className="flex justify-between border-t border-line pt-2 text-lg font-bold">
            <dt>Total</dt>
            <dd className="tabular-nums">{formatPrice(subtotal + standardShipping)}</dd>
          </div>
        </dl>

        {missingForFree > 0 ? (
          <p className="notice mt-4 text-sm">
            Add <strong>{formatPrice(missingForFree)}</strong> more and standard delivery is free.
          </p>
        ) : (
          <p className="notice notice-ok mt-4 text-sm">Your order qualifies for free standard delivery.</p>
        )}

        {blocked ? (
          <p className="notice notice-error mt-4 text-sm font-medium">Sort out the books marked in red to continue to the checkout.</p>
        ) : (
          <Link href="/checkout" className="btn btn-buy btn-block mt-5 min-h-12 text-base">
            <LockIcon />
            Go to checkout
          </Link>
        )}
        <p className="mt-3 text-sm text-muted">You choose the address (in any of more than 200 countries) and the delivery method next, and check the whole order before paying.</p>
        {!user && (
          <p className="mt-3 text-sm text-muted">
            <Link href="/sign-in?next=/cart" className="link">
              Sign in
            </Link>{" "}
            to use your saved addresses, or continue as a guest.
          </p>
        )}
      </aside>
    </div>
  );
}

// Under an empty cart: today's deals on a shelf, so the page offers something to start with.
async function EmptyCartDeals() {
  const [deals, stats] = await Promise.all([getCollectionShelf("deals", 60), getCollectionStats()]);
  return <Shelf title={`Deals: up to ${stats.maxDiscount}% off`} books={pickForShelf(deals, 14, new Set())} href="/c/deals" hrefLabel="See all deals" />;
}
