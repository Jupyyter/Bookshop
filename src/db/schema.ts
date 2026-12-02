import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  boolean,
  check,
  customType,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  real,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type Stripe from "stripe";
import { RETURN_REASONS } from "../lib/return-rules"; // relative path: drizzle-kit reads this file too
import { users } from "./auth-schema";

// The account tables live in their own file; this makes them part of the same schema.
export * from "./auth-schema";

// ---------- The catalogue ----------
// Filled by `npm run db:seed` (scripts/seed-books.mjs). The shop only reads these tables,
// except for `stock`, which goes down when an order is paid.

// Postgres's type for full-text search: the words of a text, ready to be matched quickly.
const tsvector = customType<{ data: string }>({ dataType: () => "tsvector" });

// The shop's shelves. A row without a parent is a department ("Fiction"); the others are its
// categories ("Fantasy"). The header's menu and the category pages are built from this table.
export const categories = pgTable(
  "categories",
  {
    slug: text("slug").primaryKey(), // the name in addresses: /c/science-fiction
    name: text("name").notNull(),
    parentSlug: text("parent_slug").references((): AnyPgColumn => categories.slug, { onDelete: "cascade" }),
    position: integer("position").notNull().default(0), // order in the menu
    bookCount: integer("book_count").notNull().default(0),
  },
  (table) => [index("categories_parent_idx").on(table.parentSlug, table.position)],
);

export const AVAILABILITY = ["in_stock", "supplier", "out_of_stock"] as const;
export type Availability = (typeof AVAILABILITY)[number];
export const AGE_GROUPS = ["0-5", "6-8", "9-12", "13-17", "adult"] as const;
export type AgeGroup = (typeof AGE_GROUPS)[number];

export const books = pgTable(
  "books",
  {
    id: text("id").primaryKey(), // digits only, like "2767052"
    slug: text("slug").notNull(), // "the-hunger-games": makes the address readable, never looked up
    title: text("title").notNull(),
    authors: text("authors").array().notNull().default(sql`'{}'::text[]`),
    illustrators: text("illustrators").array().notNull().default(sql`'{}'::text[]`),
    translators: text("translators").array().notNull().default(sql`'{}'::text[]`),
    description: text("description"),
    language: text("language"), // "English", "French"… null when unknown
    isbn: text("isbn"),
    format: text("format").notNull(), // "Paperback", "Hardcover"…
    pages: integer("pages"),
    publisher: text("publisher"),
    publishYear: integer("publish_year"), // of this edition
    firstPublishYear: integer("first_publish_year"),
    series: text("series"),
    seriesNumber: text("series_number"), // "1", "2.5", "1-3"
    awards: text("awards").array().notNull().default(sql`'{}'::text[]`),
    rating: real("rating"), // readers' average, 0 to 5
    ratingsCount: integer("ratings_count").notNull().default(0),
    coverUrl: text("cover_url"),
    // Prices are whole cents (1799 = €17.99), never floats. list_price is the price before a
    // discount; when nothing is discounted both are equal.
    priceCents: integer("price_cents").notNull(),
    listPriceCents: integer("list_price_cents").notNull(),
    availability: text("availability").$type<Availability>().notNull(),
    stock: integer("stock").notNull().default(0),
    bestseller: boolean("bestseller").notNull().default(false),
    ageGroup: text("age_group").$type<AgeGroup>().notNull(),
    primaryCategory: text("primary_category").notNull(), // a categories.slug, for the breadcrumb
    // Every shelf the book stands on: its categories AND their departments, so one indexed
    // question ("which books have 'fiction' in this list?") answers both kinds of page.
    categorySlugs: text("category_slugs").array().notNull(),
    // The searchable words (title, authors, series, publisher, ISBN), without accents, weighted
    // so a match in the title counts more than one in the publisher. Written by the seed script.
    searchDoc: tsvector("search_doc").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check("books_id_format", sql`${table.id} ~ '^[0-9]{1,12}$'`),
    check("books_price_positive", sql`${table.priceCents} > 0 AND ${table.listPriceCents} >= ${table.priceCents}`),
    check("books_stock_not_negative", sql`${table.stock} >= 0`),
    check("books_availability_known", sql`${table.availability} IN ('in_stock', 'supplier', 'out_of_stock')`),
    // GIN indexes answer "which rows contain this word / this array element" without reading every row.
    index("books_search_idx").using("gin", table.searchDoc),
    index("books_category_slugs_idx").using("gin", table.categorySlugs),
    index("books_authors_idx").using("gin", table.authors),
    index("books_series_idx").on(table.series),
    index("books_popularity_idx").on(table.ratingsCount.desc()),
  ],
);

export type Book = typeof books.$inferSelect;

// Every author and every series once, with a name for addresses (/author/ursula-k-le-guin) and a
// copy without accents or capitals ("ursula k le guin") that the search compares against.
export const authors = pgTable("authors", {
  slug: text("slug").primaryKey(),
  name: text("name").notNull().unique(),
  folded: text("folded").notNull(),
  bookCount: integer("book_count").notNull().default(0),
});

export const seriesTable = pgTable("series", {
  slug: text("slug").primaryKey(),
  name: text("name").notNull().unique(),
  folded: text("folded").notNull(),
  bookCount: integer("book_count").notNull().default(0),
});

// The most copies of one book a cart can hold. The database enforces it too (see cart_items below).
export const MAX_CART_QUANTITY = 10;

// One row per shopping cart. A guest's cart is found through their cookie;
// a signed-in customer's cart is found through user_id, so it follows them to every device.
export const carts = pgTable("carts", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: text("user_id")
    .unique() // at most one cart per account
    .references(() => users.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(), // for cleaning up old carts later
});

// One row per book in a cart.
export const cartItems = pgTable(
  "cart_items",
  {
    cartId: uuid("cart_id")
      .notNull()
      .references(() => carts.id, { onDelete: "cascade" }), // deleting a cart deletes its items
    bookId: text("book_id")
      .notNull()
      .references(() => books.id, { onDelete: "cascade" }), // only books the shop has
    quantity: integer("quantity").notNull(),
    addedAt: timestamp("added_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    // The same book can appear only once per cart; adding it again raises the quantity.
    primaryKey({ columns: [table.cartId, table.bookId] }),
    // The database itself refuses bad data, even if a bug in our code tries to write it.
    check("cart_items_quantity_range", sql`${table.quantity} BETWEEN 1 AND ${sql.raw(String(MAX_CART_QUANTITY))}`),
  ],
);

export const SHIPPING_METHODS = ["standard", "express"] as const;
export type ShippingMethod = (typeof SHIPPING_METHODS)[number];

export type CheckoutLine = { bookId: string; title: string; unitPriceCents: number; quantity: number };

// A payment in progress: what the buyer is about to pay for, saved the moment they press "Pay"
// and are sent to the payment page. It is NOT an order. When the payment goes through, the order
// is created from this row and the row is deleted; if they never pay, the row is simply thrown
// away (their cart is untouched the whole time).
export const checkouts = pgTable(
  "checkouts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    cartId: uuid("cart_id").references(() => carts.id, { onDelete: "set null" }),
    userId: text("user_id").references(() => users.id, { onDelete: "set null" }),
    email: text("email").notNull(),
    lines: jsonb("lines").$type<CheckoutLine[]>().notNull(), // titles and prices as they were at that moment
    currency: text("currency").notNull(),
    subtotalCents: integer("subtotal_cents").notNull(),
    shippingCents: integer("shipping_cents").notNull(),
    totalCents: integer("total_cents").notNull(),
    shippingMethod: text("shipping_method").$type<ShippingMethod>().notNull(),
    shippingName: text("shipping_name").notNull(),
    shippingPhone: text("shipping_phone"),
    shippingAddress: jsonb("shipping_address").$type<Stripe.Address>().notNull(),
    timeZone: text("time_zone"), // the buyer's, from their browser: the emails show dates in it
    stripeSessionId: text("stripe_session_id").unique(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check("checkouts_totals_add_up", sql`${table.totalCents} = ${table.subtotalCents} + ${table.shippingCents}`),
    index("checkouts_cart_id_idx").on(table.cartId),
  ],
);

// One row per order. An order exists only once it has been paid: it is created from the
// checkout above when Stripe confirms the payment, never before.
export const orders = pgTable(
  "orders",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    cartId: uuid("cart_id").references(() => carts.id, { onDelete: "set null" }),
    // Set when the buyer was signed in. Guest orders stay null and are matched to an account by email.
    userId: text("user_id").references(() => users.id, { onDelete: "set null" }),
    currency: text("currency").notNull(),
    subtotalCents: integer("subtotal_cents").notNull(),
    shippingCents: integer("shipping_cents"),
    totalCents: integer("total_cents"), // the amount Stripe actually charged
    shippingMethod: text("shipping_method").$type<ShippingMethod>(), // null on orders older than this column
    email: text("email"),
    shippingName: text("shipping_name"),
    shippingPhone: text("shipping_phone"),
    shippingAddress: jsonb("shipping_address").$type<Stripe.Address>(),
    timeZone: text("time_zone"), // the buyer's, from their browser (null on older orders)
    stripeSessionId: text("stripe_session_id").unique(),
    stripePaymentIntentId: text("stripe_payment_intent_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    // When the "your order was delivered" email went out (null: not yet, see lib/deliveries.ts).
    deliveredEmailAt: timestamp("delivered_email_at", { withTimezone: true }),
  },
  (table) => [
    check("orders_subtotal_not_negative", sql`${table.subtotalCents} >= 0`),
    // The account's order list looks orders up by account, and by email for orders placed as a guest.
    index("orders_user_id_idx").on(table.userId),
    index("orders_email_idx").on(sql`lower(${table.email})`),
  ],
);

// One row per book in an order. Title and price are copied in at the moment of purchase,
// so the order stays correct even if the book's price or title changes later.
export const orderItems = pgTable(
  "order_items",
  {
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    bookId: text("book_id").notNull(),
    title: text("title").notNull(),
    unitPriceCents: integer("unit_price_cents").notNull(),
    quantity: integer("quantity").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.orderId, table.bookId] }),
    check("order_items_quantity_range", sql`${table.quantity} BETWEEN 1 AND 10`),
    check("order_items_price_not_negative", sql`${table.unitPriceCents} >= 0`),
  ],
);

// The steps a parcel goes through. Defined here because the database stores them as an enum.
export const SHIPMENT_EVENT_TYPES = [
  "packed",
  "picked_up",
  "arrived_at_hub",
  "departed_hub",
  "out_for_delivery",
  "delivered",
] as const;
export type ShipmentEventType = (typeof SHIPMENT_EVENT_TYPES)[number];
export const shipmentEventType = pgEnum("shipment_event_type", SHIPMENT_EVENT_TYPES);

// One parcel per paid order, with the courier's tracking number.
export const shipments = pgTable("shipments", {
  id: uuid("id").primaryKey().defaultRandom(),
  orderId: uuid("order_id")
    .notNull()
    .unique() // one shipment per order
    .references(() => orders.id, { onDelete: "cascade" }),
  carrier: text("carrier").notNull(),
  trackingNumber: text("tracking_number").notNull().unique(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// Every scan of the parcel: where it was and when. The whole trip is planned at once,
// and a step counts as "happened" once its time has passed.
export const shipmentEvents = pgTable(
  "shipment_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    shipmentId: uuid("shipment_id")
      .notNull()
      .references(() => shipments.id, { onDelete: "cascade" }),
    type: shipmentEventType("type").notNull(),
    description: text("description").notNull(),
    locationName: text("location_name").notNull(),
    lat: doublePrecision("lat").notNull(),
    lng: doublePrecision("lng").notNull(),
    happensAt: timestamp("happens_at", { withTimezone: true }).notNull(),
  },
  // Lookups are always "events of this shipment, in time order", so index exactly that.
  (table) => [index("shipment_events_shipment_time_idx").on(table.shipmentId, table.happensAt)],
);

// ---------- Account extras ----------

// Each account gets one Stripe "customer" the first time it pays or saves a card. Stripe keeps the
// saved cards on that customer; we only remember which customer belongs to which account.
export const stripeCustomers = pgTable("stripe_customers", {
  userId: text("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  stripeCustomerId: text("stripe_customer_id").notNull().unique(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const MAX_ADDRESSES = 10;

// The account's address book. One address can be the default, which the cart picks automatically.
export const addresses = pgTable(
  "addresses",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    label: text("label"), // optional: "Home", "Work"…
    fullName: text("full_name").notNull(),
    phone: text("phone"),
    line1: text("line1").notNull(),
    line2: text("line2"),
    city: text("city").notNull(),
    region: text("region"), // state, province or county, where the country uses one
    postalCode: text("postal_code"), // null where the country has no postal codes
    country: text("country").notNull(), // two letters, like "RO" or "US"
    isDefault: boolean("is_default").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("addresses_user_id_idx").on(table.userId),
    // At most one default address per account. A "partial" unique index: it only covers default rows.
    uniqueIndex("addresses_one_default_per_user").on(table.userId).where(sql`${table.isDefault}`),
  ],
);

export type Address = typeof addresses.$inferSelect;

export const MAX_WISHLIST = 100;

// Books saved for later. One row per (account, book); signing in is required, so it follows you everywhere.
export const wishlistItems = pgTable(
  "wishlist_items",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    bookId: text("book_id")
      .notNull()
      .references(() => books.id, { onDelete: "cascade" }),
    addedAt: timestamp("added_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.bookId] }), // the same book can't be saved twice
  ],
);

// ---------- Returns ----------

// One row per return the customer starts. The trip back is planned at once (like a shipment),
// and the refund columns fill in once Stripe has been asked to pay the money back.
export const returnReason = pgEnum("return_reason", RETURN_REASONS);

export const returns = pgTable(
  "returns",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    reason: returnReason("reason").notNull(),
    note: text("note"),
    returnCode: text("return_code").notNull().unique(), // written on the parcel, like "RT-7KQ2XM"
    refundCents: integer("refund_cents").notNull(),
    includesShipping: boolean("includes_shipping").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    droppedOffAt: timestamp("dropped_off_at", { withTimezone: true }).notNull(),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull(),
    refundDueAt: timestamp("refund_due_at", { withTimezone: true }).notNull(),
    // null: not sent yet · "processing": being sent to Stripe right now · after that, Stripe's own
    // refund status: "pending", "requires_action", "succeeded", "failed" or "canceled".
    refundStatus: text("refund_status"),
    refundAttemptedAt: timestamp("refund_attempted_at", { withTimezone: true }),
    stripeRefundId: text("stripe_refund_id").unique(),
    refundedAt: timestamp("refunded_at", { withTimezone: true }),
    refundFailure: text("refund_failure"),
  },
  (table) => [
    check("returns_refund_positive", sql`${table.refundCents} > 0`),
    index("returns_order_id_idx").on(table.orderId),
    index("returns_user_id_idx").on(table.userId),
  ],
);

// The books in a return, with the price that was paid for them.
export const returnItems = pgTable(
  "return_items",
  {
    returnId: uuid("return_id")
      .notNull()
      .references(() => returns.id, { onDelete: "cascade" }),
    bookId: text("book_id").notNull(),
    title: text("title").notNull(),
    unitPriceCents: integer("unit_price_cents").notNull(),
    quantity: integer("quantity").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.returnId, table.bookId] }),
    check("return_items_quantity_positive", sql`${table.quantity} > 0`),
  ],
);

export type Return = typeof returns.$inferSelect;
