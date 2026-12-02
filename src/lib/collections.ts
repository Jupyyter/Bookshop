import { type SQL, sql } from "drizzle-orm";
import { cacheLife, cacheTag } from "next/cache";
import { db } from "@/db";
import { books } from "@/db/schema";
import { type BookCard, cardColumns } from "@/lib/books";

// Collections are shelves made by a rule instead of a genre: "everything reduced", "every first
// book of a series". They get a page of their own (/c/deals) exactly like a category.

export type Collection = {
  slug: string;
  name: string;
  blurb: string;
  where: SQL;
};

export const COLLECTIONS: Collection[] = [
  {
    slug: "bestsellers",
    name: "Bestsellers",
    blurb: "The books our readers come back for: the most read titles in the shop.",
    where: sql`${books.bestseller}`,
  },
  {
    slug: "new-releases",
    name: "Latest releases",
    blurb: "The most recent editions on our shelves.",
    // "Recent" follows the catalogue: the two newest years we stock.
    where: sql`${books.publishYear} >= (select max(publish_year) - 1 from books)`,
  },
  {
    slug: "deals",
    name: "Deals",
    blurb: "Every book that currently costs less than its list price.",
    where: sql`${books.priceCents} < ${books.listPriceCents}`,
  },
  {
    slug: "award-winners",
    name: "Award winners",
    blurb: "Books that won or were shortlisted for a literary prize.",
    where: sql`cardinality(${books.awards}) > 0`,
  },
  {
    slug: "start-a-series",
    name: "Start a series",
    blurb: "Book one of every series we stock.",
    where: sql`${books.seriesNumber} = '1'`,
  },
  {
    slug: "short-reads",
    name: "Short reads",
    blurb: "Under 200 pages: finished in a weekend.",
    where: sql`${books.pages} < 200 and ${books.ageGroup} in ('13-17', 'adult')`,
  },
  {
    slug: "top-rated",
    name: "Top rated",
    blurb: "Rated 4.3 stars or more by at least five thousand readers.",
    where: sql`${books.rating} >= 4.3 and ${books.ratingsCount} >= 5000`,
  },
];

export function findCollection(slug: string): Collection | null {
  return COLLECTIONS.find((collection) => collection.slug === slug) ?? null;
}

// The books a collection puts on a shelf (the home page shows a dozen of them).
export async function getCollectionShelf(slug: string, limit = 60): Promise<BookCard[]> {
  "use cache";
  cacheLife("hours");
  cacheTag("catalogue");

  const collection = findCollection(slug);
  if (!collection) return [];
  // Newest first for the latest releases; everywhere else, the most read first.
  const order = slug === "new-releases" ? sql`${books.publishYear} desc, ${books.ratingsCount} desc` : sql`${books.ratingsCount} desc`;
  return db
    .select(cardColumns)
    .from(books)
    .where(sql`(${collection.where}) and ${books.availability} <> 'out_of_stock' and ${books.coverUrl} is not null and coalesce(${books.language}, 'English') = 'English'`)
    .orderBy(order)
    .limit(limit);
}

// How many books each collection holds, and the biggest discount in the shop: the numbers the
// home page quotes ("up to 40% off").
export async function getCollectionStats(): Promise<{ counts: Record<string, number>; maxDiscount: number }> {
  "use cache";
  cacheLife("hours");
  cacheTag("catalogue");

  const counts = sql.join(
    COLLECTIONS.map((collection, index) => sql`count(*) filter (where ${collection.where})::int as ${sql.raw(`c${index}`)}`),
    sql`, `,
  );
  // The same rounding as discountPercent() in lib/books.ts, so the headline matches the stickers.
  const result = await db.execute(sql`
    select ${counts},
      coalesce(max(round((1 - ${books.priceCents}::numeric / ${books.listPriceCents}) * 100)) filter (where ${books.priceCents} < ${books.listPriceCents}), 0)::int as max_discount
    from books`);
  const row = result.rows[0] as Record<string, number>;
  return {
    counts: Object.fromEntries(COLLECTIONS.map((collection, index) => [collection.slug, Number(row[`c${index}`])])),
    maxDiscount: Number(row.max_discount),
  };
}
