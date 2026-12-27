# Endleaf in detail

What the [README](../README.md) leaves out: the settings, how payments and deliveries work, where everything is in the code, and the book data.

- [Settings](#settings)
- [Payments](#payments)
- [Deliveries, returns and the shop's clock](#deliveries-returns-and-the-shops-clock)
- [How the shop is put together](#how-the-shop-is-put-together)
- [The book data in detail](#the-book-data-in-detail)
- [Faster pages while developing](#faster-pages-while-developing)

## Settings

All of them live in `.env.local`, a copy of `.env.example`. The comments in that file say where each value comes from.

| Setting | Needed? | What it is for |
| --- | --- | --- |
| `DATABASE_URL` | Already right | The database started by `docker compose up -d` |
| `SITE_URL` | Already right | The address of the site, used in Stripe's "return to shop" links, in emails and for sign-in |
| `BETTER_AUTH_SECRET` | Yes | Signs the sign-in cookies |
| `STRIPE_SECRET_KEY` | Yes, to pay | Stripe's test key (`sk_test_…`) |
| `STRIPE_WEBHOOK_SECRET` | On a server | See [Payments](#payments) |
| `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` | Optional | "Add a card" on the account page opens Stripe's form in a pop-up |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Optional | "Continue with Google". Without them the button doesn't appear |
| `SMTP_URL`, `EMAIL_FROM` | Already right | Emails go to Mailpit until `SMTP_URL` points at a real mail server |
| `DELIVERY_SPEEDUP` | Optional | `1800` makes a two-day delivery take about two minutes |

**The shop's name** lives in one place, `src/lib/site.ts`: change it there and the header, emails, receipt and browser tab follow. An endleaf is the blank page at the front of a book. The same file holds the customer service email and phone number shown in the footer and on the help page. Those two are placeholders (the `.example` domain and the London 020 7946 0xxx numbers are reserved for examples and reach nobody), so put the shop's real ones there.

**The Google button** uses the "G" from Google's sign-in branding guidelines. To be certain it matches Google's current artwork, replace it in `src/components/auth-forms.tsx` with the file from [Google's kit](https://developers.google.com/identity/branding-guidelines).

## Payments

The shop runs in Stripe's test mode. `src/lib/stripe.ts` refuses live keys on purpose; that check is the one thing to remove if the shop ever takes real money.

**The webhook** is optional on your own computer: run `stripe listen --forward-to localhost:3000/api/stripe/webhook` and put the `whsec_…` it prints in `.env.local`. Without it orders are still created, because the thank-you page confirms the payment with Stripe as well. On a real server the webhook is required: it is what creates the order when a buyer pays and closes the tab.

**Saved cards.** A signed-in buyer picks the card on the checkout, and Stripe's page opens with that card ready: the payment is still confirmed there. Stripe's page can't be told which card to start with, so just before it opens the picked card becomes the only one marked `allow_redisplay: always` (the cards the page offers) and the others `limited`: still saved, just not offered that time (`offerOnPaymentPage` in `src/lib/saved-cards.ts`). "A new card" marks them all `limited`, and the page starts with an empty card form.

**Adding a card on the account page** happens in a pop-up with Stripe's own card form. It needs the *publishable* key (Dashboard → Developers → API keys → Publishable key, `pk_test_…`) as `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` in `.env.local`, then a restart. Without it, "Add a card" opens Stripe's page instead. Only test keys are accepted.

### An order exists only once it is paid

Pressing **Continue to payment** on the checkout does not create an order. It saves a row in `checkouts`, a snapshot of what is about to be paid (books, prices, address, delivery), and opens Stripe's page for exactly that amount.

- Stripe confirms the payment: the snapshot becomes an order, stock goes down, the delivery is planned, the bought books leave the cart and the confirmation email goes out. The webhook and the thank-you page both try; whichever is first does the work and the other finds nothing left to do.
- The buyer leaves, or the payment page expires after an hour: the snapshot is deleted. Nothing touched the cart, so everything is still in it. Coming back to the checkout, the form is filled in again from the snapshot.
- Starting a second checkout closes the first payment page, so an old tab can't pay for the same cart twice.

## Deliveries, returns and the shop's clock

**Deliveries take working days, like a real shop's** (`src/lib/courier.ts`). An order paid by 14:00 (16:00 for express, Bucharest time) leaves the warehouse that evening, later ones the next working day. Parcels travel at night, wait at the hubs over the weekend, and the van delivers between 10:00 and 17:00 on a working day: two to three working days at home, longer abroad. Returns and refunds follow the same calendar.

To try a whole order, return and refund in minutes, set `DELIVERY_SPEEDUP=1800` in `.env.local` and restart, or run `npm run orders:hurry` to speed up the orders already under way.

**The shop's clock** (`src/lib/clock.ts`, started by `src/instrumentation.ts`) emails buyers when their parcel arrives and sends the refunds that are due, whether or not anyone has a page open. It runs inside `npm run dev` and `npm start`. On a host that only runs the app per request, a scheduled job has to call it instead.

## How the shop is put together

| Where | What |
| --- | --- |
| `src/app/globals.css` | The one theme: colours, fonts, buttons, form fields, the shelf, the endpapers and the bookplate. Every page is built from these. |
| `public/endpaper.webp` | The shop's marbled endpaper (a tile that repeats sideways), behind the home page's book of the week, the sign-in page and the footer. It was drawn by a simulation of paper marbling (drops of ink, then combs), in the shop's colours. |
| `src/app/page.tsx` | The home page. Its sections are listed at the top of the file. |
| `src/components/site-header.tsx`, `department-nav.tsx`, `department-menu.tsx` | The header in its two versions: wide, with the green bar of departments and their drop-downs; narrower, with the menu button. |
| `src/lib/suggest.ts`, `src/components/search-box.tsx` | The suggestions under the search field ("Series: One Piece"). |
| `src/lib/listing.ts`, `src/components/listing.tsx`, `filters-dialog.tsx` | Search and filters, shared by search, categories, authors and series; the Filters pop-up. |
| `src/lib/books.ts`, `collections.ts` | Reading the catalogue; the collections (Bestsellers, Deals…). |
| `src/app/books/[id]/`, `src/components/book-gallery.tsx` | A book's page, with its front, back and spine. |
| `src/app/checkout/`, `src/components/checkout-form.tsx` | The checkout: one slip with the books, the details and the total, and the pop-up for picking a saved address. |
| `src/app/actions/checkout.ts`, `src/lib/orders.ts` | Opening the payment page; turning a payment into an order. |
| `src/lib/courier.ts`, `src/lib/working-days.ts` | The delivery planner: the working days, collection times and the route through the hubs, at home, across Europe and by air. |
| `src/lib/countries.ts`, `src/lib/pricing.ts` | Where the shop delivers, how each country writes an address, and what delivery costs and how long it takes in each zone. |
| `src/app/account/page.tsx`, `src/components/account-details.tsx`, `address-book.tsx`, `saved-cards.tsx` | The account page and its pop-ups. |
| `src/components/modal.tsx` | The pop-up every form uses. |
| `src/components/drag-scroller.tsx` | Rows of books that scroll sideways: drag them with the mouse, or use the arrows at their ends. |
| `src/emails/` | The emails. |
| `scripts/seed-books.mjs` | Builds the catalogue from the dataset: cleaning, categories, prices, stock. |
| `scripts/cover-hosts.mjs`, `src/lib/covers.ts`, `src/components/book-cover.tsx` | Where cover pictures come from and what happens when one is missing. |

**There is no "all books" page.** With this many books a full list would be useless. Books are reached through the home page, the five departments (pointing at one opens its categories), a collection (`/c/deals`), an author or series page, or search. A search without words shows a prompt, not the catalogue.

**Filters live in the address** (`/c/fantasy?cover=Hardcover&lang=English`), so any filtered view can be bookmarked or shared. Above the books they show as tags like `Cover type/Hardcover`; each tag's × is a plain link.

## The book data in detail

The catalogue comes from the **Best Books Ever** dataset by Lorena Casanova Lozano and Sergio Costa Planells (2020), [doi:10.5281/zenodo.4265096](https://doi.org/10.5281/zenodo.4265096), [github.com/scostap/goodreads_bbe_dataset](https://github.com/scostap/goodreads_bbe_dataset), licensed [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/). The seed script downloads it into `data/` (ignored by git) the first time it runs. The site credits it in the footer and on the help page.

Of the 52,478 rows the seed keeps about 40,300, and adds the manga volumes: printed books only (no e-books or audiobooks), no duplicates, no adult-only titles, and nothing without a usable genre. Ratings are Goodreads ratings and are labelled as such. Prices, discounts and stock are not in the dataset: the seed works them out from each book's ID, format and length, so running it again gives the same shop.

**Manga volumes and light novels** also come from a second list, because the first one has the famous first volumes and the box sets but rarely the volumes in between. It is the *Judging a Book by Its Cover* dataset (B. K. Iwana, S. T. R. Rizvi, S. Ahmed, A. Dengel and S. Uchida, 2016, [github.com/uchidalab/book-dataset](https://github.com/uchidalab/book-dataset)): 207,572 books listed on Amazon, with title, author, ISBN, category and cover. `scripts/manga-volumes.mjs` picks the manga by publisher (Viz, Kodansha, Yen Press, Seven Seas…), works out the series and volume from the title, and leaves out drawing guides, art books and adult titles; the seed then adds the volumes the first list doesn't have (about 600; One Piece goes from 2 books to 50). Its repository states no licence, so treat it like the first: fine for study and a portfolio, not for a real shop.

**Cover pictures** are the real covers, loaded from Goodreads' and Amazon's image servers. The same file sits on several of them, and which one answers has changed over the years, so the shop doesn't depend on one:

- `npm run db:seed` asks each server for forty covers and points the catalogue at the one that sends them. `npm run db:covers` does the same check at any later time, without touching prices, stock or orders, and prints what each server answered.
- In the browser, a cover that fails on one server is tried on the others, then on Open Library by ISBN (`src/lib/covers.ts`).
- Only a book with no picture anywhere gets a plain printed cover with its title and author, so a page never shows a broken image.

If the shop shows plain covers everywhere, run `npm run db:covers` and read its first lines: they say whether this computer can reach the image servers at all.

The countries the shop delivers to and the towns the delivery planner routes parcels through come from [Natural Earth](https://www.naturalearthdata.com), which is in the public domain.

**To change what goes on which shelf**, edit the `DEPARTMENTS` list at the top of `scripts/seed-books.mjs` and run `npm run db:seed` again. Re-running is safe: books are updated in place, so carts, wishlists and orders keep working. Stock goes back to its starting numbers.

## Faster pages while developing

`npm run dev` prepares each page the first time it is opened, and again after you change a file it uses. That is the wait you see, and the production version doesn't have it.

- Right after the server starts, `npm run dev` opens the main pages once in the background (the list is at the top of `scripts/dev.mjs`) and prints *Warm-up done* when they are ready. `npm run dev:plain` starts the server without that.
- On Windows, let Windows Defender skip the project folder: the dev server reads and writes thousands of small files in `node_modules` and `.next`, and Defender scans every one. A folder on an internal SSD is faster than one on an external or network drive.
- To click around without editing, run `npm run build`, then `npm start`.
