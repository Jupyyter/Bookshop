import { type SQL, sql } from "drizzle-orm";
import { cacheLife, cacheTag } from "next/cache";
import { db } from "@/db";
import { books } from "@/db/schema";
import { AGE_LABEL, AVAILABILITY_LABEL, type BookCard, seriesOrder } from "@/lib/books";
import { findCollection } from "@/lib/collections";

// Every page that lists books (search results, a category, a collection, an author, a series) is
// the same thing underneath: a starting set of books (the "scope"), narrowed by the filters ticked
// in the sidebar, sorted, and cut into pages. This file does all of that, so those pages only
// differ in their heading.
//
// The filters and the address bar are the same thing: /search?q=dune&cover=Hardcover&lang=English
// means exactly "dune, hardcover, in English". A filtered page can be bookmarked, shared or reopened.

export type Scope =
  | { kind: "search"; q: string }
  | { kind: "category"; slug: string }
  | { kind: "collection"; slug: string }
  | { kind: "author"; name: string }
  | { kind: "series"; name: string };

export const SORTS = [
  { value: "smart", label: "Smart" },
  { value: "bestselling", label: "Bestselling" },
  { value: "price-asc", label: "Price, low to high" },
  { value: "price-desc", label: "Price, high to low" },
  { value: "newest", label: "Newest first" },
  { value: "rating", label: "Highest rated" },
  { value: "discount", label: "Biggest discount" },
  { value: "title", label: "Title, A to Z" },
] as const;
export type Sort = (typeof SORTS)[number]["value"];

export const PER_PAGE_CHOICES = [24, 48, 96] as const;
// A page number typed into the address is capped (?page=99999 asks nothing silly of the database),
// and the page links never offer a page past the cap. 2,000 pages of 24 is more than the whole
// catalogue, so every book can be reached page by page, out-of-stock ones at the end included.
const MAX_PAGE = 2000;
const MAX_VALUES_PER_FILTER = 12;
const FOUND_PER_FILTER = 8; // values per group that the search box in the filters shows

// ---------- small SQL helpers ----------

const and = (parts: SQL[]) => sql.join(parts, sql` and `);
const or = (parts: SQL[]) => sql`(${sql.join(parts, sql` or `)})`;
const textArray = (values: string[]) => sql`array[${sql.join(values.map((value) => sql`${value}`), sql`, `)}]::text[]`;

// The same folding the seed used for the search text: lowercase, no accents, no punctuation.
export function fold(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[’'`]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

// "harry pot" → 'harry:* & pot:*': every word must appear, and the last letters may still be missing
// ("pot" finds "potter"). Words are letters and digits only by now, so nothing typed can break the query.
function searchWords(q: string): string[] {
  return fold(q).split(" ").filter(Boolean).slice(0, 8);
}

// ---------- the filters ----------

type Option = { value: string; label: string; count: number };
type Bucket = { value: string; label: string; where: SQL };

type FacetDef = {
  key: string; // the name in the address bar
  label: string; // the group's heading in the filters, and the first half of "Author/…"
  where: (values: string[]) => SQL | null;
  options: (where: SQL, selected: string[], scope: Scope) => Promise<Option[]>;
  // The values whose names contain some text, for the search box in the filters. (Short lists,
  // like price ranges, are searched in the browser instead.)
  find?: (where: SQL, text: string) => Promise<Option[]>;
  // What a ticked value is called on the page: "€10 to €15" for "10-15". By default the value itself.
  labelOf?: (value: string) => string | undefined;
};

async function rowsOf(query: SQL): Promise<Record<string, unknown>[]> {
  return (await db.execute(query)).rows as Record<string, unknown>[];
}

// A filter over one column with a short list of values: language, binding, publisher…
function columnFacet(key: string, label: string, column: SQL, limit: number): FacetDef {
  return {
    key,
    label,
    where: (values) => sql`${column} in ${values}`,
    options: async (where, selected) => {
      // The ticked values come first, so they stay visible even when they aren't among the biggest.
      const ticked = selected.length > 0 ? sql`(${column} in ${selected}) desc,` : sql``;
      const rows = await rowsOf(sql`
        select ${column} as value, count(*)::int as n from books
        where ${where} and ${column} is not null
        group by 1 order by ${ticked} n desc, 1 limit ${limit}`);
      return rows.map((row) => ({ value: String(row.value), label: String(row.value), count: Number(row.n) }));
    },
    find: async (where, text) => {
      const rows = await rowsOf(sql`
        select ${column} as value, count(*)::int as n from books
        where ${where} and ${column} ilike ${`%${text}%`}
        group by 1 order by n desc, 1 limit ${FOUND_PER_FILTER}`);
      return rows.map((row) => ({ value: String(row.value), label: String(row.value), count: Number(row.n) }));
    },
  };
}

// A filter over a list column (a book can have several authors): matches books having ANY ticked name.
function listFacet(key: string, label: string, column: SQL, limit: number): FacetDef {
  return {
    key,
    label,
    where: (values) => sql`${column} && ${textArray(values)}`,
    options: async (where, selected) => {
      const ticked = selected.length > 0 ? sql`(v in ${selected}) desc,` : sql``;
      const rows = await rowsOf(sql`
        select v as value, count(*)::int as n from books, unnest(${column}) as v
        where ${where}
        group by 1 order by ${ticked} n desc, 1 limit ${limit}`);
      return rows.map((row) => ({ value: String(row.value), label: String(row.value), count: Number(row.n) }));
    },
    find: async (where, text) => {
      const rows = await rowsOf(sql`
        select v as value, count(*)::int as n from books, unnest(${column}) as v
        where ${where} and v ilike ${`%${text}%`}
        group by 1 order by n desc, 1 limit ${FOUND_PER_FILTER}`);
      return rows.map((row) => ({ value: String(row.value), label: String(row.value), count: Number(row.n) }));
    },
  };
}

// A filter with fixed choices, each defined by a condition: price ranges, decades, yes/no.
function bucketFacet(key: string, label: string, buckets: Bucket[]): FacetDef {
  return {
    key,
    label,
    where: (values) => {
      const chosen = buckets.filter((bucket) => values.includes(bucket.value));
      return chosen.length > 0 ? or(chosen.map((bucket) => bucket.where)) : null;
    },
    options: async (where) => {
      const counts = sql.join(
        buckets.map((bucket, index) => sql`count(*) filter (where ${bucket.where})::int as ${sql.raw(`b${index}`)}`),
        sql`, `,
      );
      const [row] = await rowsOf(sql`select ${counts} from books where ${where}`);
      return buckets.map((bucket, index) => ({ value: bucket.value, label: bucket.label, count: Number(row[`b${index}`]) }));
    },
    labelOf: (value) => buckets.find((bucket) => bucket.value === value)?.label,
  };
}

const price = (from: number, to?: number) =>
  to === undefined ? sql`${books.priceCents} >= ${from}` : sql`${books.priceCents} >= ${from} and ${books.priceCents} < ${to}`;
const years = (from: number, to: number) => sql`${books.publishYear} between ${from} and ${to}`;
const stars = (from: number, to: number) => sql`${books.rating} >= ${from} and ${books.rating} < ${to}`;

// Categories need their names (the books only carry slugs), and which ones make sense depends on
// where you are: inside "Fiction" you choose among its genres; elsewhere among all genres.
const categoryFacet: FacetDef = {
  key: "cat",
  label: "Category",
  where: (values) => sql`${books.categorySlugs} && ${textArray(values)}`,
  options: async (where, selected, scope) => {
    const here = scope.kind === "category" ? scope.slug : "";
    const ticked = selected.length > 0 ? sql`(c.slug in ${selected}) desc,` : sql``;
    const rows = await rowsOf(sql`
      select c.slug as value, c.name as label, count(*)::int as n
      from books cross join lateral unnest(${books.categorySlugs}) as s join categories c on c.slug = s
      where ${where} and c.parent_slug is not null and c.parent_slug <> 'world-languages' and c.slug <> ${here}
        and (c.parent_slug = ${here} or not exists (select 1 from categories d where d.slug = ${here} and d.parent_slug is null))
      group by 1, 2 order by ${ticked} n desc, 2 limit 40`);
    return rows.map((row) => ({ value: String(row.value), label: String(row.label), count: Number(row.n) }));
  },
  find: async (where, text) => {
    const rows = await rowsOf(sql`
      select c.slug as value, c.name as label, count(*)::int as n
      from books cross join lateral unnest(${books.categorySlugs}) as s join categories c on c.slug = s
      where ${where} and c.parent_slug is not null and c.parent_slug <> 'world-languages' and c.name ilike ${`%${text}%`}
      group by 1, 2 order by n desc, 2 limit ${FOUND_PER_FILTER}`);
    return rows.map((row) => ({ value: String(row.value), label: String(row.label), count: Number(row.n) }));
  },
};

// In the order they appear in the sidebar.
const FACETS: FacetDef[] = [
  bucketFacet(
    "stock",
    "Availability",
    (["in_stock", "supplier", "out_of_stock"] as const).map((value) => ({ value, label: AVAILABILITY_LABEL[value], where: sql`${books.availability} = ${value}` })),
  ),
  bucketFacet("sale", "Price reduced", [
    { value: "yes", label: "Yes", where: sql`${books.priceCents} < ${books.listPriceCents}` },
    { value: "no", label: "No", where: sql`${books.priceCents} >= ${books.listPriceCents}` },
  ]),
  bucketFacet("best", "Bestseller", [{ value: "yes", label: "Yes", where: sql`${books.bestseller}` }]),
  bucketFacet("price", "Price", [
    { value: "0-10", label: "Under €10", where: price(0, 1000) },
    { value: "10-15", label: "€10 to €15", where: price(1000, 1500) },
    { value: "15-20", label: "€15 to €20", where: price(1500, 2000) },
    { value: "20-30", label: "€20 to €30", where: price(2000, 3000) },
    { value: "30-", label: "€30 and over", where: price(3000) },
  ]),
  categoryFacet,
  bucketFacet(
    "age",
    "Recommended age",
    (["0-5", "6-8", "9-12", "13-17", "adult"] as const).map((value) => ({ value, label: AGE_LABEL[value], where: sql`${books.ageGroup} = ${value}` })),
  ),
  columnFacet("lang", "Language", sql`${books.language}`, 16),
  listFacet("author", "Author", sql`${books.authors}`, 16),
  bucketFacet("year", "Published", [
    { value: "2020s", label: "2020 and later", where: sql`${books.publishYear} >= 2020` },
    { value: "2010s", label: "2010 to 2019", where: years(2010, 2019) },
    { value: "2000s", label: "2000 to 2009", where: years(2000, 2009) },
    { value: "1990s", label: "1990 to 1999", where: years(1990, 1999) },
    { value: "1980s", label: "1980 to 1989", where: years(1980, 1989) },
    { value: "older", label: "Before 1980", where: sql`${books.publishYear} < 1980` },
  ]),
  columnFacet("publisher", "Publisher", sql`${books.publisher}`, 16),
  columnFacet("cover", "Cover type", sql`${books.format}`, 7),
  columnFacet("series", "Series", sql`${books.series}`, 16),
  bucketFacet("rating", "Reader rating", [
    { value: "4.5", label: "4.5 stars and up", where: sql`${books.rating} >= 4.5` },
    { value: "4", label: "4 to 4.5 stars", where: stars(4, 4.5) },
    { value: "3.5", label: "3.5 to 4 stars", where: stars(3.5, 4) },
    { value: "3", label: "Under 3.5 stars", where: sql`${books.rating} < 3.5` },
  ]),
  bucketFacet("award", "Award winner", [{ value: "yes", label: "Yes", where: sql`cardinality(${books.awards}) > 0` }]),
  listFacet("translator", "Translator", sql`${books.translators}`, 10),
  listFacet("illustrator", "Illustrator", sql`${books.illustrators}`, 10),
];

export const FILTER_KEYS = FACETS.map((facet) => facet.key);

// ---------- reading the address bar ----------

export type ListingQuery = {
  filters: Record<string, string[]>;
  sort: string; // "" means the default for this kind of page
  page: number;
  perPage: number;
};

type SearchParams = Record<string, string | string[] | undefined>;

// Everything in the address bar was typed by someone: keep only what we understand, in a fixed
// order (so "?lang=French&cover=Paperback" and "?cover=Paperback&lang=French" share one cached answer).
export function parseListingQuery(params: SearchParams): ListingQuery {
  const filters: Record<string, string[]> = {};
  for (const key of FILTER_KEYS) {
    const raw = params[key];
    const values = (Array.isArray(raw) ? raw : raw === undefined ? [] : [raw])
      .map((value) => value.trim())
      .filter((value) => value.length > 0 && value.length <= 120);
    if (values.length > 0) filters[key] = [...new Set(values)].sort().slice(0, MAX_VALUES_PER_FILTER);
  }

  const first = (key: string) => {
    const raw = params[key];
    return Array.isArray(raw) ? raw[0] : raw;
  };
  const sort = first("sort") ?? "";
  const page = Number.parseInt(first("page") ?? "1", 10);
  const perPage = Number.parseInt(first("per") ?? "", 10);

  return {
    filters,
    sort: SORTS.some((choice) => choice.value === sort) || sort === "series" ? sort : "",
    page: Number.isInteger(page) && page >= 1 ? Math.min(page, MAX_PAGE) : 1,
    perPage: (PER_PAGE_CHOICES as readonly number[]).includes(perPage) ? perPage : PER_PAGE_CHOICES[0],
  };
}

// ---------- the answer ----------

export type Facet = { key: string; label: string; options: (Option & { selected: boolean })[] };
// A ticked filter as the page shows it above the books: "Author/Terry Pratchett".
export type AppliedFilter = { key: string; facet: string; value: string; label: string };
export type SeeAlso = { kind: "author" | "series" | "category"; name: string; href: string; bookCount: number };

export type Listing = {
  books: BookCard[];
  total: number;
  page: number;
  pageCount: number;
  perPage: number;
  sort: string;
  applied: AppliedFilter[];
  seeAlso: SeeAlso[];
  loose: boolean; // nothing matched every word of the search, so these match at least one
};

const EMPTY: Listing = { books: [], total: 0, page: 1, pageCount: 0, perPage: PER_PAGE_CHOICES[0], sort: "smart", applied: [], seeAlso: [], loose: false };

const cardSql = sql`id, slug, title, authors, cover_url as "coverUrl", isbn, price_cents as "priceCents",
  list_price_cents as "listPriceCents", availability, stock, bestseller, rating, ratings_count as "ratingsCount",
  format, series, series_number as "seriesNumber"`;

// The starting set of books as a condition, and for a search, how well each book matches.
async function startingSet(scope: Scope): Promise<{ scopeWhere: SQL; relevance: SQL | null; loose: boolean; words: string[] } | null> {
  let scopeWhere: SQL;
  let relevance: SQL | null = null; // only a search has "how well does this book match"
  let loose = false;
  const words = scope.kind === "search" ? searchWords(scope.q) : [];

  if (scope.kind === "search") {
    if (words.length === 0) return null;
    let tsQuery = sql`to_tsquery('simple', ${words.map((word) => `${word}:*`).join(" & ")})`;
    const [{ found }] = await rowsOf(sql`select exists(select 1 from books where search_doc @@ ${tsQuery}) as found`);
    if (!found && words.length > 1) {
      tsQuery = sql`to_tsquery('simple', ${words.map((word) => `${word}:*`).join(" | ")})`;
      loose = true;
    }
    scopeWhere = sql`search_doc @@ ${tsQuery}`;
    // How well the words match (a title counts more than an author, an author more than a publisher),
    // lifted by how widely read the book is: searching "dune" should start with Dune itself.
    relevance = sql`ts_rank(search_doc, ${tsQuery}) * ln(ratings_count + 20)`;
  } else if (scope.kind === "category") {
    scopeWhere = sql`${books.categorySlugs} @> ${textArray([scope.slug])}`;
  } else if (scope.kind === "collection") {
    const collection = findCollection(scope.slug);
    if (!collection) return null;
    scopeWhere = sql`(${collection.where})`;
  } else if (scope.kind === "author") {
    scopeWhere = sql`${books.authors} @> ${textArray([scope.name])}`;
  } else {
    scopeWhere = sql`${books.series} = ${scope.name}`;
  }
  return { scopeWhere, relevance, loose, words };
}

// The ticked filters as conditions, each kept apart so the counts can leave one out.
function activeFilters(filters: Record<string, string[]>) {
  return FACETS.flatMap((facet) => {
    const values = filters[facet.key];
    const where = values ? facet.where(values) : null;
    return where ? [{ key: facet.key, where }] : [];
  });
}

export async function getListing(scope: Scope, query: ListingQuery): Promise<Listing> {
  "use cache";
  cacheLife("hours");
  cacheTag("catalogue");

  // 1. Where we start from.
  const start = await startingSet(scope);
  if (!start) return EMPTY;
  const { scopeWhere, relevance, loose, words } = start;

  // 2. The filters that are ticked. (Only the books are worked out here: the numbers next to every
  //    filter option are counted when someone opens the filters, by getFilterOptions below.)
  const active = activeFilters(query.filters);
  const whereAll = and([scopeWhere, ...active.map((filter) => filter.where)]);

  // 3. The order.
  const available = sql`(availability = 'out_of_stock') asc`; // what can't be bought goes to the end
  const defaultSort = scope.kind === "series" ? "series" : "smart";
  const sort = query.sort || defaultSort;
  const orderBy: Record<string, SQL> = {
    smart: relevance ? sql`${available}, ${relevance} desc, id` : sql`${available}, ratings_count desc, id`,
    bestselling: sql`ratings_count desc, id`,
    "price-asc": sql`price_cents asc, ratings_count desc, id`,
    "price-desc": sql`price_cents desc, ratings_count desc, id`,
    newest: sql`publish_year desc nulls last, ratings_count desc, id`,
    // A 5.0 from three readers says less than a 4.6 from thirty thousand: well-read books first.
    rating: sql`(ratings_count >= 1000) desc, rating desc nulls last, ratings_count desc, id`,
    discount: sql`(1 - price_cents::float / list_price_cents) desc, ratings_count desc, id`,
    title: sql`title asc, id`,
    series: sql`${seriesOrder}, id`,
  };

  // 4. One page of books, with the size of the whole result counted alongside.
  const offset = (query.page - 1) * query.perPage;
  const pagePromise = rowsOf(sql`
    select ${cardSql}, count(*) over()::int as total from books
    where ${whereAll} order by ${orderBy[sort] ?? orderBy.smart} limit ${query.perPage} offset ${offset}`);

  const [rows, applied, seeAlso] = await Promise.all([pagePromise, appliedFilters(query.filters), findSeeAlso(scope, words)]);
  let total = rows.length > 0 ? Number(rows[0].total) : 0;
  if (rows.length === 0 && offset > 0) {
    // Past the last page (an old link, or a filter that shrank the result): still report the real size.
    const [row] = await rowsOf(sql`select count(*)::int as total from books where ${whereAll}`);
    total = Number(row.total);
  }

  return {
    books: rows.map((row) => {
      const book = { ...row };
      delete book.total; // the count rode along on every row; it isn't part of a book
      return book as unknown as BookCard;
    }),
    total,
    page: query.page,
    pageCount: Math.min(Math.ceil(total / query.perPage), MAX_PAGE),
    perPage: query.perPage,
    sort,
    applied,
    seeAlso,
    loose,
  };
}

// The ticked filters with their names, in the order of the filter groups. Categories are stored by
// slug, so their names are looked up; a value that means nothing ("?price=lots") is left out.
async function appliedFilters(filters: Record<string, string[]>): Promise<AppliedFilter[]> {
  const slugs = filters.cat ?? [];
  const names = new Map<string, string>();
  if (slugs.length > 0) {
    for (const row of await rowsOf(sql`select slug, name from categories where slug in ${slugs}`)) names.set(String(row.slug), String(row.name));
  }
  return FACETS.flatMap((facet) =>
    (filters[facet.key] ?? []).flatMap((value) => {
      const label = facet.key === "cat" ? names.get(value) : facet.labelOf ? facet.labelOf(value) : value;
      return label ? [{ key: facet.key, facet: facet.label, value, label }] : [];
    }),
  );
}

// ---------- the filters pop-up ----------

// Every filter group with its options and how many books each would leave, plus the total for
// the filters as ticked. Each group is counted with all the OTHER filters applied but not itself:
// with "Hardcover" ticked, the cover-type group still shows how many paperbacks you would get,
// while every other group only counts hardcovers.
export async function getFilterOptions(scope: Scope, filters: Record<string, string[]>): Promise<{ facets: Facet[]; total: number }> {
  "use cache";
  cacheLife("hours");
  cacheTag("catalogue");

  const start = await startingSet(scope);
  if (!start) return { facets: [], total: 0 };
  const active = activeFilters(filters);
  const others = (key: string) => and([start.scopeWhere, ...active.filter((filter) => filter.key !== key).map((filter) => filter.where)]);

  const [facets, [{ total }]] = await Promise.all([
    Promise.all(
      FACETS.map(async (facet): Promise<Facet> => {
        const selected = filters[facet.key] ?? [];
        const options = await facet.options(others(facet.key), selected, scope);
        return {
          key: facet.key,
          label: facet.label,
          options: options.map((option) => ({ ...option, selected: selected.includes(option.value) })).filter((option) => option.count > 0 || option.selected),
        };
      }),
    ),
    rowsOf(sql`select count(*)::int as total from books where ${and([start.scopeWhere, ...active.map((filter) => filter.where)])}`),
  ]);
  return {
    // A group with a single possible answer narrows nothing, so it isn't shown (unless it's ticked).
    facets: facets.filter((facet) => facet.options.some((option) => option.selected) || facet.options.length > 1 || isYesOnly(facet)),
    total: Number(total),
  };
}

// The search box in the filters: values of the long lists (authors, publishers, series…) whose
// names contain the text, from all the books here, not only the ones shown first.
export async function findFilterValues(scope: Scope, filters: Record<string, string[]>, text: string): Promise<Facet[]> {
  "use cache";
  cacheLife("hours");
  cacheTag("catalogue");

  const typed = text.trim().slice(0, 60);
  const start = await startingSet(scope);
  if (!start || typed.length < 2) return [];
  const active = activeFilters(filters);
  const others = (key: string) => and([start.scopeWhere, ...active.filter((filter) => filter.key !== key).map((filter) => filter.where)]);
  // % and _ mean "anything" in a LIKE pattern; typed, they mean themselves.
  const pattern = typed.replace(/[\\%_]/g, (char) => `\\${char}`);

  const groups = await Promise.all(
    FACETS.filter((facet) => facet.find).map(async (facet): Promise<Facet> => {
      const selected = filters[facet.key] ?? [];
      const options = await facet.find!(others(facet.key), pattern);
      return { key: facet.key, label: facet.label, options: options.map((option) => ({ ...option, selected: selected.includes(option.value) })) };
    }),
  );
  return groups.filter((group) => group.options.length > 0);
}

// "Bestseller: Yes" has one option by design; keep it whenever some (but not all) books qualify.
function isYesOnly(facet: Facet): boolean {
  return ["best", "award"].includes(facet.key) && facet.options.length === 1;
}

// "See also": when the words someone searched are also the name of an author, a series or a
// category, offer the page that lists all of their books.
async function findSeeAlso(scope: Scope, words: string[]): Promise<SeeAlso[]> {
  if (scope.kind !== "search" || words.length === 0) return [];
  // Every word must be part of the name; a name that fits only one book isn't worth a link
  // unless it is exactly what was typed.
  const typed = words.join(" ");
  const matches = (column: SQL) => sql`${and(words.map((word) => sql`${column} like ${`%${word}%`}`))} and (book_count >= 2 or ${column} = ${typed})`;

  const [authorRows, seriesRows, categoryRows] = await Promise.all([
    rowsOf(sql`select name, slug, book_count from authors where ${matches(sql`folded`)} order by book_count desc, name limit 3`),
    rowsOf(sql`select name, slug, book_count from series where ${matches(sql`folded`)} order by book_count desc, name limit 3`),
    rowsOf(sql`select name, slug, book_count from categories where ${matches(sql`lower(name)`)} order by book_count desc limit 2`),
  ]);
  const toLink = (kind: SeeAlso["kind"], prefix: string) => (row: Record<string, unknown>) => ({
    kind,
    name: String(row.name),
    href: `${prefix}/${row.slug}`,
    bookCount: Number(row.book_count),
  });
  return [...authorRows.map(toLink("author", "/author")), ...seriesRows.map(toLink("series", "/series")), ...categoryRows.map(toLink("category", "/c"))];
}
