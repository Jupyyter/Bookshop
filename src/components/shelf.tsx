import Link from "next/link";
import { ShelfBook } from "@/components/book-card";
import { DragScroller } from "@/components/drag-scroller";
import { type BookCard, MIN_SHELF_BOOKS } from "@/lib/books";

// A shelf: a heading, a link to everything behind it, and a row of books standing on a board.
// (The board itself is drawn by the .shelf class in globals.css; the row can be dragged with the
// mouse, see drag-scroller.tsx.) With fewer than MIN_SHELF_BOOKS books it isn't drawn at all.
export function Shelf({
  title,
  books,
  href,
  hrefLabel,
  note,
  min = MIN_SHELF_BOOKS,
}: {
  title: string;
  books: BookCard[];
  href?: string;
  hrefLabel?: string;
  note?: string;
  min?: number;
}) {
  if (books.length === 0 || books.length < min) return null;
  const id = `shelf-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  return (
    <section aria-labelledby={id}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h2 id={id} className="section-title">
          {title}
        </h2>
        {href && (
          <Link href={href} className="link text-[0.9375rem] font-semibold">
            {hrefLabel ?? "See all"}
          </Link>
        )}
      </div>
      {note && <p className="mt-1 text-[0.9375rem] text-muted">{note}</p>}
      {/* tabIndex lets keyboard users scroll the row with the arrow keys. */}
      <DragScroller className="shelf mt-3" tabIndex={0} role="group" aria-labelledby={id}>
        {books.map((book) => (
          <ShelfBook key={book.id} book={book} />
        ))}
      </DragScroller>
    </section>
  );
}

// The same outline in grey while the books are on their way.
export function ShelfSkeleton() {
  return (
    <div aria-hidden="true">
      <div className="skeleton h-7 w-48" />
      <div className="shelf mt-3">
        {Array.from({ length: 8 }, (_, index) => (
          <div key={index}>
            <div className="cover skeleton" />
            <div className="cover-below">
              <div className="skeleton h-4 w-full" />
              <div className="skeleton mt-2 h-4 w-2/3" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
