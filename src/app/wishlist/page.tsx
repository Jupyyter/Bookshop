import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { moveToCart, removeFromWishlist } from "@/app/actions/wishlist";
import { BookCover } from "@/components/book-cover";
import { CompareToggle } from "@/components/compare";
import { Price } from "@/components/price";
import { AVAILABILITY_LABEL, authorLine, bookPath, getBookCards } from "@/lib/books";
import { formatDate } from "@/lib/dates";
import { requireUser } from "@/lib/session";
import { listWishlist } from "@/lib/wishlist";
import { viewerTimeZone } from "@/lib/visitor";

export const metadata: Metadata = { title: "Your wishlist" };

export default function WishlistPage() {
  return (
    <main className="wrap page">
      <h1 className="page-title">Your wishlist</h1>
      <Suspense fallback={<div className="skeleton mt-8 h-64" />}>
        <Wishlist />
      </Suspense>
    </main>
  );
}

async function Wishlist() {
  const user = await requireUser("/wishlist");
  const [saved, timeZone] = await Promise.all([listWishlist(user.id), viewerTimeZone()]);

  if (saved.length === 0) {
    return (
      <div className="mt-6">
        <p className="lead">Nothing saved yet. Press Save on any book, or &quot;Save for later&quot; in your cart, and it waits for you here.</p>
        <Link href="/c/bestsellers" className="btn btn-primary mt-6">
          Browse the bestsellers
        </Link>
      </div>
    );
  }

  // Titles, covers and prices are looked up now, so they're always today's.
  const cards = await getBookCards(saved.map((item) => item.bookId));

  // A grid of books like every other list in the shop, each with what can be done with it.
  return (
    <ul className="mt-6 grid grid-cols-2 gap-x-5 gap-y-10 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
      {saved.map(({ bookId, addedAt }) => {
        const book = cards.get(bookId);
        if (!book) return null;
        const buyable = book.availability !== "out_of_stock";
        return (
          <li key={bookId} className="flex flex-col">
            <Link href={bookPath(book)} className="block" tabIndex={-1} aria-hidden="true">
              <BookCover id={book.id} title={book.title} author={book.authors[0]} src={book.coverUrl} isbn={book.isbn} />
            </Link>
            <Link href={bookPath(book)} className="mt-3 line-clamp-2 font-serif leading-snug font-semibold hover:underline">
              {book.title}
            </Link>
            <p className="truncate text-sm text-muted">{authorLine(book.authors)}</p>
            <div className="mt-1.5">
              <Price book={book} />
            </div>
            <p className="mt-1 text-sm text-muted">
              <span className={book.availability === "in_stock" ? "text-ok" : book.availability === "supplier" ? "text-warn" : ""}>{AVAILABILITY_LABEL[book.availability]}</span>
              <span className="block">Saved on {formatDate(addedAt, timeZone)}</span>
            </p>
            <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-2 pt-3">
              {buyable && (
                <form action={moveToCart}>
                  <input type="hidden" name="bookId" value={bookId} />
                  <button className="btn btn-buy btn-sm">Move to cart</button>
                </form>
              )}
              <form action={removeFromWishlist}>
                <input type="hidden" name="bookId" value={bookId} />
                <button className="btn-text">Remove</button>
              </form>
              <CompareToggle bookId={bookId} title={book.title} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
