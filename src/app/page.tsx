import { cacheLife, cacheTag } from "next/cache";
import Link from "next/link";
import { BookCover } from "@/components/book-cover";
import { LockIcon, ReturnIcon, TruckIcon } from "@/components/icons";
import { Price } from "@/components/price";
import { Shelf } from "@/components/shelf";
import { authorLine, type BookCard, bookPath, countAuthors, countBooks, createPicker, getDepartments } from "@/lib/books";
import { type Collection, findCollection, getCollectionShelf, getCollectionStats } from "@/lib/collections";
import { DELIVERY, FREE_DELIVERY_FROM_CENTS, formatPrice } from "@/lib/pricing";
import { RETURN_WINDOW_DAYS } from "@/lib/return-rules";

// The home page, top to bottom:
//   1. a short welcome, with the top-rated books on a shelf
//   2. the shop's three promises (delivery, returns, payment)
//   3. the ten bestsellers, ranked
//   4. the deals
//   5. four more collections, as tiles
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

  const [total, authorCount, departments, stats, bestsellers, topRated, deals, ...tilePools] = await Promise.all([
    countBooks(),
    countAuthors(),
    getDepartments(),
    getCollectionStats(),
    getCollectionShelf("bestsellers"),
    getCollectionShelf("top-rated"),
    getCollectionShelf("deals", 120),
    ...TILES.map((slug) => getCollectionShelf(slug, 40)),
  ]);

  // The ranking gets first pick, so it stays a true top ten; the other sections take what's left.
  const pick = createPicker();
  const topTen = pick(bestsellers, 10);
  const favourites = pick(topRated, 4);
  const onSale = pick(deals, 14);
  const tiles = TILES.flatMap((slug, index) => {
    const collection = findCollection(slug);
    return collection ? [{ collection, books: pick(tilePools[index], 3), count: stats.counts[slug] ?? 0 }] : [];
  });

  // Books in English plus one shelf per other language.
  const languages = (departments.find((department) => department.slug === "world-languages")?.categories.length ?? 0) + 1;

  return (
    <main>
      <section className="bg-mist">
        <div className="wrap grid grid-cols-[minmax(0,1fr)] items-center gap-x-12 gap-y-8 py-9 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:py-12">
          <div>
            <h1 className="font-serif text-4xl leading-[1.08] font-semibold tracking-tight sm:text-5xl">
              {whole.format(total)} books, and room in the van for yours.
            </h1>
            <p className="mt-4 max-w-[48ch] text-lg text-ink-soft">
              Bestsellers, prize winners and books in {languages} languages, by more than {whole.format(Math.floor(authorCount / 1000) * 1000)} authors.
            </p>
            <p className="mt-6">
              <Link href="/c/deals" className="btn btn-primary">
                See the deals
              </Link>
            </p>
          </div>

          <div>
            <div className="flex items-baseline justify-between gap-4">
              <h2 className="font-serif text-lg font-semibold">Top rated by readers</h2>
              <Link href="/c/top-rated" className="link text-[0.9375rem] font-semibold">
                See all<span className="sr-only"> top rated books</span>
              </Link>
            </div>
            <ul className="shelf mt-2 [--cover-w:7rem] sm:[--cover-w:8.75rem]">
              {favourites.map((book) => (
                <li key={book.id}>
                  <Link href={bookPath(book)} className="group block" aria-label={`${book.title}, by ${authorLine(book.authors)}`}>
                    <BookCover id={book.id} title={book.title} author={book.authors[0]} src={book.coverUrl} eager className="transition-transform duration-200 group-hover:-translate-y-1" />
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <section aria-label="Shopping with us" className="border-b border-line">
        <ul className="wrap grid gap-x-10 gap-y-5 py-6 sm:grid-cols-3">
          <Pledge icon={<TruckIcon className="size-7" />} title={`Free delivery from ${formatPrice(FREE_DELIVERY_FROM_CENTS)}`}>
            Anywhere in Europe ({formatPrice(DELIVERY.world.standard.freeFromCents!)} to the rest of the world), with tracking on a map.
          </Pledge>
          <Pledge icon={<ReturnIcon className="size-7" />} title={`${RETURN_WINDOW_DAYS} days to change your mind`}>
            Start a return from your order page and get your money back on the same card.
          </Pledge>
          <Pledge icon={<LockIcon className="size-7" />} title="Card payments by Stripe">
            You pay on Stripe&apos;s page. Your card number never reaches our servers.
          </Pledge>
        </ul>
      </section>

      <div className="wrap space-y-14 pt-12">
        <TopTen books={topTen} />

        <Shelf
          title={`Deals: up to ${stats.maxDiscount}% off`}
          note={`${whole.format(stats.counts.deals ?? 0)} books cost less than their list price.`}
          books={onSale}
          href="/c/deals"
          hrefLabel="See all deals"
        />

        <section aria-labelledby="collections">
          <h2 id="collections" className="section-title">
            Collections
          </h2>
          <ul className="mt-5 grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
            {tiles.map((tile) => (
              <CollectionTile key={tile.collection.slug} {...tile} />
            ))}
          </ul>
        </section>
      </div>
    </main>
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
      <ol role="list" className="mt-4 flex snap-x gap-3 overflow-x-auto pb-4 [scrollbar-color:var(--color-line)_transparent] [scrollbar-width:thin]" tabIndex={0} aria-labelledby="bestsellers">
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
      </ol>
    </section>
  );
}

// A collection as a tile: three of its covers fanned out like books spread on a table.
const FAN = ["left-[6%] -rotate-[7deg]", "left-1/2 z-10 -translate-x-1/2", "right-[6%] rotate-[7deg]"];

function CollectionTile({ collection, books, count }: { collection: Collection; books: BookCard[]; count: number }) {
  return (
    <li className="group relative flex flex-col rounded-lg bg-mist p-5 transition-colors hover:bg-brand-tint">
      <div className="relative mx-auto h-36 w-full max-w-64" aria-hidden="true">
        {books.map((book, index) => (
          <span key={book.id} className={`absolute bottom-0 block w-[5.5rem] origin-bottom shadow-lift transition-transform duration-200 ${FAN[index]}`}>
            <BookCover id={book.id} title={book.title} author={book.authors[0]} src={book.coverUrl} />
          </span>
        ))}
      </div>
      <h3 className="mt-5 font-serif text-xl font-semibold group-hover:underline">
        <Link
          href={`/c/${collection.slug}`}
          className="after:absolute after:inset-0 after:z-20 after:rounded-lg focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-brand"
        >
          {collection.name}
        </Link>
      </h3>
      <p className="mt-1 text-[0.9375rem] text-ink-soft">{collection.blurb}</p>
      <p className="mt-auto pt-3 text-sm font-semibold text-brand">{whole.format(count)} books</p>
    </li>
  );
}
