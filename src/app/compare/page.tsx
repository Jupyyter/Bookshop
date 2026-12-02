import { inArray } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AddToCartButton } from "@/components/add-to-cart-button";
import { BookCover } from "@/components/book-cover";
import { RemoveFromCompare } from "@/components/compare";
import { Price } from "@/components/price";
import { Rating } from "@/components/rating";
import { db } from "@/db";
import { books } from "@/db/schema";
import { AGE_LABEL, AVAILABILITY_LABEL, authorLine, type Book, bookPath, isBookId } from "@/lib/books";
import { MAX_COMPARE } from "@/lib/compare";

export const metadata: Metadata = { title: "Compare books", robots: { index: false } };

type Props = PageProps<"/compare">;

// The books to compare are in the address (/compare?ids=3,5907), so a comparison can be
// bookmarked or sent to someone, and needs no account.
export default function ComparePage({ searchParams }: Props) {
  return (
    <main className="wrap page">
      <h1 className="page-title">Compare books</h1>
      <Suspense fallback={<div className="skeleton mt-8 h-96" />}>
        <Comparison searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Comparison({ searchParams }: Pick<Props, "searchParams">) {
  const { ids } = await searchParams;
  // Only valid book IDs, no repeats, at most four: the address bar can contain anything.
  const wanted = [...new Set(String(ids ?? "").split(","))].filter(isBookId).slice(0, MAX_COMPARE);

  const found = wanted.length > 0 ? await db.select().from(books).where(inArray(books.id, wanted)) : [];
  // In the order they were picked, not the order the database happened to return them.
  const picked = wanted.flatMap((id) => found.filter((book) => book.id === id));

  if (picked.length < 2) {
    return (
      <div className="mt-6">
        <p className="lead">
          Tick <strong>Compare</strong> on two to four books (on their pages or in your wishlist), then press the button in the bar that appears at the bottom of the screen.
        </p>
        <Link href="/c/bestsellers" className="btn btn-primary mt-6">
          Browse the bestsellers
        </Link>
      </div>
    );
  }

  const cheapest = Math.min(...picked.map((book) => book.priceCents));
  const bestRating = Math.max(...picked.map((book) => book.rating ?? 0));
  const bookIds = picked.map((book) => book.id);
  const best = (isBest: boolean, label: string) => isBest && <span className="tag tag-ok mt-1 block w-fit">{label}</span>;

  // One row per property; each row knows how to show its value for one book.
  const rows: { label: string; show: (book: Book) => React.ReactNode }[] = [
    {
      label: "Price",
      show: (book) => (
        <>
          <Price book={book} />
          {best(book.priceCents === cheapest, "Lowest price")}
        </>
      ),
    },
    {
      label: "Availability",
      show: (book) => <span className={book.availability === "in_stock" ? "text-ok" : book.availability === "supplier" ? "text-warn" : "text-muted"}>{AVAILABILITY_LABEL[book.availability]}</span>,
    },
    {
      label: "Reader rating",
      show: (book) =>
        book.rating ? (
          <>
            <Rating rating={book.rating} count={book.ratingsCount} />
            {best(book.rating === bestRating, "Best rated")}
          </>
        ) : (
          <span className="text-muted">No ratings</span>
        ),
    },
    { label: "Author", show: (book) => authorLine(book.authors) },
    { label: "Series", show: (book) => (book.series ? `${book.series}${book.seriesNumber ? `, book ${book.seriesNumber}` : ""}` : "—") },
    { label: "Cover type", show: (book) => book.format },
    { label: "Pages", show: (book) => book.pages ?? "—" },
    { label: "Language", show: (book) => book.language ?? "—" },
    { label: "Publisher", show: (book) => book.publisher ?? "—" },
    { label: "This edition", show: (book) => book.publishYear ?? "—" },
    { label: "First published", show: (book) => book.firstPublishYear ?? book.publishYear ?? "—" },
    { label: "Recommended age", show: (book) => AGE_LABEL[book.ageGroup] },
    {
      label: "",
      show: (book) => (book.availability === "out_of_stock" ? <span className="text-muted">Can&apos;t be ordered right now</span> : <AddToCartButton bookId={book.id} title={book.title} compact />),
    },
  ];

  return (
    // On a phone the table scrolls sideways instead of squeezing four books into the screen.
    <div className="mt-8 overflow-x-auto">
      <table className="w-full min-w-[42rem] table-fixed border-collapse text-left text-[0.9375rem]">
        <thead>
          <tr>
            <td className="w-36" />
            {picked.map((book) => (
              <th key={book.id} scope="col" className="px-3 pb-4 align-top font-normal">
                <Link href={bookPath(book)} className="group block">
                  <span className="block w-28">
                    <BookCover id={book.id} title={book.title} author={book.authors[0]} src={book.coverUrl} isbn={book.isbn} />
                  </span>
                  <span className="mt-3 block font-serif text-base leading-snug font-semibold group-hover:underline">{book.title}</span>
                </Link>
                <RemoveFromCompare bookId={book.id} ids={bookIds} />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.label || "actions"} className="border-t border-line">
              <th scope="row" className="py-3 pr-3 align-top font-normal text-muted">
                {row.label}
              </th>
              {picked.map((book) => (
                <td key={book.id} className="px-3 py-3 align-top">
                  {row.show(book)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
