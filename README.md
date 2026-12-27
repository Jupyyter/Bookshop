# Endleaf

An online bookshop, complete from search to refund. It has about 40,900 books, delivers to more than 200 countries, takes card payments through Stripe, and shows every parcel's way to the door.

Built with Next.js, TypeScript and PostgreSQL.

![The home page, with the book of the week](docs/screenshots/home.png)

| Filters that say how many books each choice leaves | A book's page: price, stock and delivery time |
| --- | --- |
| ![The Filters window over the Fantasy shelf, with two filters chosen](docs/screenshots/filters.png) | ![The page of The Hobbit](docs/screenshots/book.png) |
| **Checkout on one page, with a saved address and card** | **An order on its way from Bucharest to Portland** |
| ![The checkout, with two books and the total to pay](docs/screenshots/checkout.png) | ![An order's tracking, hub by hub, with the day it should arrive](docs/screenshots/tracking.png) |

## What it does

- **Search and filters.** Authors, series and books are suggested as you type. Filters show how many books each choice leaves, and every filtered page has its own address, so it can be bookmarked or shared.
- **A catalogue to walk through.** Five departments, 71 categories, shelves such as Bestsellers and Deals, and a page for every author and series. Books can be saved to a wishlist or compared, up to four side by side.
- **Checkout on one page**, with or without an account. The buyer pays on Stripe's page, with a new card or a saved one, and nothing is ordered until the payment goes through.
- **Deliveries on a real calendar.** Parcels leave on working days, travel from hub to hub, and arrive in working hours. The order's page shows every step and the day it should arrive.
- **Returns and refunds.** Any book can be sent back within 30 days, from the order's page. The money goes back to the same card once the parcel has reached the warehouse.
- **Accounts.** Sign up with an email address, which has to be confirmed, or with Google. The account page keeps orders, returns, addresses and saved cards.
- **Emails** for a new account, a forgotten password, an order, its delivery, a return and its refund.

## How it is built

| Part | Made with |
| --- | --- |
| App | Next.js 16 (App Router), React 19, TypeScript |
| Look | Tailwind CSS 4, with the whole theme in `src/app/globals.css` |
| Data | PostgreSQL 18, Drizzle ORM |
| Accounts | Better Auth |
| Payments | Stripe Checkout, in test mode |
| Emails | Any SMTP server; Mailpit as the test inbox on your own computer |

Three decisions worth knowing about:

1. **An order exists only once it is paid.** *Continue to payment* saves a snapshot of the books, prices, address and delivery, and opens Stripe's page for exactly that amount. When Stripe confirms, the snapshot becomes an order: stock goes down, the delivery is planned and the email goes out. If the buyer leaves, the snapshot is deleted and the cart is as it was.
2. **A payment is never lost or counted twice.** Stripe's webhook and the thank-you page both try to create the order. Whichever comes first does the work, and the other finds nothing left to do. Starting a second checkout closes the first payment page.
3. **Filter counts are worked out only when they are needed.** They took most of the loading time of a big category, so they are counted when the pointer reaches the Filters button, not on every page.

More in [docs/guide.md](docs/guide.md): the settings, saved cards, the delivery calendar, where everything is in the code, and the book data.

## Run it on your computer

You need [Node.js](https://nodejs.org) 22 or newer and [Docker Desktop](https://www.docker.com/products/docker-desktop/) (running).

```bash
git clone https://github.com/Jupyyter/Bookshop.git
cd Bookshop
cp .env.example .env.local   # then fill in the two values below
npm install
docker compose up -d         # PostgreSQL on port 15432, and Mailpit (the test inbox) on port 8025
npm run db:migrate           # creates the tables
npm run db:seed              # downloads the book data once (74 MB and 39 MB), then fills the shop
npm run dev                  # http://localhost:3000
```

Two values in `.env.local` are yours to fill in:

- `BETTER_AUTH_SECRET`: any long random string. The file has a command that makes one.
- `STRIPE_SECRET_KEY`: a free test key from the [Stripe Dashboard](https://dashboard.stripe.com/test/apikeys). It starts with `sk_test_`.

While you try it out:

- Open the site at `http://localhost:3000`, not at `127.0.0.1`, or sign-in refuses the request.
- Emails arrive in the test inbox at `http://localhost:8025`.
- Pay with Stripe's test card `4242 4242 4242 4242`, any future date and any CVC. No real money moves: the shop refuses live keys on purpose.
- To follow a whole order, return and refund in minutes instead of days, run `npm run orders:hurry`, or set `DELIVERY_SPEEDUP=1800` in `.env.local` and restart.

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the site for development, and prepare the main pages in the background |
| `npm run build`, then `npm start` | Build and run the production version (the database must be running during the build) |
| `npm run lint` | Check the code with ESLint |
| `npm run db:migrate` | Create or update the tables |
| `npm run db:seed` | Fill or refresh the catalogue. Carts, wishlists and orders are kept |
| `npm run db:covers` | Check which image server has the covers, and point the catalogue at it |
| `npm run orders:hurry` | Make the orders and returns under way happen 1800 times sooner |
| `node scripts/check-email.mjs you@example.com` | Check the email settings and send a test email |

## The book data

Titles, authors, descriptions and covers are real. Prices, discounts and stock are not: the seed script works them out from each book's ID, format and length.

- Most of the catalogue comes from the [Best Books Ever dataset](https://github.com/scostap/goodreads_bbe_dataset) by Lorena Casanova Lozano and Sergio Costa Planells (2020, [doi:10.5281/zenodo.4265096](https://doi.org/10.5281/zenodo.4265096)), licensed [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/).
- About 600 manga volumes and light novels come from the [Judging a Book by Its Cover dataset](https://github.com/uchidalab/book-dataset) by B. K. Iwana, S. T. R. Rizvi, S. Ahmed, A. Dengel and S. Uchida (2016), which states no licence.
- Countries and towns come from [Natural Earth](https://www.naturalearthdata.com), in the public domain.

The first licence is non-commercial, so this data is fine for study and a portfolio. A shop that really sells would need book data licensed for that.
