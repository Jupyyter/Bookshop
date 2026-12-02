// Checks the cover pictures and repairs their addresses: `npm run db:covers`
//
// The same cover file exists on several image servers (see cover-hosts.mjs). This asks each of them
// for the covers of eighty books, tells you what it found, and points the whole catalogue at the
// server that sent the most. Nothing else in the database is touched (prices, stock and orders stay
// as they are), so it can be run at any time, for example when covers stop showing.

import pg from "pg";
import { COVER_HOSTS, describeScores, pickCoverHost, pictureAnswers } from "./cover-hosts.mjs";

try {
  process.loadEnvFile(".env.local");
} catch {
  // no .env.local (for example on a server): DATABASE_URL must already be set
}
if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is not set. Copy .env.example to .env.local.");
  process.exit(1);
}

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
try {
  // Forty books everyone knows, and forty picked from all over the catalogue.
  const { rows: sample } = await client.query(`
    (select cover_url, isbn from books where cover_url is not null order by ratings_count desc limit 40)
    union all
    (select cover_url, isbn from books where cover_url is not null order by md5(id) limit 40)`);
  if (sample.length === 0) {
    console.log("The catalogue is empty. Run `npm run db:seed` first.");
    process.exit(0);
  }

  console.log(`Asking ${COVER_HOSTS.length} image servers for ${sample.length} covers each…`);
  const { scores, best } = await pickCoverHost(sample.map((book) => book.cover_url));
  console.log(`Covers: ${describeScores(scores)}.`);

  // The last resort the site uses for a single missing cover: Open Library, by ISBN.
  const isbns = sample.filter((book) => book.isbn).slice(0, 8).map((book) => book.isbn);
  const fromOpenLibrary = (await Promise.all(isbns.map((isbn) => pictureAnswers(`https://covers.openlibrary.org/b/isbn/${isbn}-L.jpg?default=false`)))).filter(Boolean).length;
  console.log(`Open Library (the fallback for single missing covers) sent ${fromOpenLibrary} of ${isbns.length}.`);

  if (!best) {
    console.log(
      "\nNo server sent a single cover. That almost always means this computer can't reach them right now:\n" +
        "check the internet connection, a VPN or a firewall, then run this again. To test by hand, open this\n" +
        `address in your browser; it should show a book cover:\n  ${sample[0].cover_url}`,
    );
    process.exit(0);
  }

  const changed = await client.query(
    `update books
     set cover_url = $1 || substring(cover_url from '/images/S/compressed\\.photo\\.goodreads\\.com/books/.*$')
     where cover_url ~ '/images/S/compressed\\.photo\\.goodreads\\.com/books/' and left(cover_url, length($1) + 1) <> $1 || '/'`,
    [best],
  );
  const name = new URL(best).hostname;
  if (changed.rowCount > 0) {
    console.log(`\nThe catalogue now takes its covers from ${name} (${changed.rowCount} books updated).`);
    console.log("Restart `npm run dev` (or rebuild) so the pages forget the old addresses.");
  } else {
    console.log(`\nThe catalogue already takes its covers from ${name}. Nothing to change.`);
  }
} finally {
  await client.end();
}
