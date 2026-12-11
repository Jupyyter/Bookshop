import { asc, eq, inArray, sql } from "drizzle-orm";
import { cacheLife, cacheTag } from "next/cache";
import { db } from "@/db";
import { type AGE_GROUPS, type AVAILABILITY, authors, type Book, books, categories, seriesTable } from "@/db/schema";

// Reading the catalogue. The books live in our own database (filled by `npm run db:seed`), so
// nothing here waits on another website.
//
// Functions that start with "use cache" keep their answer for a while and reuse it for every
// visitor: the catalogue only changes when someone buys the last copy of a book or the seed runs.

export type Availability = (typeof AVAILABILITY)[number];
export type AgeGroup = (typeof AGE_GROUPS)[number];
export type { Book };

// What a book needs wherever it's shown small: on a shelf, in a results grid, in the cart.
export const cardColumns = {
  id: books.id,
  slug: books.slug,
  title: books.title,
  authors: books.authors,
  coverUrl: books.coverUrl,
  isbn: books.isbn, // only used to look for a cover elsewhere when the usual picture is missing
  priceCents: books.priceCents,
  listPriceCents: books.listPriceCents,
  availability: books.availability,
  stock: books.stock,
  bestseller: books.bestseller,
  rating: books.rating,
  ratingsCount: books.ratingsCount,
  format: books.format,
  series: books.series,
  seriesNumber: books.seriesNumber,
};
export type BookCard = Pick<Book, keyof typeof cardColumns>;

// ---------- addresses of pages ----------

// A book's page: /books/2767052-the-hunger-games. Only the number matters; the words after it are
// there for people (and search engines) reading the link.
export function bookPath(book: { id: string; slug: string }): string {
  return `/books/${book.id}-${book.slug}`;
}

export function isBookId(value: unknown): value is string {
  return typeof value === "string" && /^[0-9]{1,12}$/.test(value);
}

// "2767052-the-hunger-games" → "2767052". Anything that doesn't start with a number is not a book.
export function bookIdFromParam(param: string): string | null {
  return param.match(/^([0-9]{1,12})(?:-|$)/)?.[1] ?? null;
}

// ---------- wording shared by every page ----------

export const AVAILABILITY_LABEL: Record<Availability, string> = {
  in_stock: "In stock",
  supplier: "Ships in 3–5 working days",
  out_of_stock: "Out of stock",
};

export const AGE_LABEL: Record<AgeGroup, string> = {
  "0-5": "0–5 years",
  "6-8": "6–8 years",
  "9-12": "9–12 years",
  "13-17": "13–17 years",
  adult: "Adults",
};

export function discountPercent(book: { priceCents: number; listPriceCents: number }): number {
  if (book.listPriceCents <= book.priceCents) return 0;
  return Math.round((1 - book.priceCents / book.listPriceCents) * 100);
}

// "J.R.R. Tolkien", "Neil Gaiman and Terry Pratchett", "A, B and C".
export function authorLine(names: string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

// ---------- one book ----------

export async function getBook(id: string): Promise<Book | null> {
  "use cache";
  cacheLife("minutes"); // short, because the page shows the price and how many copies are left
  cacheTag(`book-${id}`);

  const [book] = await db.select().from(books).where(eq(books.id, id));
  return book ?? null;
}

// Fresh from the database every time, for the places where the price or the stock decides
// something: the cart, the checkout, the wishlist.
export async function getBookCards(ids: string[]): Promise<Map<string, BookCard>> {
  const wanted = [...new Set(ids.filter(isBookId))];
  if (wanted.length === 0) return new Map();
  const rows = await db.select(cardColumns).from(books).where(inArray(books.id, wanted));
  return new Map(rows.map((row) => [row.id, row]));
}

// The pages of the people who made the book: name → address of their page.
export async function getAuthorSlugs(names: string[]): Promise<Record<string, string>> {
  "use cache";
  cacheLife("days");
  if (names.length === 0) return {};
  const rows = await db.select({ name: authors.name, slug: authors.slug }).from(authors).where(inArray(authors.name, names));
  return Object.fromEntries(rows.map((row) => [row.name, row.slug]));
}

export async function getAuthorBySlug(slug: string) {
  "use cache";
  cacheLife("days");
  const [author] = await db.select().from(authors).where(eq(authors.slug, slug));
  return author ?? null;
}

export async function getSeriesBySlug(slug: string) {
  "use cache";
  cacheLife("days");
  const [series] = await db.select().from(seriesTable).where(eq(seriesTable.slug, slug));
  return series ?? null;
}

export async function getSeriesSlug(name: string): Promise<string | null> {
  "use cache";
  cacheLife("days");
  const [series] = await db.select({ slug: seriesTable.slug }).from(seriesTable).where(eq(seriesTable.name, name));
  return series?.slug ?? null;
}

// ---------- categories ----------

export type Category = { slug: string; name: string; bookCount: number };
export type Department = Category & { categories: Category[] };

// The whole menu: five departments, each with its categories, in the order the seed gave them.
export async function getDepartments(): Promise<Department[]> {
  "use cache";
  cacheLife("days");
  cacheTag("categories");

  const rows = await db.select().from(categories).orderBy(asc(categories.position));
  return rows
    .filter((row) => !row.parentSlug)
    .map((department) => ({
      slug: department.slug,
      name: department.name,
      bookCount: department.bookCount,
      categories: rows
        .filter((row) => row.parentSlug === department.slug && row.bookCount > 0)
        .map((row) => ({ slug: row.slug, name: row.name, bookCount: row.bookCount })),
    }));
}

// A category together with where it sits: its department (if it has one) and its own sub-categories.
export async function findCategory(slug: string) {
  const departments = await getDepartments();
  for (const department of departments) {
    if (department.slug === slug) return { ...department, parent: null as Category | null };
    const category = department.categories.find((candidate) => candidate.slug === slug);
    if (category) return { ...category, categories: [] as Category[], parent: department as Category };
  }
  return null;
}

// ---------- shelves ----------

// The fewest books a shelf is drawn with. A row has room for about eight covers on a wide screen:
// with fewer than six it is mostly empty board, so it isn't shown at all.
export const MIN_SHELF_BOOKS = 6;

// "Rurouni Kenshin" and "Rurouni Kenshin: Meiji Swordsman Romantic Story - VIZBIG Edition" are the
// same story: the catalogue spells some editions' series out in full. Two names belong to the same
// series when one, simplified, starts with the other (as whole words).
const seriesKey = (name: string) =>
  name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/^the\s+/, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

export function sameSeries(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return false;
  const [x, y] = [seriesKey(a), seriesKey(b)];
  if (!x || !y) return false;
  const [short, long] = x.length <= y.length ? [x, y] : [y, x];
  return long === short || long.startsWith(`${short} `);
}

// A book of this series, even when its own series field is empty or spelled differently: its
// series matches, or its title starts with the series' name ("Rurouni Kenshin, Vol. 1 #1-3").
export function belongsToSeries(book: Pick<BookCard, "series" | "title">, series: string): boolean {
  if (sameSeries(book.series, series)) return true;
  const title = seriesKey(book.title);
  const name = seriesKey(series);
  return name.length > 0 && (title === name || title.startsWith(`${name} `));
}

// The books for one shelf: the most read ones that can be bought right now, at most one per series
// and two per author (otherwise the fantasy shelf would be seven Harry Potters), skipping the books
// already shown on a shelf higher up the same page.
export function pickForShelf(candidates: BookCard[], size: number, alreadyShown: Set<string>): BookCard[] {
  const picked: BookCard[] = [];
  const seriesSeen = new Set<string>();
  const perAuthor = new Map<string, number>();
  for (const book of candidates) {
    if (picked.length >= size) break;
    if (alreadyShown.has(book.id)) continue;
    const author = book.authors[0] ?? "";
    if (book.series && seriesSeen.has(book.series)) continue;
    if ((perAuthor.get(author) ?? 0) >= 2) continue;
    if (book.series) seriesSeen.add(book.series);
    perAuthor.set(author, (perAuthor.get(author) ?? 0) + 1);
    picked.push(book);
  }
  for (const book of picked) alreadyShown.add(book.id);
  return picked;
}

// The same rules for a whole page with several sections (the home page): no book twice, one book
// per series on the whole page, and at most two books by the same author. Call the returned
// function once per section, in order of importance: earlier sections get first pick.
export function createPicker() {
  const ids = new Set<string>();
  const series = new Set<string>();
  const perAuthor = new Map<string, number>();
  return (candidates: BookCard[], size: number): BookCard[] => {
    const picked: BookCard[] = [];
    for (const book of candidates) {
      if (picked.length >= size) break;
      const author = book.authors[0] ?? "";
      if (ids.has(book.id) || (book.series && series.has(book.series)) || (perAuthor.get(author) ?? 0) >= 2) continue;
      ids.add(book.id);
      if (book.series) series.add(book.series);
      perAuthor.set(author, (perAuthor.get(author) ?? 0) + 1);
      picked.push(book);
    }
    return picked;
  };
}

const buyable = sql`${books.availability} <> 'out_of_stock'`;
const mostRead = sql`${books.ratingsCount} desc`;

// Books whose MAIN shelf is this category (so the same famous book doesn't lead every shelf).
export async function getCategoryShelf(slug: string, limit = 60): Promise<BookCard[]> {
  "use cache";
  cacheLife("hours");
  cacheTag("catalogue");
  return db
    .select(cardColumns)
    .from(books)
    // A genre shelf shows English editions (other languages have shelves of their own: "in-romanian"…).
    .where(
      sql`${buyable} and case when ${slug}::text like 'in-%'
            then ${books.categorySlugs} @> array[${slug}]::text[]
            else ${books.primaryCategory} = ${slug} and coalesce(${books.language}, 'English') = 'English' end`,
    )
    .orderBy(mostRead)
    .limit(limit);
}

export async function getAuthorShelf(name: string, exceptId: string, limit = 14): Promise<BookCard[]> {
  "use cache";
  cacheLife("hours");
  cacheTag("catalogue");
  return db
    .select(cardColumns)
    .from(books)
    .where(sql`${books.authors} @> array[${name}]::text[] and ${books.id} <> ${exceptId}`)
    .orderBy(mostRead)
    .limit(limit);
}

// A series in reading order: 1, 2, 2.5, 3… Books without a number come last.
export const seriesOrder = sql`substring(${books.seriesNumber} from '^[0-9]+(?:\\.[0-9]+)?')::numeric asc nulls last, ${books.publishYear} asc nulls last`;

export async function getSeriesShelf(series: string, exceptId: string, limit = 20): Promise<BookCard[]> {
  "use cache";
  cacheLife("hours");
  cacheTag("catalogue");
  return db
    .select(cardColumns)
    .from(books)
    .where(sql`${books.series} = ${series} and ${books.id} <> ${exceptId}`)
    .orderBy(seriesOrder)
    .limit(limit);
}

// "Readers of this also liked": well-read books from the same main category and age group.
export async function getSimilarShelf(book: Pick<Book, "id" | "primaryCategory" | "ageGroup" | "language">, limit = 40): Promise<BookCard[]> {
  "use cache";
  cacheLife("hours");
  cacheTag("catalogue");
  return db
    .select(cardColumns)
    .from(books)
    .where(
      sql`${books.primaryCategory} = ${book.primaryCategory} and ${books.ageGroup} = ${book.ageGroup}
          and ${books.language} is not distinct from ${book.language} and ${books.id} <> ${book.id} and ${buyable}`,
    )
    // Not simply the most read (that would be the same dozen books on every page of a category):
    // a different, stable slice of the popular ones for each book.
    .orderBy(sql`(${books.ratingsCount} > 20000) desc, md5(${books.id} || ${book.id})`)
    .limit(limit);
}

export async function countAuthors(): Promise<number> {
  "use cache";
  cacheLife("days");
  cacheTag("catalogue");
  const [row] = await db.select({ total: sql<number>`count(*)::int` }).from(authors);
  return row.total;
}

export async function countBooks(): Promise<number> {
  "use cache";
  cacheLife("days");
  cacheTag("catalogue");
  const [row] = await db.select({ total: sql<number>`count(*)::int` }).from(books);
  return row.total;
}
