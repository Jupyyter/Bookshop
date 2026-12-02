// Every address where a book's cover picture might be, best guess first. The browser walks down
// this list when a picture fails to load, so one server being down (or one picture missing on it)
// doesn't cost the book its cover. Safe to use in the browser: no database code in here.
//
// The catalogue stores one address per cover, on whichever server answered when the catalogue was
// filled (see scripts/cover-hosts.mjs: the same list of servers lives there). The same picture sits
// under the same path on the other servers, and Open Library has covers by ISBN as a last resort.

const COVER_HOSTS = ["https://i.gr-assets.com", "https://m.media-amazon.com", "https://images-na.ssl-images-amazon.com"];
const COVER_PATH = /\/images\/S\/compressed\.photo\.goodreads\.com\/books\/[^?#]+$/;
// Covers of the manga volumes come from Amazon's own picture folder, which two of the servers share.
const AMAZON_PATH = /^https:\/\/(?:m\.media-amazon\.com|images-na\.ssl-images-amazon\.com)(\/images\/I\/[^?#]+)$/;

export function coverSources(coverUrl: string | null, isbn?: string | null): string[] {
  const sources: string[] = [];
  if (coverUrl) {
    sources.push(coverUrl);
    const path = coverUrl.match(COVER_PATH)?.[0];
    if (path) {
      for (const host of COVER_HOSTS) {
        if (!sources.includes(host + path)) sources.push(host + path);
      }
    }
    const amazonPath = coverUrl.match(AMAZON_PATH)?.[1];
    if (amazonPath) {
      for (const host of COVER_HOSTS.slice(1)) {
        if (!sources.includes(host + amazonPath)) sources.push(host + amazonPath);
      }
    }
  }
  // "default=false" makes Open Library answer "not found" when it has no cover, instead of sending
  // an empty picture that would look like a success.
  if (isbn) sources.push(`https://covers.openlibrary.org/b/isbn/${isbn}-L.jpg?default=false`);
  return sources;
}
