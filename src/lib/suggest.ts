import { type SQL, sql } from "drizzle-orm";
import { cacheLife, cacheTag } from "next/cache";
import { db } from "@/db";
import { bookPath } from "@/lib/books";
import { fold } from "@/lib/listing";

// Suggestions under the search field while someone types: "one piece" offers the series One Piece,
// then authors, categories and a few books whose names fit. Every word typed must appear (the
// last one may still be unfinished: "one pie" finds One Piece).

export type Suggestion = { kind: "Series" | "Author" | "Category" | "Book"; label: string; detail: string; href: string };

const whole = new Intl.NumberFormat("en");
const count = (n: number) => `${whole.format(n)} ${n === 1 ? "book" : "books"}`;

export async function getSuggestions(q: string): Promise<Suggestion[]> {
  "use cache";
  cacheLife("hours");
  cacheTag("catalogue");

  const words = fold(q).split(" ").filter(Boolean).slice(0, 6);
  const typed = words.join(" ");
  if (typed.length < 2) return [];

  // Names that contain every word; the ones that start with what was typed first, then the biggest.
  const named = (column: SQL) => sql.join(words.map((word) => sql`${column} like ${`%${word}%`}`), sql` and `);
  const first = (column: SQL) => sql`(${column} = ${typed}) desc, (${column} like ${`${typed}%`}) desc`;
  const query = words.map((word) => `${word}:*`).join(" & ");

  const [series, authors, categories, books] = await Promise.all([
    db.execute(sql`select name, slug, book_count from series where ${named(sql`folded`)} and book_count >= 2
      order by ${first(sql`folded`)}, book_count desc limit 3`),
    db.execute(sql`select name, slug, book_count from authors where ${named(sql`folded`)}
      order by ${first(sql`folded`)}, book_count desc limit 3`),
    db.execute(sql`select name, slug, book_count from categories where ${named(sql`lower(name)`)} and book_count > 0
      order by ${first(sql`lower(name)`)}, book_count desc limit 2`),
    db.execute(sql`select id, slug, title, authors[1] as author from books
      where search_doc @@ to_tsquery('simple', ${query})
      order by ts_rank(search_doc, to_tsquery('simple', ${query})) * ln(ratings_count + 20) desc, id limit 4`),
  ]);

  type Row = Record<string, unknown>;
  return [
    ...(series.rows as Row[]).map((row) => ({ kind: "Series" as const, label: String(row.name), detail: count(Number(row.book_count)), href: `/series/${row.slug}` })),
    ...(authors.rows as Row[]).map((row) => ({ kind: "Author" as const, label: String(row.name), detail: count(Number(row.book_count)), href: `/author/${row.slug}` })),
    ...(categories.rows as Row[]).map((row) => ({ kind: "Category" as const, label: String(row.name), detail: count(Number(row.book_count)), href: `/c/${row.slug}` })),
    ...(books.rows as Row[]).map((row) => ({
      kind: "Book" as const,
      label: String(row.title),
      detail: row.author ? String(row.author) : "",
      href: bookPath({ id: String(row.id), slug: String(row.slug) }),
    })),
  ];
}
