// Manga volumes and light novels, for the seed (`npm run db:seed`).
//
// The main dataset knows the famous first volumes of a series and the box sets, but rarely the
// volumes in between. This second source fills that gap: the "Judging a Book by Its Cover"
// dataset of 207,572 books listed on Amazon (B. K. Iwana, S. T. R. Rizvi, S. Ahmed, A. Dengel and
// S. Uchida, 2016; github.com/uchidalab/book-dataset), which has, for example, about fifty single
// volumes of One Piece. It gives title, author, category, ISBN-10 and cover picture, nothing more.
//
// Manga is recognised by who published it. The first digits of an ISBN name the publisher, and the
// manga publishers in English are few: Viz Media, Kodansha, Yen Press, Seven Seas and so on.
// Publishers that also print other books (Dark Horse, Del Rey, Little, Brown) count only when the
// author's name is a Japanese one or the title says "manga". Books from any other publisher are
// left out, even when "manga" is in the title: those are drawing guides and books about manga.

export const MANGA_DATASET_URL = "https://raw.githubusercontent.com/uchidalab/book-dataset/master/Task2/book32-listing.csv";

// [first digits of the ISBN-10, publisher, "everything they publish here is manga"]
const PUBLISHERS = [
  ["14215", "Viz Media", true],
  ["156931", "Viz Media", true],
  ["159116", "Viz Media", true],
  ["1974", "Viz Media", true],
  ["161262", "Kodansha Comics", true],
  ["163236", "Kodansha Comics", true],
  ["164651", "Kodansha Comics", true],
  ["193542", "Kodansha Comics", true],
  ["07595", "Yen Press", true],
  ["19753", "Yen Press", true],
  ["0316", "Yen Press", false], // shared with Little, Brown
  ["159182", "Tokyopop", true],
  ["159532", "Tokyopop", true],
  ["159816", "Tokyopop", true],
  ["14278", "Tokyopop", true],
  ["1933164", "Seven Seas", true],
  ["1934876", "Seven Seas", true],
  ["1937867", "Seven Seas", true],
  ["162692", "Seven Seas", true],
  ["164275", "Seven Seas", true],
  ["1932234", "Vertical", true],
  ["1934287", "Vertical", true],
  ["1935654", "Vertical", true],
  ["1939130", "Vertical", true],
  ["1941220", "Vertical", true],
  ["1942993", "Vertical", true],
  ["1945054", "Vertical", true],
  ["1947194", "Vertical", true],
  // Digital Manga Publishing is left out on purpose: most of its list here is its adult imprint.
  ["159307", "Dark Horse Manga", false], // Dark Horse also publishes American comics
  ["159582", "Dark Horse Manga", false],
  ["161655", "Dark Horse Manga", false],
  ["150670", "Dark Horse Manga", false],
  ["1897376", "Udon Entertainment", false],
  ["1926778", "Udon Entertainment", false],
  ["1927925", "Udon Entertainment", false],
  ["0345", "Del Rey", false], // mostly novels
];

// Amazon categories a manga volume can be filed under. (Calendars, cookbooks and the like are not.)
const CATEGORIES = new Set([
  "Comics & Graphic Novels",
  "Teen & Young Adult",
  "Children's Books",
  "Science Fiction & Fantasy",
  "Humor & Entertainment",
  "Literature & Fiction",
  "Romance",
  "Mystery, Thriller & Suspense",
]);
const PROSE_CATEGORIES = new Set(["Science Fiction & Fantasy", "Literature & Fiction", "Romance", "Mystery, Thriller & Suspense"]);

// Not manga to read: drawing guides, handbooks, art books, calendars. Adult-only titles are left
// out, as in the main catalogue (Amazon marks them in a note after the title, so the test reads
// the title as it came, notes included).
const ADULT = /\b(yaoi|hentai|erotic|ecchi)\b/i;
const NOT_WANTED = /\b(calendar|colou?ring|how to draw|drawing|sketch|handbook|guide|encyclopedia|activity|sticker|art ?book|the art of|artbook|illustrations|design works|official complete works|visual book|character book)\b/i;

// Romanised Japanese is built from a small set of syllables (ka, shi, tsu, ryo…), with doubled
// consonants (Hattori) and "n" (Kentaro) as the only clusters, so a name made only of those is very
// likely Japanese: "Eiichiro Oda" and "Kentaro Miura" are, "Mike Mignola" is not. Vowel pairs that
// romanised Japanese never has ("ea" in Sean, "ia" in Ian) rule a name out. It is only a hint: it
// decides nothing alone (see isManga below).
const SYLLABLES = /^(?:(?:ky|gy|ny|hy|by|py|my|ry|sh|ch|ts|[kgsztdnhbpmyrwfj])?[aiueo]{1,3}|n(?![aiueoy])|([kstp])(?=\1)|oh(?![aiueo]))+$/;
const NEVER_IN_JAPANESE = /ea|ia|ua|eo|aa/;

export function looksJapanese(name, fold) {
  const parts = fold(name).split(" ").filter(Boolean);
  return parts.length >= 2 && parts.every((part) => part.length >= 2 && SYLLABLES.test(part) && !NEVER_IN_JAPANESE.test(part));
}

function publisherOf(isbn10) {
  for (const [prefix, name, sure] of PUBLISHERS) if (isbn10.startsWith(prefix)) return { name, sure };
  return null;
}

// ISBN-10 → ISBN-13: "978", the first nine digits, and a new check digit.
export function isbn13From10(isbn10) {
  const body = `978${isbn10.slice(0, 9)}`;
  const sum = [...body].reduce((total, digit, index) => total + Number(digit) * (index % 2 === 0 ? 1 : 3), 0);
  return `${body}${(10 - (sum % 10)) % 10}`;
}

function validIsbn10(isbn10) {
  if (!/^\d{9}[\dX]$/.test(isbn10)) return false;
  const sum = [...isbn10].reduce((total, char, index) => total + (char === "X" ? 10 : Number(char)) * (10 - index), 0);
  return sum % 11 === 0;
}

// "Kill la Kill Volume 1 (Kill La Kill Gn)" → "Kill la Kill Volume 1". Amazon adds these notes;
// "(light novel)" and "(manga)" are part of the real title, so they stay.
function cleanTitle(title) {
  let result = title.replace(/\s+/g, " ").trim();
  for (;;) {
    const match = result.match(/\s*\(([^()]*)\)$/);
    if (!match || /light novel|manga|novel/i.test(match[1])) break;
    result = result.slice(0, match.index).trim();
  }
  return result.replace(/[,:;\s]+$/, "");
}

// The series and the volume number, from the title:
//   "One Piece, Vol. 76"                     → One Piece, 76
//   "Attack on Titan 16"                     → Attack on Titan, 16
//   "One Piece: East Blue 1-2-3"             → One Piece, 1-3        (three volumes in one book)
//   "One Piece Box Set: …, Volumes 1-23"     → One Piece, 1-23
export function seriesOf(title) {
  const range = (text) => {
    const numbers = text.split(/\s*[-–]\s*/).map(Number);
    return numbers.length > 1 ? `${numbers[0]}-${numbers[numbers.length - 1]}` : String(numbers[0]);
  };
  const tidy = (name) => name.replace(/[,:;\s]+$/, "").trim();

  let match = title.match(/^(.*?)\s+Box Set\b.*?\bVol(?:ume)?s?\.?\s*(\d+\s*[-–]\s*\d+)/i);
  if (match) return { series: tidy(match[1]), number: range(match[2]), boxSet: true };
  match = title.match(/^(.*?)[,:]?\s+(?:Vol(?:ume)?\.?|Part|Omnibus|Book)\s*(\d{1,3}(?:\s*[-–]\s*\d{1,3})?)\b/i);
  if (match) return { series: tidy(match[1]), number: range(match[2]), boxSet: /box set/i.test(title) };
  match = title.match(/^([^:]+):\s[^:]*?\s(\d{1,3}(?:-\d{1,3})+)$/);
  if (match) return { series: tidy(match[1]), number: range(match[2]), boxSet: false };
  match = title.match(/^(.*?\D)\s+(\d{1,3})$/);
  if (match) return { series: tidy(match[1]), number: match[2], boxSet: false };
  return { series: null, number: null, boxSet: /box set/i.test(title) };
}

// "Spice & Wolf" and "Spice and Wolf" are one series; so are names that differ only in punctuation.
export function seriesKey(name, fold) {
  return fold(name.replace(/&/g, " and "));
}

// How many volumes a book holds: "1-23" → 23. Prices follow from it.
export function volumesIn(number) {
  const [from, to] = String(number ?? "").split("-").map(Number);
  return to && from && to > from ? to - from + 1 : 1;
}

// Reads the dataset (a CSV without a header row: ASIN, file, picture, title, author, category ID,
// category) and returns the manga volumes and light novels in it, ready for the seed.
export function readMangaVolumes(records, { fold }) {
  const found = [];
  const seenIsbns = new Set();
  const adultAuthors = new Set();
  const counts = { manga: 0, novels: 0, notWanted: 0, adult: 0, duplicates: 0 };

  for (const record of records) {
    if (record.length < 7) continue;
    const [asin, , picture, rawTitle, rawAuthor, , category] = record;
    const isbn10 = asin.trim().toUpperCase().padStart(10, "0");
    if (!CATEGORIES.has(category) || !validIsbn10(isbn10) || seenIsbns.has(isbn10)) continue;

    const title = cleanTitle(rawTitle);
    const author = rawAuthor.replace(/\s+/g, " ").trim();
    if (ADULT.test(rawTitle)) {
      adultAuthors.add(fold(author)); // their other books go too (the same artist's next series)
      continue;
    }
    const publisher = publisherOf(isbn10);
    if (!publisher || !title || !author || /^(various|n\/a)/i.test(author)) continue;
    const saysManga = /\bmanga\b/i.test(title);
    const saysNovel = /light novel|\(novel\)|\bnovel\b/i.test(title) && !/graphic novel/i.test(title);
    // A manga publisher is enough. A publisher that also prints other books needs a Japanese author or
    // "manga" in the title, AND something that makes it a comic, a numbered volume or a light novel:
    // Little, Brown publishes Yen Press manga and Kate Atkinson's novels under the same first digits.
    const numbered = seriesOf(title).number !== null;
    const isManga =
      publisher.sure ||
      ((looksJapanese(author, fold) || saysManga) && (category === "Comics & Graphic Novels" || numbered || saysManga || saysNovel));
    if (!isManga) continue;
    if (NOT_WANTED.test(rawTitle)) {
      counts.notWanted++;
      continue;
    }
    seenIsbns.add(isbn10);

    const { series, number, boxSet } = seriesOf(title);
    const picturePath = picture.match(/\/images\/I\/([\w.%+-]+\.jpg)$/)?.[1];
    found.push({
      isbn10,
      isbn: isbn13From10(isbn10),
      title,
      author,
      publisher: publisher.name,
      series,
      seriesNumber: number,
      boxSet,
      saysNovel,
      // The same picture from Amazon's current address for images (the dataset has the old one).
      coverUrl: picturePath ? `https://m.media-amazon.com/images/I/${picturePath}` : null,
      // Amazon's own shelf: a hint for the recommended age, and for novels (below).
      amazonCategory: category,
    });
  }

  // One spelling per series: the one on most of its books ("Spice and Wolf" over "Spice & Wolf").
  const spellings = new Map();
  for (const book of found) {
    if (!book.series) continue;
    const key = seriesKey(book.series, fold);
    if (!spellings.has(key)) spellings.set(key, new Map());
    spellings.get(key).set(book.series, (spellings.get(key).get(book.series) ?? 0) + 1);
  }
  const spelling = new Map([...spellings].map(([key, names]) => [key, [...names].sort((a, b) => b[1] - a[1])[0][0]]));

  // Novel or manga? The title may say so ("(Novel)", "light novel"). If not, Amazon's shelf decides,
  // but only when the rest of the series agrees: one Berserk volume filed under fantasy is still
  // manga, while Spice and Wolf really is a novel series with a manga of the same name.
  const prose = new Map();
  for (const book of found) {
    if (!book.series) continue;
    const key = seriesKey(book.series, fold);
    const [inProse, all] = prose.get(key) ?? [0, 0];
    prose.set(key, [inProse + (PROSE_CATEGORIES.has(book.amazonCategory) ? 1 : 0), all + 1]);
  }
  for (const book of found) {
    const [inProse, all] = book.series ? prose.get(seriesKey(book.series, fold)) : [1, 1];
    book.novel = book.saysNovel || (PROSE_CATEGORIES.has(book.amazonCategory) && inProse * 2 > all);
    if (book.series) book.series = spelling.get(seriesKey(book.series, fold));
  }
  // A series with both: the novels are named apart, so each has its own volume 1.
  const mixed = new Set();
  const kinds = new Map();
  for (const book of found) {
    if (!book.series) continue;
    const kind = kinds.get(book.series);
    if (kind !== undefined && kind !== book.novel) mixed.add(book.series);
    kinds.set(book.series, book.novel);
  }
  for (const book of found) if (book.novel && mixed.has(book.series)) book.series = `${book.series} (light novel)`;

  // The same volume listed twice (a reprint with a new ISBN): the first one stays.
  const books = [];
  const seen = new Set();
  for (const book of found) {
    if (adultAuthors.has(fold(book.author))) {
      counts.adult++;
      continue;
    }
    const keys = [`t|${fold(book.title)}|${fold(book.author)}`];
    if (book.series && book.seriesNumber) keys.push(`s|${seriesKey(book.series, fold)}|${book.seriesNumber}`);
    if (keys.some((key) => seen.has(key))) {
      counts.duplicates++;
      continue;
    }
    for (const key of keys) seen.add(key);
    delete book.saysNovel;
    books.push(book);
    if (book.novel) counts.novels++;
    else counts.manga++;
  }
  return { books, counts };
}
