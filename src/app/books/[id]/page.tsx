import { desc } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { Suspense } from "react";
import { AddToCartButton } from "@/components/add-to-cart-button";
import { BookCover } from "@/components/book-cover";
import { BookGallery } from "@/components/book-gallery";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { CompareToggle } from "@/components/compare";
import { DeliveryPromise } from "@/components/delivery-promise";
import { CheckIcon, LockIcon, ReturnIcon, TruckIcon } from "@/components/icons";
import { Price } from "@/components/price";
import { Rating } from "@/components/rating";
import { Shelf, ShelfSkeleton } from "@/components/shelf";
import { WishlistButton } from "@/components/wishlist-button";
import { db } from "@/db";
import { books } from "@/db/schema";
import {
  AGE_LABEL,
  authorLine,
  belongsToSeries,
  type Book,
  bookIdFromParam,
  bookPath,
  discountPercent,
  findCategory,
  getAuthorShelf,
  getAuthorSlugs,
  getBook,
  getSeriesShelf,
  getSeriesSlug,
  getSimilarShelf,
  MIN_SHELF_BOOKS,
  pickForShelf,
} from "@/lib/books";
import { formatPrice, SUPPLIER_WAIT } from "@/lib/pricing";
import { RETURN_WINDOW_DAYS } from "@/lib/return-rules";
import { getCurrentUser } from "@/lib/session";
import { isInWishlist } from "@/lib/wishlist";

type Props = PageProps<"/books/[id]">;

// Build the fifty most-read books ahead of time. Every other book is built on its first visit, then reused.
export async function generateStaticParams() {
  // While developing nothing is built ahead of time anyway (see the same note in c/[slug]/page.tsx).
  if (process.env.NODE_ENV === "development") return [{ id: "2657-to-kill-a-mockingbird" }];
  const rows = await db.select({ id: books.id, slug: books.slug }).from(books).orderBy(desc(books.ratingsCount)).limit(50);
  return rows.map((book) => ({ id: `${book.id}-${book.slug}` }));
}

// The browser tab title. Calling getBook twice is free: the second call hits the cache.
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const id = bookIdFromParam((await params).id);
  const book = id ? await getBook(id) : null;
  if (!book) return {};
  return {
    title: `${book.title}, by ${authorLine(book.authors)}`,
    description: book.description?.slice(0, 160),
    alternates: { canonical: bookPath(book) },
  };
}

// Not async: this part never waits for the URL, so it is shown instantly on every navigation.
export default function BookPage({ params }: Props) {
  return (
    <main className="wrap page">
      {/* Everything that depends on which book is in the URL waits inside this boundary. */}
      <Suspense fallback={<BookSkeleton />}>
        <BookView params={params} />
      </Suspense>
    </main>
  );
}

async function BookView({ params }: Pick<Props, "params">) {
  const param = (await params).id;
  const id = bookIdFromParam(param);
  const book = id ? await getBook(id) : null;
  if (!book) notFound();
  // One address per book: /books/3 or an old title in the link is sent on to the real one.
  if (param !== `${book.id}-${book.slug}`) permanentRedirect(bookPath(book));

  const [category, authorSlugs, seriesSlug] = await Promise.all([
    findCategory(book.primaryCategory),
    getAuthorSlugs(book.authors),
    book.series ? getSeriesSlug(book.series) : null,
  ]);
  const percent = discountPercent(book);
  const buyable = book.availability !== "out_of_stock";

  return (
    <>
      <Breadcrumbs
        trail={
          category
            ? [...(category.parent ? [{ href: `/c/${category.parent.slug}`, label: category.parent.name }] : []), { href: `/c/${category.slug}`, label: category.name }]
            : []
        }
      />

      {/* Wide: the pictures, the book's particulars beside them (no taller than the cover) and the
          box that sells on the right; the description runs underneath. Narrow: one column, in the
          same order, so the particulars come right after the pictures. */}
      <div className="mt-5 grid gap-x-10 gap-y-8 md:grid-cols-[minmax(0,16rem)_minmax(0,1fr)] lg:grid-cols-[minmax(0,19rem)_minmax(0,1fr)] xl:grid-cols-[minmax(0,19rem)_minmax(0,1fr)_21rem]">
        <div className="mx-auto w-full max-w-[15rem] md:max-w-none">
          <BookGallery
            id={book.id}
            title={book.title}
            author={book.authors[0]}
            coverUrl={book.coverUrl}
            isbn={book.isbn}
            blurb={blurbOf(book.description)}
            publisher={book.publisher}
            pages={book.pages}
            format={book.format}
            sticker={
              percent > 0 ? (
                <span className="sticker absolute -top-3 -left-3 z-10 px-2.5 py-1.5 text-lg">
                  −{percent}%<span className="sr-only"> off</span>
                </span>
              ) : undefined
            }
          />
        </div>

        <div className="min-w-0">
          {book.bestseller && <p className="mb-2 inline-block rounded-sm bg-ink px-2 py-0.5 text-sm font-semibold text-white">Bestseller</p>}
          <h1 className="font-serif text-3xl leading-tight font-semibold tracking-tight sm:text-4xl">{book.title}</h1>
          <p className="mt-2 text-lg text-ink-soft">
            by{" "}
            {book.authors.map((name, index) => (
              <span key={name}>
                {index > 0 && (index === book.authors.length - 1 ? " and " : ", ")}
                {authorSlugs[name] ? (
                  <Link href={`/author/${authorSlugs[name]}`} className="link font-semibold">
                    {name}
                  </Link>
                ) : (
                  name
                )}
              </span>
            ))}
          </p>
          {book.series && (
            <p className="mt-1 text-ink-soft">
              {book.seriesNumber ? `${book.seriesNumber.includes("-") ? "Volumes" : "Book"} ${book.seriesNumber} of ` : "Part of "}
              {seriesSlug ? (
                <Link href={`/series/${seriesSlug}`} className="link">
                  {book.series}
                </Link>
              ) : (
                book.series
              )}
            </p>
          )}
          <Suspense fallback={null}>
            <SeriesStrip book={book} seriesSlug={seriesSlug} />
          </Suspense>
          {book.rating !== null && (
            <p className="mt-3">
              <Rating rating={book.rating} count={book.ratingsCount} detailed />
            </p>
          )}

          <h2 className="sr-only">Details</h2>
          <Details book={book} />
        </div>

        {/* The box that sells: price, availability, the buttons. Beside the text on wide screens, under the cover otherwise. */}
        <aside className="panel h-fit md:col-span-2 xl:sticky xl:top-[calc(var(--header-bar)+1.5rem)] xl:col-span-1 xl:col-start-3 xl:row-span-2 xl:row-start-1" aria-label="Buy this book">
          <p>
            <Price book={book} size="lg" />
          </p>
          {percent > 0 && (
            <p className="mt-1 text-[0.9375rem] font-semibold text-sale">
              You save {formatPrice(book.listPriceCents - book.priceCents)} ({percent}%)
            </p>
          )}

          <Availability book={book} />

          <div className="mt-5">
            {buyable ? (
              <AddToCartButton bookId={book.id} title={book.title} />
            ) : (
              <p className="notice">This book can&apos;t be ordered right now. Save it to your wishlist to find it again later.</p>
            )}
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-3">
            {/* Whether it's saved depends on who is looking, so only this small part waits for the visitor. */}
            <Suspense fallback={<span className="skeleton inline-block h-11 w-28" />}>
              <SavedState book={book} />
            </Suspense>
            <CompareToggle bookId={book.id} title={book.title} />
          </div>

          <ul className="mt-6 space-y-2.5 border-t border-line pt-5 text-[0.9375rem] text-ink-soft">
            <li className="flex gap-3">
              <TruckIcon className="mt-0.5 size-5 text-brand" />
              <span>
                <Suspense fallback="Delivery to more than 200 countries.">
                  <DeliveryPromise />
                </Suspense>
              </span>
            </li>
            <li className="flex gap-3">
              <ReturnIcon className="mt-0.5 size-5 text-brand" />
              <span>{RETURN_WINDOW_DAYS} days to send it back.</span>
            </li>
            <li className="flex gap-3">
              <LockIcon className="mt-0.5 size-5 text-brand" />
              <span>Pay by card on Stripe&apos;s secure page.</span>
            </li>
          </ul>
        </aside>

        {(book.description || book.awards.length > 0) && (
          <div className="min-w-0 space-y-8 md:col-span-2">
            {book.description && (
              <section aria-labelledby="about">
                <h2 id="about" className="section-title border-b-[3px] border-ink pb-2">
                  About this book
                </h2>
                <p className="mt-4 max-w-[70ch] font-serif text-[1.0625rem] leading-[1.7] whitespace-pre-line text-ink">{book.description}</p>
              </section>
            )}
            {book.awards.length > 0 && (
              <section aria-labelledby="awards">
                <h2 id="awards" className="section-title border-b-[3px] border-ink pb-2">
                  Awards and nominations
                </h2>
                <ul className="mt-4 grid gap-x-8 gap-y-2 text-[0.9375rem] sm:grid-cols-2">
                  {book.awards.map((award) => (
                    <li key={award} className="flex gap-2.5">
                      <CheckIcon className="mt-0.5 size-4 shrink-0 text-brand" />
                      {award}
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        )}
      </div>

      <div className="mt-14 space-y-12">
        <Suspense fallback={<ShelfSkeleton />}>
          <MoreShelves book={book} seriesSlug={seriesSlug} authorSlug={authorSlugs[book.authors[0]] ?? null} categoryName={category?.name ?? null} />
        </Suspense>
      </div>
    </>
  );
}

// What "in stock" means for this book, in words a buyer can plan around.
function Availability({ book }: { book: Book }) {
  if (book.availability === "in_stock") {
    return (
      <p className="mt-4 text-[0.9375rem]">
        <span className="tag tag-ok">
          <CheckIcon className="size-4" />
          In stock
        </span>
        {book.stock <= 5 && <strong className="ml-2 text-sale">Only {book.stock} left</strong>}
        <span className="mt-2 block text-ink-soft">On our shelves, packed within a day of your order.</span>
      </p>
    );
  }
  if (book.availability === "supplier") {
    return (
      <p className="mt-4 text-[0.9375rem]">
        <span className="tag tag-warn">Ordered on request</span>
        <span className="mt-2 block text-ink-soft">We get this book from the publisher when you order it, which adds about {SUPPLIER_WAIT} before it ships.</span>
      </p>
    );
  }
  return (
    <p className="mt-4">
      <span className="tag">Out of stock</span>
    </p>
  );
}

// The particulars, two to a row so they fit beside the cover. The author and the series are not
// repeated here: they are already right under the title.
function Details({ book }: { book: Book }) {
  const rows: [string, React.ReactNode][] = [
    ["Publisher", book.publisher],
    ["This edition", book.publishYear],
    ["First published", book.firstPublishYear && book.firstPublishYear !== book.publishYear ? book.firstPublishYear : null],
    ["Language", book.language],
    ["Cover type", book.format],
    ["Pages", book.pages],
    ["Recommended age", AGE_LABEL[book.ageGroup]],
    ["ISBN", book.isbn],
    ["Illustrated by", book.illustrators.length > 0 ? book.illustrators.join(", ") : null],
    ["Translated by", book.translators.length > 0 ? book.translators.join(", ") : null],
  ];

  return (
    <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-3 border-t border-line pt-5">
      {rows
        .filter(([, value]) => value !== null && value !== undefined && value !== "")
        .map(([label, value]) => (
          <div key={label} className="min-w-0">
            <dt className="text-sm text-muted">{label}</dt>
            <dd className="text-[0.9375rem] break-words">{value}</dd>
          </div>
        ))}
    </dl>
  );
}

// The start of the description, for the drawn back cover: up to about 420 characters, ending at
// the end of a sentence when there is one close by.
function blurbOf(description: string | null): string | null {
  if (!description) return null;
  const text = description.replace(/\s+/g, " ").trim();
  if (text.length <= 420) return text;
  const cut = text.slice(0, 420);
  const sentence = cut.lastIndexOf(". ");
  return sentence > 200 ? cut.slice(0, sentence + 1) : `${cut.slice(0, cut.lastIndexOf(" "))}…`;
}

// The other books of a short series, as small covers right under "Book 2 of …". A series with
// MIN_SHELF_BOOKS or more gets a whole shelf further down instead (see MoreShelves).
async function SeriesStrip({ book, seriesSlug }: { book: Book; seriesSlug: string | null }) {
  if (!book.series) return null;
  const others = await getSeriesShelf(book.series, book.id);
  if (others.length === 0 || others.length >= MIN_SHELF_BOOKS) return null;
  return (
    <div className="mt-3 flex flex-wrap items-end gap-x-4 gap-y-2">
      <ul className="flex items-end gap-2" aria-label={`Other books of ${book.series}`}>
        {others.map((other) => (
          <li key={other.id}>
            <Link href={bookPath(other)} title={other.title} className="group block w-11 sm:w-12">
              <BookCover id={other.id} title={other.title} author={other.authors[0]} src={other.coverUrl} isbn={other.isbn} alt={other.title} className="transition-transform duration-150 group-hover:-translate-y-0.5" />
            </Link>
          </li>
        ))}
      </ul>
      {seriesSlug && (
        <Link href={`/series/${seriesSlug}`} className="link pb-0.5 text-[0.9375rem]">
          The whole series
        </Link>
      )}
    </div>
  );
}

// The shelves under the book: the rest of its series, more by the author, and similar books.
// Every shelf needs MIN_SHELF_BOOKS books to be shown (a short series is shown as small covers
// under the title instead, see SeriesStrip).
async function MoreShelves({ book, seriesSlug, authorSlug, categoryName }: { book: Book; seriesSlug: string | null; authorSlug: string | null; categoryName: string | null }) {
  const author = book.authors[0];
  const [series, byAuthor, similar] = await Promise.all([
    book.series ? getSeriesShelf(book.series, book.id) : [],
    // More than the shelf shows: the books of this series are taken out below.
    author ? getAuthorShelf(author, book.id, 40) : [],
    getSimilarShelf({ id: book.id, primaryCategory: book.primaryCategory, ageGroup: book.ageGroup, language: book.language }),
  ]);

  // A book appears on one shelf only: the series first, then the author, then the rest. "More by"
  // leaves out the whole series, other editions of it included ("Rurouni Kenshin, Vol. 1 #1-3"),
  // because the series shelf, or the covers under the title, already show it.
  const shown = new Set<string>([book.id]);
  for (const other of series) shown.add(other.id);
  const authorBooks = byAuthor.filter((other) => !shown.has(other.id) && !(book.series && belongsToSeries(other, book.series))).slice(0, 14);
  for (const other of authorBooks) shown.add(other.id);

  return (
    <>
      {book.series && <Shelf title={/^the /i.test(book.series) ? `${book.series} series` : `The ${book.series} series`} books={series} href={seriesSlug ? `/series/${seriesSlug}` : undefined} hrefLabel="See the whole series" />}
      <Shelf title={`More by ${author}`} books={authorBooks} href={authorSlug ? `/author/${authorSlug}` : undefined} hrefLabel={`See all books by ${author}`} />
      <Shelf
        title={categoryName ? `More in ${categoryName}` : "You might also like"}
        books={pickForShelf(similar, 14, shown)}
        href={categoryName ? `/c/${book.primaryCategory}` : undefined}
        hrefLabel={categoryName ? `See all in ${categoryName}` : undefined}
      />
    </>
  );
}

async function SavedState({ book }: { book: Book }) {
  const user = await getCurrentUser();
  const saved = user ? await isInWishlist(user.id, book.id) : false;
  return <WishlistButton bookId={book.id} returnTo={bookPath(book)} initiallySaved={saved} signedIn={Boolean(user)} />;
}

// Grey placeholder blocks shaped like the real page, so nothing jumps around when the book loads.
function BookSkeleton() {
  return (
    <div className="mt-5 grid gap-10 md:grid-cols-[minmax(0,17rem)_minmax(0,1fr)]" aria-hidden="true">
      <div className="cover skeleton mx-auto max-w-64 md:max-w-none" />
      <div>
        <div className="skeleton h-10 w-3/4" />
        <div className="skeleton mt-3 h-6 w-1/3" />
        <div className="skeleton mt-5 h-5 w-1/2" />
        <div className="skeleton mt-8 h-40" />
      </div>
    </div>
  );
}
