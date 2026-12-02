// Fills the shop's catalogue: `npm run db:seed`
//
// Where the books come from: the "Best Books Ever" dataset (about 52,000 books collected from
// Goodreads lists by L. Casanova Lozano and S. Costa Planells, Zenodo 2020, doi:10.5281/zenodo.4265096),
// published under CC BY-NC 4.0: free to use with credit, NOT for commercial use.
// The file (74 MB) is downloaded once into data/ and reused after that.
//
// Manga volumes and light novels also come from a second list (scripts/manga-volumes.mjs explains
// it), because the main one rarely has the volumes between a series' first and its box sets.
//
// What this script does with it:
//   1. keeps printed books only (no e-books or audiobooks), drops duplicates and adult-only titles;
//   2. tidies every field (authors and their roles, series, years, languages, bindings);
//   3. puts each book on the shop's shelves (the categories below), from its genre tags;
//   4. gives each book a price, a stock level and sometimes a discount, worked out from its ID,
//      so running the script again always gives the same shop;
//   5. finds out which image server is sending the cover pictures today, and uses that one;
//   6. writes everything to the database in one transaction: if anything fails, nothing changes.
//
// Running it again is safe: books are updated in place, so carts, wishlists and orders keep working.

import { createWriteStream, existsSync, mkdirSync, renameSync, statSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import pg from "pg";
import { describeScores, pickCoverHost, withHost } from "./cover-hosts.mjs";
import { isbn13From10, MANGA_DATASET_URL, readMangaVolumes, seriesKey, volumesIn } from "./manga-volumes.mjs";

const DATASET_URL =
  "https://raw.githubusercontent.com/scostap/goodreads_bbe_dataset/main/Best_Books_Ever_dataset/books_1.Best_Books_Ever.csv";
const DATA_FILE = "data/books.csv";
const MANGA_FILE = "data/manga-volumes.csv";

// ---------- the shop's shelves ----------
// Each category lists the dataset's genre tags that put a book on it. `only` keeps novels out of
// the non-fiction shelves and the other way round ("History" on a novel means historical fiction).

const DEPARTMENTS = [
  {
    slug: "fiction",
    name: "Fiction",
    categories: [
      { slug: "fantasy", name: "Fantasy", only: "fiction", genres: ["Fantasy", "High Fantasy", "Epic Fantasy", "Urban Fantasy", "Magic", "Dragons", "Fairy Tales", "Sword and Sorcery", "Dark Fantasy", "Mythology", "Folklore", "Fairies", "Retellings", "Fairy Tale Retellings", "Arthurian", "Historical Fantasy", "Fantasy Romance", "Mermaids", "Christian Fantasy", "Science Fiction Fantasy"] },
      { slug: "science-fiction", name: "Science fiction", only: "fiction", genres: ["Science Fiction", "Dystopia", "Post Apocalyptic", "Time Travel", "Space Opera", "Cyberpunk", "Steampunk", "Aliens", "Space", "Apocalyptic", "Hard Science Fiction", "Speculative Fiction", "Alternate History", "Futuristic", "Star Wars"] },
      { slug: "romance", name: "Romance", only: "fiction", genres: ["Romance", "Contemporary Romance", "Historical Romance", "Paranormal Romance", "Romantic Suspense", "Chick Lit", "New Adult", "Regency", "Love Story", "Womens Fiction", "Regency Romance", "Christian Romance", "Clean Romance", "Medieval Romance", "Western Romance", "M M Romance", "M F Romance"] },
      { slug: "mystery-crime", name: "Mystery & crime", only: "fiction", genres: ["Mystery", "Crime", "Detective", "Mystery Thriller", "Cozy Mystery", "Noir", "Murder Mystery", "Police", "Historical Mystery"] },
      { slug: "thrillers", name: "Thrillers", only: "fiction", genres: ["Thriller", "Suspense", "Psychological Thriller", "Espionage", "Legal Thriller", "Spy Thriller", "Medical Thriller", "Techno Thriller"] },
      { slug: "horror", name: "Horror", only: "fiction", genres: ["Horror", "Gothic", "Zombies", "Lovecraftian", "Ghost Stories"] },
      { slug: "paranormal", name: "Paranormal", only: "fiction", genres: ["Paranormal", "Supernatural", "Vampires", "Werewolves", "Shapeshifters", "Witches", "Demons", "Angels", "Ghosts", "Fae"] },
      { slug: "historical-fiction", name: "Historical fiction", only: "fiction", genres: ["Historical Fiction", "Historical", "Medieval", "Victorian", "War", "World War II", "Military Fiction", "Westerns", "World War I", "Christian Historical Fiction"] },
      { slug: "classics", name: "Classics", genres: ["Classics", "Classic Literature", "Modern Classics"] },
      { slug: "literary-fiction", name: "Literary & contemporary", only: "fiction", genres: ["Literary Fiction", "Literature", "Contemporary", "Realistic Fiction", "Magical Realism", "Novels", "Adult Fiction", "Book Club", "Coming Of Age", "Family", "Drama", "Christian Fiction"] },
      { slug: "adventure", name: "Action & adventure", only: "fiction", genres: ["Adventure", "Action", "Survival", "Pirates"] },
      { slug: "humour", name: "Humour", genres: ["Humor", "Comedy", "Satire"] },
      { slug: "short-stories", name: "Short stories", only: "fiction", genres: ["Short Stories", "Anthologies", "Novella"] },
      { slug: "poetry-plays", name: "Poetry & plays", genres: ["Poetry", "Plays", "Theatre", "Shakespeare"] },
    ],
  },
  {
    slug: "non-fiction",
    name: "Non-fiction",
    categories: [
      { slug: "biography-memoir", name: "Biography & memoir", only: "nonfiction", genres: ["Biography", "Memoir", "Autobiography", "Biography Memoir", "Diary", "True Story"] },
      { slug: "history", name: "History", only: "nonfiction", genres: ["History", "Historical", "World War II", "War", "Military History", "American History", "Ancient History", "European History", "World History", "Holocaust", "Civil War", "World War I"] },
      { slug: "science-nature", name: "Science & nature", only: "nonfiction", genres: ["Science", "Nature", "Physics", "Biology", "Animals", "Environment", "Mathematics", "Astronomy", "Popular Science", "Evolution", "Natural History", "Neuroscience"] },
      { slug: "philosophy", name: "Philosophy", only: "nonfiction", genres: ["Philosophy"] },
      { slug: "psychology", name: "Psychology", only: "nonfiction", genres: ["Psychology", "Mental Health"] },
      { slug: "self-help", name: "Self-help", only: "nonfiction", genres: ["Self Help", "Personal Development", "Inspirational", "Productivity", "Relationships", "Parenting"] },
      { slug: "business", name: "Business & economics", only: "nonfiction", genres: ["Business", "Economics", "Finance", "Leadership", "Management", "Entrepreneurship", "Money", "Buisness"] },
      { slug: "politics-society", name: "Politics & society", only: "nonfiction", genres: ["Politics", "Sociology", "Feminism", "Social Justice", "Journalism", "Anthropology", "Race", "Cultural", "Social Science", "Law", "Political Science", "Gender", "Society"] },
      { slug: "religion-spirituality", name: "Religion & spirituality", only: "nonfiction", genres: ["Religion", "Christian", "Christianity", "Spirituality", "Islam", "Theology", "Buddhism", "Faith", "Christian Living", "Judaism", "Christian Non Fiction", "Catholic", "Church", "New Age", "Occult", "Metaphysics"] },
      { slug: "art-music", name: "Art, music & film", only: "nonfiction", genres: ["Art", "Music", "Photography", "Film", "Design", "Architecture", "Art History", "Fashion", "Crafts", "Pop Culture"] },
      { slug: "travel", name: "Travel", only: "nonfiction", genres: ["Travel", "Travelogue"] },
      { slug: "food-drink", name: "Food & drink", only: "nonfiction", genres: ["Cooking", "Cookbooks", "Food", "Food and Drink"] },
      { slug: "health", name: "Health & wellbeing", only: "nonfiction", genres: ["Health", "Fitness", "Medicine", "Medical", "Nutrition"] },
      { slug: "true-crime", name: "True crime", only: "nonfiction", genres: ["True Crime"] },
      { slug: "essays-writing", name: "Essays & writing", only: "nonfiction", genres: ["Essays", "Writing", "Language", "Books About Books", "Literary Criticism", "Criticism"] },
      { slug: "technology", name: "Technology", only: "nonfiction", genres: ["Technology", "Computer Science", "Programming", "Engineering"] },
      { slug: "sports", name: "Sports", only: "nonfiction", genres: ["Sports", "Football", "Baseball"] },
      { slug: "education-reference", name: "Education & reference", only: "nonfiction", genres: ["Reference", "Education", "Textbooks", "Academic", "Teaching"] },
    ],
  },
  {
    slug: "children-teens",
    name: "Children & teens",
    categories: [
      { slug: "picture-books", name: "Picture books", genres: ["Picture Books"] },
      { slug: "childrens", name: "Children's books", genres: ["Childrens", "Juvenile", "Kids", "Chapter Books", "Storytime"] },
      { slug: "middle-grade", name: "Middle grade", genres: ["Middle Grade"] },
      { slug: "young-adult", name: "Young adult", genres: ["Young Adult", "Teen", "Young Adult Fantasy", "Young Adult Contemporary", "Young Adult Romance", "Young Adult Paranormal", "Young Adult Science Fiction", "Young Adult Historical Fiction"] },
    ],
  },
  {
    slug: "manga-comics",
    name: "Manga & comics",
    categories: [
      { slug: "manga", name: "Manga", genres: ["Manga", "Shonen", "Shojo", "Manhwa", "Seinen", "Josei", "Comics Manga", "Graphic Novels Manga", "Graphic Novels Comics Manga", "Manga Romance", "Anime"] },
      { slug: "light-novels", name: "Light novels", genres: ["Light Novel"] },
      { slug: "graphic-novels", name: "Graphic novels", genres: ["Graphic Novels", "Graphic Novels Comics"] },
      { slug: "comics", name: "Comics", genres: ["Comics", "Comic Book", "Superheroes", "Marvel", "Dc Comics", "Comic Strips", "Comix", "Bande Dessinée"] },
    ],
  },
];
// The fifth department, "Books in other languages", is made from the data: one category per language.
const LANGUAGES_DEPARTMENT = { slug: "world-languages", name: "Books in other languages" };
const MIN_BOOKS_FOR_LANGUAGE = 40;

const FICTION_TAGS = new Set([
  "Fiction", "Novels", "Fantasy", "Romance", "Science Fiction", "Mystery", "Thriller", "Horror", "Historical Fiction",
  "Contemporary", "Paranormal", "Urban Fantasy", "Chick Lit", "Dystopia", "Short Stories", "Literary Fiction",
  "Realistic Fiction", "Suspense", "Crime", "Adventure", "Science Fiction Fantasy", "Young Adult", "Manga", "Light Novel",
]);
// Not for a general bookshop's shelves.
const EXCLUDED_TAGS = new Set(["Erotica", "Erotic Romance", "BDSM", "Menage", "Erotic Historical Romance", "Harlequin Blaze", "Yaoi", "Hentai"]);

// ---------- small helpers ----------

// "García Márquez" → "garcia marquez": what the search compares, so accents and capitals never matter.
const fold = (text) =>
  text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[’'`]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

const slugify = (text, fallback) => fold(text).replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80).replace(/-+$/, "") || fallback;

// A number that is always the same for the same text (FNV-1a). Prices and stock are derived from
// it, so the same book gets the same price every time the script runs.
function hash(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

const clean = (text) => text.replace(/\s+/g, " ").trim();

// The dataset writes lists the way Python prints them: ['Fantasy', 'Young Adult', "Children's"].
function parseList(text) {
  const items = [];
  const pattern = /'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)"/g;
  for (const match of text.matchAll(pattern)) items.push(clean((match[1] ?? match[2]).replace(/\\(.)/g, "$1")));
  return items.filter(Boolean);
}

// ---------- reading the CSV ----------
// A small parser for the standard CSV rules: fields in quotes may contain commas, line breaks and
// doubled quotes (""). Yields one array of fields per record.
function* parseCsv(text) {
  let field = "";
  let record = [];
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += char;
    } else if (char === '"') quoted = true;
    else if (char === ",") {
      record.push(field);
      field = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[i + 1] === "\n") i++;
      record.push(field);
      field = "";
      if (record.length > 1 || record[0] !== "") yield record;
      record = [];
    } else field += char;
  }
  if (field !== "" || record.length > 0) {
    record.push(field);
    yield record;
  }
}

async function download(url, file, smallestSize, what) {
  if (existsSync(file) && statSync(file).size > smallestSize) return;
  mkdirSync("data", { recursive: true });
  console.log(`Downloading ${what} (only the first time)…`);
  const response = await fetch(url);
  if (!response.ok || !response.body) throw new Error(`Could not download ${what}: the server answered ${response.status}.`);
  // Into a temporary name first: a download cut off halfway never looks like the finished file.
  await pipeline(Readable.fromWeb(response.body), createWriteStream(`${file}.part`));
  renameSync(`${file}.part`, file);
}

// ---------- cleaning one book ----------

const FORMATS = [
  [/mass market/i, "Mass market paperback"],
  [/board/i, "Board book"],
  [/box|slipcase/i, "Box set"],
  [/leather/i, "Leather bound"],
  [/spiral|ring/i, "Spiral bound"],
  [/hard|library binding|cloth|relié|gebunden|tapa dura|capa dura/i, "Hardcover"],
  [/paper|soft|broch|pocket|taschenbuch|comics|unknown|flexi|turtleback|poche|tapa blanda|capa mole|album|rustica/i, "Paperback"],
];
const NOT_PRINTED = /kindle|e-?book|nook|audio|audible|digital|online|mp3|podcast|cd|cassette|dvd|video|web|pdf|download/i;

function formatOf(raw) {
  if (!raw) return "Paperback";
  if (NOT_PRINTED.test(raw)) return null;
  for (const [pattern, name] of FORMATS) if (pattern.test(raw)) return name;
  return "Paperback";
}

const LANGUAGE_NAMES = {
  "Greek, Modern (1453-)": "Greek",
  "Filipino; Pilipino": "Filipino",
  Tagalog: "Filipino",
  "Spanish; Castilian": "Spanish",
  Farsi: "Persian",
  "Panjabi; Punjabi": "Punjabi",
  "Catalan; Valencian": "Catalan",
  "Norwegian Bokmål": "Norwegian",
  "Bokmål, Norwegian; Norwegian Bokmål": "Norwegian",
  "Norwegian Nynorsk; Nynorsk, Norwegian": "Norwegian",
  "English, Middle (1100-1500)": "English",
  "French, Middle (ca.1400-1600)": "French",
};
const NO_LANGUAGE = new Set(["", "Undetermined", "Multiple languages", "Iranian (Other)", "Mayan languages", "Australian languages"]);

function yearOf(publishDate) {
  const full = publishDate.match(/\b(1[5-9]\d\d|20[0-2]\d)\b/);
  if (full) return Number(full[1]);
  const short = publishDate.match(/^\d{1,2}\/\d{1,2}\/(\d\d)$/); // "09/14/08"
  if (short) return Number(short[1]) > 21 ? 1900 + Number(short[1]) : 2000 + Number(short[1]);
  return null;
}

const NAME_SUFFIX = /^(Jr\.?|Sr\.?|II|III|IV|Ph\.?D\.?|M\.?D\.?)$/i;

// "Suzanne Collins, Guillaume Fournier (Translator), Hanna Hörl (Illustrator)" → who did what.
function peopleOf(raw) {
  const result = { authors: [], illustrators: [], translators: [], others: [] };
  const pieces = [];
  for (const piece of raw.split(/,\s+/)) {
    if (NAME_SUFFIX.test(piece.trim()) && pieces.length > 0) pieces[pieces.length - 1] += `, ${piece.trim()}`;
    else pieces.push(piece);
  }
  for (const piece of pieces) {
    const roles = [...piece.matchAll(/\(([^)]*)\)/g)].map((match) => match[1].toLowerCase());
    // "(Illustrator)" and the like say what someone did; a bracket the dataset cut off ("(Editor") too.
    const name = clean(piece.replace(/\([^)]*\)/g, "").replace(/\s*\([^)]*$/, ""));
    if (!name || name === "more…" || name.length > 80 || /^(anonymous|unknown|various)$/i.test(name)) continue;
    const work = roles.filter((role) => role !== "goodreads author" && !role.includes("pseudonym"));
    let list = result.others;
    if (work.length === 0 || work.some((role) => /^(writer|author|creator|text|story)/.test(role))) list = result.authors;
    else if (work.some((role) => /illustrat|artist|^art|drawings|pictures/.test(role))) list = result.illustrators;
    else if (work.some((role) => /transl|ترجمة|übersetz|tradu/.test(role))) list = result.translators;
    if (!list.includes(name)) list.push(name);
  }
  if (result.authors.length === 0) result.authors = result.others.slice(0, 2); // an anthology known by its editor
  return { authors: result.authors.slice(0, 4), illustrators: result.illustrators.slice(0, 3), translators: result.translators.slice(0, 3) };
}

// The tags come most fitting first, so a book tagged "Young Adult" before "Childrens" (The Hobbit)
// is for teenagers, and one tagged the other way round is for children.
function ageGroupOf(tagList) {
  if (tagList.includes("Picture Books")) return "0-5";
  if (tagList.includes("Middle Grade")) return "9-12";
  for (const tag of tagList) {
    if (tag === "Childrens" || tag === "Juvenile" || tag === "Kids" || tag === "Chapter Books") return "6-8";
    if (tag === "Young Adult" || tag === "Teen") return "13-17";
  }
  return "adult";
}

const DISCOUNTS = [10, 15, 20, 25, 30, 40];
const BASE_PRICE = { Paperback: 7, "Mass market paperback": 5, Hardcover: 13, "Board book": 5, "Box set": 24, "Leather bound": 20, "Spiral bound": 9 };

// Whole cents, always ending in 49 or 99. Longer and sturdier books cost more; children's books less.
function pricesFor(id, format, pages, ageGroup) {
  const h = hash(id);
  let euros = BASE_PRICE[format] + Math.min(pages ?? 280, 1200) / 55 + (h % 500) / 100;
  if (ageGroup === "0-5" || ageGroup === "6-8") euros *= 0.8;
  return pricedAt(id, euros);
}

// What manga costs in the shops: about €8–11 a volume, more for three volumes in one book or a
// light novel, and a box set close to its volumes' price.
function mangaEuros(id, volume) {
  const h = hash(`price-${id}`);
  const count = volumesIn(volume.seriesNumber);
  if (volume.boxSet) return count * 6 + (h % 1000) / 100;
  if (volume.novel) return 11 + (h % 400) / 100;
  if (count > 1) return 12 + count + (h % 300) / 100;
  return 8 + (h % 300) / 100;
}

// The list price from a rough amount in euros, and now and then a discount (both from the ID).
function pricedAt(id, euros) {
  const h = hash(id);
  const listPriceCents = Math.max(399, Math.round(euros * 2) * 50 - 1);
  let priceCents = listPriceCents;
  if ((h >>> 8) % 100 < 22) {
    const percent = DISCOUNTS[(h >>> 16) % DISCOUNTS.length];
    priceCents = Math.max(299, Math.round((listPriceCents * (100 - percent)) / 1000) * 10 - 1);
  }
  return { priceCents, listPriceCents };
}

function stockFor(id, bestseller) {
  const h = hash(`stock-${id}`);
  const roll = h % 100;
  if (bestseller || roll < 80) return { availability: "in_stock", stock: 2 + ((h >>> 8) % 58) };
  if (roll < 94) return { availability: "supplier", stock: 0 }; // ordered from the publisher when someone buys it
  return { availability: "out_of_stock", stock: 0 };
}

// ---------- manga volumes ----------

const mostCommon = (counts) => (counts ? [...counts].sort((a, b) => b[1] - a[1])[0][0] : null);
function tally(map, key, value) {
  if (!map.has(key)) map.set(key, new Map());
  map.get(key).set(value, (map.get(key).get(value) ?? 0) + 1);
}

// "Volume 2 of One Piece, the manga by Eiichiro Oda, in the English edition from Viz Media."
function describeVolume(volume, series) {
  if (!series || !volume.seriesNumber) return null;
  const name = series.replace(/\s*\(light novel\)$/, "");
  const count = volumesIn(volume.seriesNumber);
  const which = count > 1 ? `Volumes ${volume.seriesNumber.replace("-", " to ")} of ${name}` : `Volume ${volume.seriesNumber} of ${name}`;
  const together = count > 1 ? (volume.boxSet ? ", together in a box" : " in one book") : "";
  const kind = volume.novel ? "the light novel series" : "the manga";
  return `${which}${together}: ${kind} by ${volume.author}, in the English edition from ${volume.publisher}.`;
}

// Adds the volumes from the second list that the main dataset doesn't have, as books of the shop.
async function addMangaVolumes(candidates, adultOnly, parentOf, skipped) {
  let text;
  try {
    await download(MANGA_DATASET_URL, MANGA_FILE, 30_000_000, "the list of manga volumes (39 MB)");
    text = await readFile(MANGA_FILE, "utf8");
  } catch (error) {
    console.log(`Manga volumes: left out this time (${error.message}). Run the seed again later to add them.`);
    return;
  }
  const { books: volumes } = readMangaVolumes(parseCsv(text), { fold });

  // What the main dataset already has: by ISBN, by title and author, and by series and volume. Its
  // spelling of a series wins, and its readers' age groups are the best guess for the same series.
  const isbns = new Set();
  const titles = new Set();
  const seriesVolumes = new Set();
  const seriesSpelling = new Map();
  const ageBySeries = new Map();
  const ageByAuthor = new Map();
  const keptByAuthor = new Map();
  const comicsAuthors = new Set();
  for (const book of candidates) {
    if (book.isbn) {
      isbns.add(book.isbn);
      if (book.isbn.length === 10) isbns.add(isbn13From10(book.isbn));
    }
    titles.add(`${fold(book.title)}|${fold(book.authors[0])}`);
    if (book.series) {
      const key = seriesKey(book.series, fold);
      if (!seriesSpelling.has(key)) seriesSpelling.set(key, book.series);
      if (book.seriesNumber) seriesVolumes.add(`${key}|${book.seriesNumber}`);
      tally(ageBySeries, key, book.ageGroup);
    }
    const comics = book.shelves.some((slug) => parentOf.get(slug) === "manga-comics");
    for (const name of book.authors) {
      tally(ageByAuthor, fold(name), book.ageGroup);
      keptByAuthor.set(fold(name), (keptByAuthor.get(fold(name)) ?? 0) + 1);
      if (comics) comicsAuthors.add(fold(name));
    }
  }

  const left = { adult: 0, duplicate: 0, notManga: 0 };
  let added = 0;
  for (const volume of volumes) {
    const author = fold(volume.author);
    const key = volume.series ? seriesKey(volume.series, fold) : null;
    // Adult-only in the main dataset: the series, or most of what the author has there.
    if ((key && adultOnly.series.has(key)) || (adultOnly.authors.get(author) ?? 0) > (keptByAuthor.get(author) ?? 0)) {
      left.adult++;
      continue;
    }
    // A "light novel" by an author the main dataset knows only for other books is not one
    // (Lewis Carroll's Alice, in a manga publisher's illustrated edition).
    if (volume.novel && keptByAuthor.has(author) && !comicsAuthors.has(author)) {
      left.notManga++;
      continue;
    }
    if (
      isbns.has(volume.isbn) ||
      isbns.has(volume.isbn10) ||
      titles.has(`${fold(volume.title)}|${author}`) ||
      (key && volume.seriesNumber && seriesVolumes.has(`${key}|${volume.seriesNumber}`))
    ) {
      left.duplicate++;
      continue;
    }

    const series = key ? (seriesSpelling.get(key) ?? volume.series) : null;
    const ageGroup =
      volume.amazonCategory === "Children's Books"
        ? "9-12"
        : volume.amazonCategory === "Teen & Young Adult"
          ? "13-17"
          : (mostCommon(key ? ageBySeries.get(key) : null) ?? mostCommon(ageByAuthor.get(author)) ?? "adult");
    const id = `7${volume.isbn10.slice(0, 9)}`; // ten digits: never one of the main dataset's IDs
    const shelf = volume.novel ? "light-novels" : "manga";
    candidates.push({
      id,
      slug: slugify(volume.title, "book"),
      title: volume.title,
      authors: [volume.author],
      illustrators: [],
      translators: [],
      description: describeVolume(volume, series),
      language: "English",
      isbn: volume.isbn,
      format: volume.boxSet ? "Box set" : "Paperback",
      pages: null,
      publisher: volume.publisher,
      publishYear: null,
      firstPublishYear: null,
      series,
      seriesNumber: volume.seriesNumber,
      awards: [],
      rating: null,
      ratingsCount: 0,
      coverUrl: volume.coverUrl,
      ageGroup,
      primaryCategory: shelf,
      shelves: [shelf],
      euros: mangaEuros(id, volume),
    });
    added++;
  }
  skipped.duplicate += left.duplicate;
  skipped.excluded += left.adult;
  console.log(
    `Manga volumes: added ${added} (${volumes.filter((v) => v.novel).length} of the list are light novels); ` +
      `${left.duplicate} were already in the shop, ${left.adult} adult-only, ${left.notManga} not manga.`,
  );
}

// ---------- main ----------

async function main() {
  try {
    process.loadEnvFile(".env.local");
  } catch {
    // no .env.local (for example on a server): DATABASE_URL must already be set
  }
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set. Copy .env.example to .env.local.");

  await download(DATASET_URL, DATA_FILE, 50_000_000, "the dataset (74 MB)");
  console.log("Reading the dataset…");
  const records = parseCsv(await readFile(DATA_FILE, "utf8"));
  const header = records.next().value;
  const column = Object.fromEntries(header.map((name, index) => [name, index]));
  for (const needed of ["bookId", "title", "author", "genres", "bookFormat", "coverImg"]) {
    if (!(needed in column)) throw new Error(`The dataset has no "${needed}" column. Delete data/books.csv and run this again.`);
  }

  // Which genre tag leads to which categories.
  const byTag = new Map();
  const parentOf = new Map();
  for (const department of DEPARTMENTS) {
    for (const category of department.categories) {
      parentOf.set(category.slug, department.slug);
      for (const tag of category.genres) byTag.set(tag, [...(byTag.get(tag) ?? []), category]);
    }
  }

  const candidates = [];
  const seenIds = new Set();
  const seenTitles = new Set();
  const skipped = { notPrinted: 0, duplicate: 0, excluded: 0, noShelf: 0, incomplete: 0 };
  // Authors and series left out as adult-only, so their manga stays out of the second list too.
  const adultOnly = { authors: new Map(), series: new Set() };

  for (const record of records) {
    const get = (name) => (record[column[name]] ?? "").trim();
    const id = get("bookId").match(/^\d{1,12}/)?.[0];
    const title = clean(get("title"));
    if (!id || !title || title.length > 300) {
      skipped.incomplete++;
      continue;
    }

    const format = formatOf(get("bookFormat"));
    if (!format) {
      skipped.notPrinted++;
      continue;
    }

    const tagList = parseList(get("genres"));
    const tags = new Set(tagList);
    if (tagList.some((tag) => EXCLUDED_TAGS.has(tag))) {
      skipped.excluded++;
      for (const name of peopleOf(get("author")).authors) adultOnly.authors.set(fold(name), (adultOnly.authors.get(fold(name)) ?? 0) + 1);
      const seriesName = get("series").replace(/\s*#.*$/, "").trim();
      if (seriesName) adultOnly.series.add(seriesKey(seriesName, fold));
      continue;
    }

    const people = peopleOf(get("author"));
    if (people.authors.length === 0) {
      skipped.incomplete++;
      continue;
    }
    const titleKey = `${fold(title)}|${fold(people.authors[0])}`;
    if (seenIds.has(id) || seenTitles.has(titleKey)) {
      skipped.duplicate++;
      continue;
    }

    // Shelves: every category one of its tags leads to, in the order of the tags (the dataset lists
    // the most fitting genre first), so the first one found is the book's main category.
    const nonfiction = tags.has("Nonfiction");
    const fiction = !nonfiction && tagList.some((tag) => FICTION_TAGS.has(tag));
    const shelves = [];
    for (const tag of tagList) {
      for (const category of byTag.get(tag) ?? []) {
        if (category.only === "fiction" && nonfiction) continue;
        if (category.only === "nonfiction" && fiction) continue;
        if (!shelves.includes(category.slug)) shelves.push(category.slug);
      }
    }
    const rawLanguage = get("language");
    const language = NO_LANGUAGE.has(rawLanguage) ? null : (LANGUAGE_NAMES[rawLanguage] ?? rawLanguage.replace(/[;,(].*$/, "").trim());

    // A children's or comics shelf says more about a book than "Fantasy" does, so it leads.
    // A book whose tags only say "Fiction" or "Nonfiction" sits in that department without a
    // category; one with no usable tags at all is kept only if it can go on a language shelf
    // (decided further down, once we know which languages have a shelf).
    const ageGroup = ageGroupOf(tagList);
    const forChildren = ageGroup === "0-5" || ageGroup === "6-8" || ageGroup === "9-12";
    const primaryCategory =
      shelves.find((slug) => parentOf.get(slug) === "manga-comics") ??
      (forChildren ? shelves.find((slug) => ["picture-books", "middle-grade", "childrens"].includes(slug)) : undefined) ??
      shelves[0] ??
      (nonfiction ? "non-fiction" : tagList.some((tag) => tag === "Fiction" || tag === "Roman" || tag.endsWith(" Literature")) ? "fiction" : null);
    if (!primaryCategory && (!language || language === "English")) {
      skipped.noShelf++;
      continue;
    }

    const seriesMatch = get("series").match(/^(.*?)\s*#\s*([\d.]+(?:\s*[-–]\s*[\d.]+)?)/);
    const series = clean(seriesMatch ? seriesMatch[1] : get("series")).slice(0, 120) || null;
    const seriesNumber = seriesMatch ? seriesMatch[2].replace(/\s/g, "").replace("–", "-") : null;

    const pages = Number.parseInt(get("pages"), 10);
    const publishYear = yearOf(get("publishDate"));
    const firstYear = yearOf(get("firstPublishDate"));
    const isbn = get("isbn").replace(/[^0-9Xx]/g, "");
    const rating = Number.parseFloat(get("rating"));
    const ratingsCount = Number.parseInt(get("numRatings"), 10) || 0;
    const awards = parseList(get("awards")).slice(0, 8);
    const cover = get("coverImg");
    const description = get("description").replace(/\r/g, "").replace(/[ \t]+/g, " ").replace(/\s*\(less\)\s*$/, "").trim();

    seenIds.add(id);
    seenTitles.add(titleKey);
    candidates.push({
      id,
      slug: slugify(title, "book"),
      title,
      ...people,
      description: description.length >= 40 ? description.slice(0, 6000) : null,
      language,
      isbn: /^(97[89]\d{10}|\d{9}[\dXx])$/.test(isbn) && !/^9{10,}$/.test(isbn) ? isbn.toUpperCase() : null,
      format,
      pages: pages >= 8 && pages <= 5000 ? pages : null,
      publisher: clean(get("publisher")).slice(0, 120) || null,
      publishYear,
      firstPublishYear: firstYear && (!publishYear || firstYear <= publishYear) ? firstYear : null,
      series,
      seriesNumber,
      awards,
      rating: rating > 0 && rating <= 5 ? rating : null,
      ratingsCount,
      coverUrl: /^https:\/\/[\w.-]+\//.test(cover) ? cover : null,
      ageGroup,
      primaryCategory,
      shelves,
    });
  }

  await addMangaVolumes(candidates, adultOnly, parentOf, skipped);

  // The languages department: one category per language with enough books, biggest first.
  const languageCounts = new Map();
  for (const book of candidates) {
    if (book.language && book.language !== "English") languageCounts.set(book.language, (languageCounts.get(book.language) ?? 0) + 1);
  }
  const languageCategories = [...languageCounts]
    .filter(([, count]) => count >= MIN_BOOKS_FOR_LANGUAGE)
    .sort((a, b) => b[1] - a[1])
    .map(([language]) => ({ slug: `in-${slugify(language, "language")}`, name: language, language }));
  const languageSlug = new Map(languageCategories.map((category) => [category.language, category.slug]));

  // A book that found no shelf of its own stays only if its language has one.
  const books = candidates.filter((book) => {
    if (book.primaryCategory) return true;
    if (languageSlug.has(book.language)) {
      book.primaryCategory = languageSlug.get(book.language);
      return true;
    }
    skipped.noShelf++;
    return false;
  });

  // One spelling per author: "Gabriel Garcia Marquez" and "Gabriel García Márquez" are one person,
  // known by whichever spelling appears on more books.
  const spellings = new Map();
  for (const book of books) {
    for (const name of book.authors) {
      const key = fold(name);
      if (!spellings.has(key)) spellings.set(key, new Map());
      spellings.get(key).set(name, (spellings.get(key).get(name) ?? 0) + 1);
    }
  }
  const canonical = new Map();
  for (const [key, counts] of spellings) canonical.set(key, [...counts].sort((a, b) => b[1] - a[1])[0][0]);

  const authorBooks = new Map();
  const seriesBooks = new Map();
  for (const book of books) {
    book.authors = [...new Set(book.authors.map((name) => canonical.get(fold(name)) ?? name))];
    for (const name of book.authors) authorBooks.set(name, (authorBooks.get(name) ?? 0) + 1);
    if (book.series) seriesBooks.set(book.series, (seriesBooks.get(book.series) ?? 0) + 1);
  }

  // Slugs must be unique: the second "John Smith"-like clash gets "-2".
  function withSlugs(counts, fallback) {
    const used = new Set();
    return [...counts].map(([name, bookCount]) => {
      const base = slugify(name, fallback);
      let slug = base;
      for (let n = 2; used.has(slug); n++) slug = `${base}-${n}`;
      used.add(slug);
      return { slug, name, folded: fold(name), bookCount };
    });
  }
  const authorRows = withSlugs(authorBooks, "author");
  const seriesRows = withSlugs(seriesBooks, "series");

  // Bestsellers: the most read books in the catalogue (the top 3% by number of reader ratings).
  const byPopularity = [...books].sort((a, b) => b.ratingsCount - a.ratingsCount);
  const bestsellers = new Set(byPopularity.slice(0, Math.round(books.length * 0.03)).map((book) => book.id));

  const categoryCounts = new Map();
  for (const book of books) {
    // Every shelf the book is on, plus the departments those shelves belong to.
    const slugs = new Set([book.primaryCategory, ...book.shelves]);
    for (const slug of book.shelves) slugs.add(parentOf.get(slug));
    if (languageSlug.has(book.language)) {
      slugs.add(languageSlug.get(book.language));
      slugs.add(LANGUAGES_DEPARTMENT.slug);
    }
    book.categorySlugs = [...slugs];
    for (const slug of slugs) categoryCounts.set(slug, (categoryCounts.get(slug) ?? 0) + 1);

    book.bestseller = bestsellers.has(book.id);
    // A paperback manga volume or light novel costs what the other volumes of its series cost, and
    // a box set about what its volumes cost together ("Volumes 47-70" in the title says how many).
    const comicsShelf = book.primaryCategory === "manga" || book.primaryCategory === "light-novels";
    if (book.euros === undefined && comicsShelf && /\bbox(ed)? ?set\b/i.test(book.title)) {
      const range = book.title.match(/(\d{1,3})\s*[-–]\s*(\d{1,3})/);
      book.format = "Box set";
      book.euros = mangaEuros(book.id, { seriesNumber: range ? `${range[1]}-${range[2]}` : "1-10", boxSet: true, novel: false });
    } else if (book.euros === undefined && comicsShelf && book.format === "Paperback" && (book.pages ?? 200) <= 320) {
      book.euros = mangaEuros(book.id, { seriesNumber: book.seriesNumber, boxSet: false, novel: book.primaryCategory === "light-novels" });
    }
    const prices = book.euros === undefined ? pricesFor(book.id, book.format, book.pages, book.ageGroup) : pricedAt(book.id, book.euros);
    Object.assign(book, prices, stockFor(book.id, book.bestseller));
    delete book.euros;
    // What the search looks through, most important first.
    book.searchTitle = fold(book.title);
    book.searchAuthors = book.authors.map(fold).join(" ");
    book.searchOther = [book.series, book.publisher, ...book.illustrators, ...book.translators].filter(Boolean).map(fold).join(" ") + ` ${book.isbn ?? ""}`;
    delete book.shelves;
  }

  const categoryRows = [];
  [...DEPARTMENTS, { ...LANGUAGES_DEPARTMENT, categories: languageCategories }].forEach((department, d) => {
    categoryRows.push({ slug: department.slug, name: department.name, parentSlug: null, position: d, bookCount: categoryCounts.get(department.slug) ?? 0 });
    department.categories.forEach((category, c) => {
      categoryRows.push({ slug: category.slug, name: category.name, parentSlug: department.slug, position: c, bookCount: categoryCounts.get(category.slug) ?? 0 });
    });
  });

  // Cover pictures: the same file exists on several servers. Ask each for the covers of forty
  // well-known books and point the whole catalogue at the one that sends the most.
  console.log("Checking which image server has the covers…");
  const sample = byPopularity.filter((book) => book.coverUrl).slice(0, 40).map((book) => book.coverUrl);
  const covers = await pickCoverHost(sample);
  if (covers.best) {
    for (const book of books) if (book.coverUrl) book.coverUrl = withHost(book.coverUrl, covers.best);
    console.log(`Covers: ${describeScores(covers.scores)}. Using ${new URL(covers.best).hostname}.`);
  } else {
    console.log(
      "Covers: none of the image servers answered (is this computer online?). The addresses from the dataset are kept;\n" +
        "        run `npm run db:covers` later to check again without refilling the catalogue.",
    );
  }

  console.log(
    `Kept ${books.length} books. Left out: ${skipped.notPrinted} e-books and audiobooks, ${skipped.duplicate} duplicates, ` +
      `${skipped.excluded} adult-only, ${skipped.noShelf} without a genre, ${skipped.incomplete} incomplete.`,
  );

  // ---------- writing ----------
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    await client.query("BEGIN");

    // Each batch travels as ONE piece of JSON, which Postgres unpacks into rows itself: far fewer
    // round trips than a query per book, and no limit on parameters to worry about.
    const batches = (rows, size) => Array.from({ length: Math.ceil(rows.length / size) }, (_, i) => rows.slice(i * size, (i + 1) * size));

    await client.query("DELETE FROM categories WHERE slug <> ALL($1)", [categoryRows.map((row) => row.slug)]);
    // Departments first: a category's parent must exist before the category does.
    for (const rows of [categoryRows.filter((row) => !row.parentSlug), categoryRows.filter((row) => row.parentSlug)]) {
      await client.query(
        `INSERT INTO categories (slug, name, parent_slug, position, book_count)
         SELECT slug, name, "parentSlug", position, "bookCount"
         FROM jsonb_to_recordset($1::jsonb) AS x(slug text, name text, "parentSlug" text, position int, "bookCount" int)
         ON CONFLICT (slug) DO UPDATE SET name = excluded.name, parent_slug = excluded.parent_slug,
           position = excluded.position, book_count = excluded.book_count`,
        [JSON.stringify(rows)],
      );
    }

    for (const [table, rows] of [["authors", authorRows], ["series", seriesRows]]) {
      await client.query(`DELETE FROM ${table}`);
      for (const batch of batches(rows, 5000)) {
        await client.query(
          `INSERT INTO ${table} (slug, name, folded, book_count)
           SELECT slug, name, folded, "bookCount"
           FROM jsonb_to_recordset($1::jsonb) AS x(slug text, name text, folded text, "bookCount" int)`,
          [JSON.stringify(batch)],
        );
      }
    }

    const list = (name) => `ARRAY(SELECT jsonb_array_elements_text(x."${name}"))`;
    let written = 0;
    for (const batch of batches(books, 1000)) {
      await client.query(
        `INSERT INTO books (
           id, slug, title, authors, illustrators, translators, description, language, isbn, format, pages, publisher,
           publish_year, first_publish_year, series, series_number, awards, rating, ratings_count, cover_url,
           price_cents, list_price_cents, availability, stock, bestseller, age_group, primary_category, category_slugs, search_doc)
         SELECT
           x.id, x.slug, x.title, ${list("authors")}, ${list("illustrators")}, ${list("translators")}, x.description, x.language, x.isbn,
           x.format, x.pages, x.publisher, x."publishYear", x."firstPublishYear", x.series, x."seriesNumber", ${list("awards")},
           x.rating, x."ratingsCount", x."coverUrl", x."priceCents", x."listPriceCents", x.availability, x.stock, x.bestseller,
           x."ageGroup", x."primaryCategory", ${list("categorySlugs")},
           setweight(to_tsvector('simple', x."searchTitle"), 'A') ||
           setweight(to_tsvector('simple', x."searchAuthors"), 'B') ||
           setweight(to_tsvector('simple', x."searchOther"), 'C')
         FROM jsonb_to_recordset($1::jsonb) AS x(
           id text, slug text, title text, authors jsonb, illustrators jsonb, translators jsonb, description text, language text,
           isbn text, format text, pages int, publisher text, "publishYear" int, "firstPublishYear" int, series text,
           "seriesNumber" text, awards jsonb, rating real, "ratingsCount" int, "coverUrl" text, "priceCents" int,
           "listPriceCents" int, availability text, stock int, bestseller boolean, "ageGroup" text, "primaryCategory" text,
           "categorySlugs" jsonb, "searchTitle" text, "searchAuthors" text, "searchOther" text)
         ON CONFLICT (id) DO UPDATE SET
           slug = excluded.slug, title = excluded.title, authors = excluded.authors, illustrators = excluded.illustrators,
           translators = excluded.translators, description = excluded.description, language = excluded.language,
           isbn = excluded.isbn, format = excluded.format, pages = excluded.pages, publisher = excluded.publisher,
           publish_year = excluded.publish_year, first_publish_year = excluded.first_publish_year, series = excluded.series,
           series_number = excluded.series_number, awards = excluded.awards, rating = excluded.rating,
           ratings_count = excluded.ratings_count, cover_url = excluded.cover_url, price_cents = excluded.price_cents,
           list_price_cents = excluded.list_price_cents, availability = excluded.availability, stock = excluded.stock,
           bestseller = excluded.bestseller, age_group = excluded.age_group, primary_category = excluded.primary_category,
           category_slugs = excluded.category_slugs, search_doc = excluded.search_doc`,
        [JSON.stringify(batch)],
      );
      written += batch.length;
      process.stdout.write(`\rWriting books… ${written}/${books.length}`);
    }
    process.stdout.write("\n");

    // Books that are no longer in the dataset leave the shop (and any cart or wishlist they were in).
    const removed = await client.query("DELETE FROM books WHERE id <> ALL($1)", [books.map((book) => book.id)]);
    await client.query("COMMIT");
    await client.query("ANALYZE books"); // fresh statistics, so Postgres plans the searches well

    console.log(
      `Done: ${books.length} books, ${authorRows.length} authors, ${seriesRows.length} series, ${categoryRows.length} categories` +
        (removed.rowCount ? `, ${removed.rowCount} old books removed.` : "."),
    );
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    if (error.code === "42P01") throw new Error("The catalogue tables don't exist yet. Run `npm run db:migrate` first, then this again.");
    throw error;
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error(error.message ?? error);
  process.exit(1);
});
