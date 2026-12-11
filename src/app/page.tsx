import { cacheLife, cacheTag } from "next/cache";
import Link from "next/link";
import { AddToCartButton } from "@/components/add-to-cart-button";
import { BookCover } from "@/components/book-cover";
import { DragScroller } from "@/components/drag-scroller";
import { LockIcon, ReturnIcon, TruckIcon } from "@/components/icons";
import { Price } from "@/components/price";
import { Shelf } from "@/components/shelf";
import { authorLine, type BookCard, bookPath, countBooks, createPicker, discountPercent } from "@/lib/books";
import { type Collection, findCollection, getBookOfTheWeekCandidates, getCollectionShelf, getCollectionStats } from "@/lib/collections";
import { DELIVERY, FREE_DELIVERY_FROM_CENTS, formatPrice } from "@/lib/pricing";
import { RETURN_WINDOW_DAYS } from "@/lib/return-rules";
import { SITE_NAME } from "@/lib/site";

// The home page, top to bottom:
//   1. the book of the week, on a bookplate pasted on the shop's marbled endpaper
//   2. the shop's three promises (delivery, returns, payment)
//   3. the ten bestsellers, ranked
//   4. the deals, on a band of their own
//   5. four collections, as tiles
// Every section shows different books: a book, or a book from the same series, appears only once.

// The collections shown as tiles at the bottom, in this order.
const TILES = ["new-releases", "award-winners", "start-a-series", "short-reads"];

const whole = new Intl.NumberFormat("en");

// The page is the same for every visitor, so it is built once and reused (for a few hours, or until
// the catalogue changes). Only the header's cart and account are personal.
export default async function Home() {
  "use cache";
  cacheLife("hours");
  cacheTag("catalogue");

  const [total, stats, bestsellers, candidates, deals, ...tilePools] = await Promise.all([
    countBooks(),
    getCollectionStats(),
    getCollectionShelf("bestsellers"),
    getBookOfTheWeekCandidates(),
    getCollectionShelf("deals", 120),
    ...TILES.map((slug) => getCollectionShelf(slug, 40)),
  ]);

  // The ranking gets first pick, so it stays a true top ten; then the book of the week (a new one
  // every Monday); the other sections take what's left.
  const pick = createPicker();
  const topTen = pick(bestsellers, 10);
  const [featured] = pick(candidates, 1) as typeof candidates;
  const onSale = pick(deals, 14);
  const tiles = TILES.flatMap((slug, index) => {
    const collection = findCollection(slug);
    return collection ? [{ collection, books: pick(tilePools[index], 3), count: stats.counts[slug] ?? 0 }] : [];
  });

  return (
    <main>
      <h1 className="sr-only">
        {SITE_NAME}: {whole.format(total)} books, delivered worldwide
      </h1>

      {featured && <BookOfTheWeek book={featured} />}

      <section aria-label="Shopping with us" className="border-b border-line">
        <ul className="wrap grid gap-x-10 gap-y-5 py-6 sm:grid-cols-3">
          <Pledge icon={<TruckIcon className="size-7" />} title={`Free delivery from ${formatPrice(FREE_DELIVERY_FROM_CENTS)}`}>
            Anywhere in Europe ({formatPrice(DELIVERY.world.standard.freeFromCents!)} to the rest of the world), tracked to your door.
          </Pledge>
          <Pledge icon={<ReturnIcon className="size-7" />} title={`${RETURN_WINDOW_DAYS} days to change your mind`}>
            Start a return from your order page and get your money back on the same card.
          </Pledge>
          <Pledge icon={<LockIcon className="size-7" />} title="Card payments by Stripe">
            You pay on Stripe&apos;s page. Your card number never reaches our servers.
          </Pledge>
        </ul>
      </section>

      <div className="wrap pt-12">
        <TopTen books={topTen} />
      </div>

      <div className="mt-14 bg-marker-tint py-10 sm:py-12">
        <div className="wrap">
          <Shelf
            title={`Deals: up to ${stats.maxDiscount}% off`}
            note={`${whole.format(stats.counts.deals ?? 0)} books cost less than their list price.`}
            books={onSale}
            href="/c/deals"
            hrefLabel="See all deals"
          />
        </div>
      </div>

      <section aria-labelledby="collections" className="wrap pt-14">
        <h2 id="collections" className="section-title">
          Collections
        </h2>
        <ul className="mt-5 grid grid-cols-2 gap-3 sm:gap-5 xl:grid-cols-4">
          {tiles.map((tile) => (
            <CollectionTile key={tile.collection.slug} {...tile} />
          ))}
        </ul>
      </section>
    </main>
  );
}

// The start of a description, for a few lines of text: whole sentences, up to about `length`
// characters, or the words that fit followed by "…".
function excerpt(text: string, length = 300): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= length) return clean;
  const cut = clean.slice(0, length);
  const sentence = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "), cut.lastIndexOf("? "));
  return sentence > length * 0.45 ? cut.slice(0, sentence + 1) : `${cut.slice(0, cut.lastIndexOf(" "))}…`;
}

// The book of the week: its details on a bookplate, its cover standing beside it, both on the
// shop's endpaper. On a phone the cover comes first, then the bookplate under it.
function BookOfTheWeek({ book }: { book: BookCard & { description: string } }) {
  const percent = discountPercent(book);
  return (
    <section aria-labelledby="book-of-the-week" className="endpaper">
      <div className="wrap grid items-center gap-x-16 gap-y-8 py-10 sm:py-14 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.75fr)] lg:py-16">
        <div className="bookplate order-2 w-full max-w-2xl lg:order-1">
          <h2 id="book-of-the-week" className="font-serif text-lg font-normal text-ink-soft italic">
            Book of the week
          </h2>
          <p className="mt-2 font-serif text-[2.125rem] leading-[1.05] font-semibold tracking-tight text-balance sm:text-5xl">
            <Link href={bookPath(book)} className="decoration-2 underline-offset-4 hover:underline">
              {book.title}
            </Link>
          </p>
          <p className="mt-2 text-lg text-ink-soft">by {authorLine(book.authors)}</p>
          <p className="mt-4 line-clamp-3 max-w-[60ch] font-serif text-[1.0625rem] leading-[1.65] sm:mt-5 sm:line-clamp-4">{excerpt(book.description)}</p>
          <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-4 border-t border-ink/10 pt-6">
            <Price book={book} size="lg" />
            <AddToCartButton bookId={book.id} title={book.title} />
            <Link href={bookPath(book)} className="link font-semibold">
              More about the book
            </Link>
          </div>
        </div>

        <div className="order-1 flex justify-center lg:order-2">
          <Link href={bookPath(book)} tabIndex={-1} aria-hidden="true" className="book-lifted relative block w-32 -rotate-3 transition-transform duration-300 hover:-rotate-1 sm:w-48 lg:w-64">
            {percent > 0 && (
              <span className="sticker absolute -top-3 -left-3 z-10 px-2 py-1 text-base">
                −{percent}%
              </span>
            )}
            <BookCover id={book.id} title={book.title} author={book.authors[0]} src={book.coverUrl} isbn={book.isbn} eager />
          </Link>
        </div>
      </div>
    </section>
  );
}

function Pledge({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <li className="flex gap-4">
      <span className="text-brand">{icon}</span>
      <p className="text-[0.9375rem] text-ink-soft">
        <strong className="block text-base text-ink">{title}</strong>
        {children}
      </p>
    </li>
  );
}

// The ten most read books, each with its place in the ranking as a big outlined numeral.
function TopTen({ books }: { books: BookCard[] }) {
  return (
    <section aria-labelledby="bestsellers">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h2 id="bestsellers" className="section-title">
          Bestsellers
        </h2>
        <Link href="/c/bestsellers" className="link text-[0.9375rem] font-semibold">
          See all bestsellers
        </Link>
      </div>
      <p className="mt-1 text-[0.9375rem] text-muted">The ten most read books in the shop.</p>
      {/* role="list": some screen readers drop the list (and so the ranking) when the numbers are hidden. */}
      <DragScroller as="ol" role="list" className="mt-4 flex snap-x gap-3 overflow-x-auto pb-4" tabIndex={0} aria-labelledby="bestsellers">
        {books.map((book, index) => (
          <li key={book.id} className="group relative flex shrink-0 snap-start flex-col">
            <div className="flex items-end">
              <span className="rank -mr-4 select-none sm:-mr-5" aria-hidden="true">
                {index + 1}
              </span>
              <span className="relative z-10 block w-[7rem] transition-transform duration-200 group-hover:-translate-y-1 sm:w-[8.25rem]">
                <BookCover id={book.id} title={book.title} author={book.authors[0]} src={book.coverUrl} />
              </span>
            </div>
            <div className="mt-3 w-[7rem] self-end sm:w-[8.25rem]">
              <p className="line-clamp-2 font-serif text-[0.95rem] leading-snug font-semibold group-hover:underline">
                <Link
                  href={bookPath(book)}
                  className="after:absolute after:inset-0 after:z-20 after:rounded-sm focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-offset-4 focus-visible:after:outline-brand"
                >
                  {book.title}
                </Link>
              </p>
              <p className="mt-0.5 truncate text-sm text-muted">{authorLine(book.authors)}</p>
              <p className="mt-1.5">
                <Price book={book} />
              </p>
            </div>
          </li>
        ))}
      </DragScroller>
    </section>
  );
}

// A collection as a tile: three of its covers fanned out like books spread on a table.
const FAN = ["left-[4%] -rotate-[7deg]", "left-1/2 z-10 -translate-x-1/2", "right-[4%] rotate-[7deg]"];

function CollectionTile({ collection, books, count }: { collection: Collection; books: BookCard[]; count: number }) {
  return (
    <li className="group relative flex flex-col rounded-lg bg-mist p-3 transition-colors hover:bg-brand-tint sm:p-5">
      <div className="relative mx-auto h-28 w-full max-w-64 sm:h-36" aria-hidden="true">
        {books.map((book, index) => (
          <span key={book.id} className={`absolute bottom-0 block w-[4.25rem] origin-bottom shadow-lift transition-transform duration-200 sm:w-[5.5rem] ${FAN[index]}`}>
            <BookCover id={book.id} title={book.title} author={book.authors[0]} src={book.coverUrl} />
          </span>
        ))}
      </div>
      <h3 className="mt-4 font-serif text-lg font-semibold group-hover:underline sm:mt-5 sm:text-xl">
        <Link
          href={`/c/${collection.slug}`}
          className="after:absolute after:inset-0 after:z-20 after:rounded-lg focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-brand"
        >
          {collection.name}
        </Link>
      </h3>
      <p className="mt-1 text-sm text-ink-soft sm:text-[0.9375rem]">{collection.blurb}</p>
      <p className="mt-auto pt-3 text-sm font-semibold text-brand">{whole.format(count)} books</p>
    </li>
  );
}
