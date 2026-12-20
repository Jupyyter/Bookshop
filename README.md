# Endleaf, an online bookshop

A bookshop with about 40,900 books, delivered to more than 200 countries: a home page with a book
of the week and shelves, categories, search with suggestions and filters, cart, a one-page checkout
slip, card payments through Stripe, orders tracked step by step on real working days,
returns and refunds, and an account page with orders (returns included), addresses and saved cards.

Built with Next.js 16 (App Router), React 19, Tailwind CSS 4, Drizzle ORM on PostgreSQL, Better Auth
and Stripe Checkout.

An endleaf is the blank page at the front of a book. The name lives in one place, `src/lib/site.ts`:
change it there and the header, emails, receipt and browser tab follow. The same file holds the
customer service email and phone number shown in the footer and on the help page. **Those two are
placeholders** (the `.example` domain and the London 020 7946 0xxx numbers are reserved for
examples and reach nobody): put the shop's real ones there.

## Run it

You need Node 22 or newer and Docker Desktop.

Updating an older copy of this project, in PowerShell (the zip holds the project's files
directly, so it goes straight into the project folder; your `.env.local` is not in it and is not touched):

```powershell
cd C:\bookshop   # your project folder
# Files the new version no longer has: left behind, some would stop `npm run build`.
# (The account's addresses and cards are sections of the account page now, returns are part of
# their order, and the tracking map is gone.)
Remove-Item -Recurse -Force src\app\account\addresses, src\app\account\cards -ErrorAction SilentlyContinue
Remove-Item -Recurse -Force -LiteralPath "src\app\help\[topic]" -ErrorAction SilentlyContinue
Remove-Item -Force src\app\account\returns\page.tsx, src\components\address-form.tsx, src\components\account-buttons.tsx -ErrorAction SilentlyContinue
Remove-Item -Force src\lib\openlibrary.ts, src\components\checkout-button.tsx, src\components\category-menu.tsx, src\app\favicon.ico -ErrorAction SilentlyContinue
Remove-Item -Force src\components\tracking-map.tsx, src\lib\geocode.ts, scripts\copy-map-worker.mjs, public\maplibre-gl-worker.mjs -ErrorAction SilentlyContinue
Expand-Archive -Path "$HOME\Downloads\bookshop-update.zip" -DestinationPath (Get-Location).Path -Force
Select-String -Path package.json -Pattern "scripts/dev.mjs"   # must print a line; if it prints nothing, the files didn't land here

npm install              # brings node_modules in line with package.json (the map library is gone)
docker compose up -d     # PostgreSQL on port 15432 and Mailpit (the test inbox) on port 8025
npm run db:migrate       # creates and updates the tables
npm run db:seed          # downloads the book data (74 MB and 39 MB, once), then fills the catalogue in about 15 seconds
npm run dev              # http://localhost:3000
```

Starting from nothing: copy `.env.example` to `.env.local` and fill it in first (the comments in
that file say where each value comes from), then run the last five commands above.

Good to know:

- **Open the site at `http://localhost:3000`**, not `127.0.0.1`, or sign-in refuses the request.
- **Emails** (confirm your address, order confirmation, order delivered, returns) land in Mailpit at
  `http://localhost:8025` unless `SMTP_URL` points at a real mail server.
- **Payments are in Stripe's test mode.** Pay with card `4242 4242 4242 4242`, any future date,
  any CVC. `src/lib/stripe.ts` refuses live keys on purpose; that check is the one thing to remove
  if the shop ever takes real money.
- **Signed in with saved cards, you pick the card on the checkout**, and Stripe's page opens with
  that card ready: the payment is still confirmed there. Stripe's page can't be told which card to
  start with, so just before it opens the picked card becomes the only one marked
  `allow_redisplay: always` (the cards the page offers) and the others `limited`: still saved, just
  not offered that time (`offerOnPaymentPage` in `src/lib/saved-cards.ts`). "A new card" marks them
  all `limited`, and the page starts with an empty card form.
- **Webhook** (optional on your own computer): `stripe listen --forward-to localhost:3000/api/stripe/webhook`
  and put the `whsec_…` it prints in `.env.local`. Without it orders are still created, because
  the thank-you page confirms the payment with Stripe as well. On a real server the webhook is
  required: it is what creates the order when a buyer pays and closes the tab.
- **Deliveries take working days, like a real shop's.** An order paid by 14:00 (16:00 for express,
  Bucharest time) leaves the warehouse that evening, later ones the next working day; parcels travel
  at night, wait at the hubs over the weekend, and the van delivers between 10:00 and 17:00 on a
  working day: two to three working days at home, longer abroad (`src/lib/courier.ts`). Returns and
  refunds follow the same calendar. To try a whole order, return and refund in minutes, set
  `DELIVERY_SPEEDUP=1800` in `.env.local` and restart, or run `npm run orders:hurry` to speed up the
  orders already under way.
- **The shop's clock** (`src/lib/clock.ts`, started by `src/instrumentation.ts`) emails buyers when
  their parcel arrives and sends the refunds that are due, every few seconds, whether or not anyone
  has a page open. It runs inside `npm run dev` and `npm start`; on a host that only runs the app
  per request, a scheduled job has to call it instead.
- **Adding a card on the account page** happens in a pop-up with Stripe's own card form. It needs
  the *publishable* key: Dashboard → Developers → API keys → Publishable key (`pk_test_…`), as
  `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` in `.env.local`, then restart. Without it, "Add a card" opens
  Stripe's page instead, like before. Only test keys are accepted.

### What the migrations change in an existing database

- `0007` adds the catalogue tables, the checkout snapshots and usernames. Carts and wishlists are
  emptied: they pointed at Open Library IDs, which no longer exist.
- `0008` removes orders that were never paid and the `status` column: from now on a row in
  `orders` is always a paid order.
- `0009` makes addresses worldwide: a country, a free "region" (state, province or county) instead
  of a Romanian county code, and an optional postal code. Saved Romanian addresses and the
  addresses on existing orders get their county's name instead of its code ("CJ" becomes "Cluj").
  Orders also keep the buyer's time zone, so emails show dates in it.
- `0010` remembers when each order's "delivered" email went out. Orders already delivered count as
  emailed, so updating doesn't send a burst of emails for old orders.

Paid orders, accounts, addresses and returns are kept. Accounts created before usernames existed
sign in with their email as before.

### When the first page after a change is slow

`npm run dev` prepares each page the first time it is opened, and again after you change a file it
uses. That is the wait you see; Django has no such step because its templates are read as they are.
What helps, most useful first:

- **Let Windows Defender skip the project.** Next's dev server reads and writes thousands of small
  files in `node_modules` and `.next`, and Defender scans every one. Windows Security → Virus &
  threat protection → Manage settings → Exclusions → Add an exclusion → Folder → `D:\bookshop`.
- **Put the project on the internal SSD.** Your log says *Slow filesystem detected* for `D:`. A
  folder on `C:` (or a Windows Dev Drive, made for exactly this) is several times faster.
- **`npm run dev` now warms up.** Right after the server starts it opens the main pages once in the
  background (the list is at the top of `scripts/dev.mjs`) and prints *Warm-up done* when they are
  ready. `npm run dev:plain` starts the server without that.
- **Category and search pages do less.** The numbers next to the filters are counted only when you
  reach for the Filters button (pointing at it is enough, so the pop-up opens complete), not on
  every page load; that was most of the 3 to 9 seconds on a big category.
- **To click around without editing**, use the production version: `npm run build`, then
  `npm start`. Every page is instant there.

## How the shop is put together

| Where | What |
| --- | --- |
| `src/app/globals.css` | The one theme: colours, fonts, buttons, form fields, the shelf, the endpapers and the bookplate. Every page is built from these. |
| `public/endpaper.webp` | The shop's marbled endpaper (a tile that repeats sideways), behind the home page's book of the week, the sign-in page and the footer. It was drawn by a simulation of paper marbling (drops of ink, then combs), in the shop's colours. |
| `src/components/drag-scroller.tsx` | Rows of books that scroll sideways: drag them with the mouse, or use the arrows at their ends. |
| `src/lib/site.ts` | The shop's name, the warehouse's country, the customer service contacts. |
| `src/lib/countries.ts`, `src/lib/pricing.ts` | Where the shop delivers, how each country writes an address, and what delivery costs and how long it takes in each zone. |
| `scripts/seed-books.mjs` | Builds the catalogue from the dataset: cleaning, categories, prices, stock. |
| `scripts/cover-hosts.mjs`, `src/lib/covers.ts`, `src/components/book-cover.tsx` | Where cover pictures come from and what happens when one is missing. |
| `src/lib/books.ts`, `collections.ts` | Reading the catalogue; the collections (Bestsellers, Deals…). |
| `src/lib/listing.ts`, `src/components/listing.tsx`, `filters-dialog.tsx` | Search and filters, shared by search, categories, authors and series; the Filters pop-up. |
| `src/lib/suggest.ts`, `src/components/search-box.tsx` | The suggestions under the search field ("Series: One Piece"). |
| `src/components/site-header.tsx`, `department-nav.tsx`, `department-menu.tsx` | The header in its two versions: wide, with the green bar of departments and their drop-downs; narrower, with the menu button. |
| `src/app/books/[id]/`, `src/components/book-gallery.tsx` | A book's page, with its front, back and spine. |
| `src/app/account/page.tsx`, `src/components/account-details.tsx`, `address-book.tsx`, `saved-cards.tsx` | The account page and its pop-ups. |
| `src/components/modal.tsx` | The pop-up every form uses. |
| `src/app/page.tsx` | The home page. Its sections are listed at the top of the file. |
| `src/app/checkout/`, `src/components/checkout-form.tsx` | The checkout: one slip with the books, the details and the total, and the pop-up for picking a saved address. |
| `src/app/actions/checkout.ts`, `src/lib/orders.ts` | Opening the payment page; turning a payment into an order. |
| `src/lib/courier.ts`, `src/lib/working-days.ts` | The delivery planner: the working days, collection times and the route through the hubs, at home, across Europe and by air. |
| `src/emails/` | The emails. |

### An order exists only once it is paid

Pressing **Continue to payment** on the checkout does not create an order. It saves a row in `checkouts`: a
snapshot of what is about to be paid (books, prices, address, delivery), and opens Stripe's page for
exactly that amount.

- Stripe confirms the payment: the snapshot becomes an order, stock goes down, the delivery is
  planned, the bought books leave the cart and the confirmation email goes out. The webhook and the
  thank-you page both try; whichever is first does the work and the other finds nothing left to do.
- The buyer leaves, or the payment page expires after an hour: the snapshot is deleted. Nothing
  touched the cart, so everything is still in it. Coming back to the checkout, the form is filled
  in again from the snapshot.
- Starting a second checkout closes the first payment page, so an old tab can't pay for the same
  cart twice.

### No "all books" page

With this many books a full list would be useless, so there isn't one. Books are reached through
the home page, the five departments (pointing at one opens its categories), a collection
(`/c/deals`), an author or series page, or search. A search without words shows a prompt, not the
catalogue.

Filters are chosen in the Filters pop-up and live in the address
(`/c/fantasy?cover=Hardcover&lang=English`), so any filtered view can be bookmarked or shared.
Above the books they show as tags like `Cover type/Hardcover`; each tag's × is a plain link.

## The book data

The catalogue comes from the **Best Books Ever** dataset by Lorena Casanova Lozano and Sergio Costa
Planells (2020), [doi:10.5281/zenodo.4265096](https://doi.org/10.5281/zenodo.4265096),
[github.com/scostap/goodreads_bbe_dataset](https://github.com/scostap/goodreads_bbe_dataset),
licensed [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/). The seed script downloads
it into `data/` (ignored by git) the first time it runs. The site credits it in the footer and on
the help page.

Two things follow from that:

- **The licence is non-commercial.** It is fine for a university project or a portfolio. A shop
  that really sells would need book data it is licensed to use commercially.
- **Cover pictures are the real covers, loaded from Goodreads' and Amazon's image servers.** The
  same file sits on several of them, and which one answers has changed over the years, so the shop
  doesn't depend on one:
  - `npm run db:seed` asks each server for forty covers and points the catalogue at the one that
    sends them. `npm run db:covers` does the same check at any later time, without touching
    prices, stock or orders, and prints what each server answered.
  - In the browser, a cover that fails on one server is tried on the others, then on Open Library
    by ISBN (`src/lib/covers.ts`).
  - Only a book with no picture anywhere gets a plain printed cover with its title and author, so
    a page never shows a broken image.

  If the shop shows plain covers everywhere, run `npm run db:covers` and read its first lines:
  they say whether this computer can reach the image servers at all.

**Manga volumes and light novels** also come from a second list, because the first one has the
famous first volumes and the box sets but rarely the volumes in between. It is the *Judging a Book
by Its Cover* dataset (B. K. Iwana, S. T. R. Rizvi, S. Ahmed, A. Dengel and S. Uchida, 2016,
[github.com/uchidalab/book-dataset](https://github.com/uchidalab/book-dataset)): 207,572 books
listed on Amazon, with title, author, ISBN, category and cover. `scripts/manga-volumes.mjs` picks
the manga by publisher (Viz, Kodansha, Yen Press, Seven Seas…), works out the series and volume
from the title, and leaves out drawing guides, art books and adult titles; the seed then adds the
volumes the first list doesn't have (about 600; One Piece goes from 2 books to 50). Its repository
states no licence, so treat it like the first: fine for study and a portfolio, not for a real shop.

The countries the shop delivers to and the towns the delivery planner routes parcels through come
from [Natural Earth](https://www.naturalearthdata.com), which is in the public domain.

Of the 52,478 rows the seed keeps about 40,300, and adds the manga volumes: printed books only (no
e-books or audiobooks), no duplicates, no adult-only titles, and nothing without a usable genre. Ratings are Goodreads ratings
and are labelled as such. Prices, discounts and stock are not in the dataset: the seed works them
out from each book's ID, format and length, so running it again gives the same shop.

To change what goes on which shelf, edit the `DEPARTMENTS` list at the top of
`scripts/seed-books.mjs` and run `npm run db:seed` again. Re-running is safe: books are updated in
place, so carts, wishlists and orders keep working. Stock goes back to its starting numbers.

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the site for development, and prepare the main pages in the background |
| `npm run dev:plain` | The same without preparing anything |
| `npm run build`, `npm start` | Build and run the production version (the database must be running during the build) |
| `npm run lint` | Check the code with ESLint |
| `npm run db:migrate` | Apply the database migrations in `drizzle/` |
| `npm run db:seed` | Fill or refresh the catalogue |
| `npm run orders:hurry` | For trying the shop out: make the orders and returns still under way happen 1800 times sooner |
| `npm run db:covers` | Check which image server has the covers and point the catalogue at it |
| `npm run db:generate` | After editing `src/db/schema.ts`: write the migration for the change |
| `node scripts/check-email.mjs you@example.com` | Check the email settings and send a test email |

## The Google button

"Continue with Google" appears only when `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are set. Its
"G" uses the SVG markup from Google's sign-in branding guidelines; if you want to be certain it
matches Google's current artwork, replace it in `src/components/auth-forms.tsx` with the file from
[Google's kit](https://developers.google.com/identity/branding-guidelines).
