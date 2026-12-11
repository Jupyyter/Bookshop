import Link from "next/link";
import { BookCover } from "@/components/book-cover";
import { Price } from "@/components/price";
import { Rating } from "@/components/rating";
import { AVAILABILITY_LABEL, authorLine, type BookCard, bookPath, discountPercent } from "@/lib/books";

// A book, small. Two shapes, built from the same parts:
//   <ShelfBook>  on a shelf: cover, title, author, price
//   <GridBook>   in a list of results: the same plus rating, format and availability

function Sticker({ book }: { book: BookCard }) {
  const percent = discountPercent(book);
  if (percent === 0) return null;
  return (
    <span className="sticker absolute -top-2 -left-1.5 z-10">
      −{percent}%<span className="sr-only"> off</span>
    </span>
  );
}

export function ShelfBook({ book }: { book: BookCard }) {
  return (
    <article>
      {/* One link around cover and words: one stop for the Tab key, one big target for a thumb. */}
      <Link href={bookPath(book)} className="group relative block">
        <Sticker book={book} />
        <BookCover id={book.id} title={book.title} author={book.authors[0]} src={book.coverUrl} isbn={book.isbn} className="transition-transform duration-200 group-hover:-translate-y-1" />
        <span className="cover-below block">
          <span className="line-clamp-2 font-serif text-[0.95rem] leading-snug font-semibold group-hover:underline">{book.title}</span>
          <span className="mt-0.5 block truncate text-sm text-muted">{authorLine(book.authors)}</span>
        </span>
      </Link>
      <p className="mt-1.5">
        <Price book={book} />
      </p>
    </article>
  );
}

export function GridBook({ book }: { book: BookCard }) {
  return (
    // The whole card opens the book's page: the title's link is stretched over the card (its ::after
    // covers it), so there is one link for the keyboard and one big target for a mouse or a thumb.
    <article className="group relative flex w-full min-w-0 flex-col">
      <div className="relative transition-transform duration-200 group-hover:-translate-y-1">
        <Sticker book={book} />
        {/* Always the cover as it is: a book that is out of stock says so in words under its price. */}
        <BookCover id={book.id} title={book.title} author={book.authors[0]} src={book.coverUrl} isbn={book.isbn} />
        {book.bestseller && <span className="absolute bottom-2 left-0 rounded-r-sm bg-ink px-2 py-0.5 text-xs font-semibold text-white">Bestseller</span>}
      </div>
      <p className="mt-3 line-clamp-2 font-serif leading-snug font-semibold group-hover:underline">
        <Link
          href={bookPath(book)}
          className="after:absolute after:inset-0 after:z-20 after:rounded-sm focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-offset-4 focus-visible:after:outline-brand"
        >
          {book.title}
        </Link>
      </p>
      <p className="mt-0.5 truncate text-sm text-muted">{authorLine(book.authors)}</p>
      <p className="mt-1 flex min-h-5 flex-wrap items-center gap-x-2 text-sm text-muted">
        <Rating rating={book.rating} count={book.ratingsCount} />
        <span>{book.format}</span>
      </p>
      <p className="mt-2">
        <Price book={book} />
      </p>
      <p className={`mt-0.5 text-sm ${book.availability === "in_stock" ? "text-ok" : book.availability === "supplier" ? "text-warn" : "text-muted"}`}>
        {AVAILABILITY_LABEL[book.availability]}
      </p>
    </article>
  );
}
