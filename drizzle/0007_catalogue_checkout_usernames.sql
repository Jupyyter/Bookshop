CREATE TABLE "authors" (
	"slug" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"folded" text NOT NULL,
	"book_count" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "authors_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "books" (
	"id" text PRIMARY KEY NOT NULL,
	"slug" text NOT NULL,
	"title" text NOT NULL,
	"authors" text[] DEFAULT '{}'::text[] NOT NULL,
	"illustrators" text[] DEFAULT '{}'::text[] NOT NULL,
	"translators" text[] DEFAULT '{}'::text[] NOT NULL,
	"description" text,
	"language" text,
	"isbn" text,
	"format" text NOT NULL,
	"pages" integer,
	"publisher" text,
	"publish_year" integer,
	"first_publish_year" integer,
	"series" text,
	"series_number" text,
	"awards" text[] DEFAULT '{}'::text[] NOT NULL,
	"rating" real,
	"ratings_count" integer DEFAULT 0 NOT NULL,
	"cover_url" text,
	"price_cents" integer NOT NULL,
	"list_price_cents" integer NOT NULL,
	"availability" text NOT NULL,
	"stock" integer DEFAULT 0 NOT NULL,
	"bestseller" boolean DEFAULT false NOT NULL,
	"age_group" text NOT NULL,
	"primary_category" text NOT NULL,
	"category_slugs" text[] NOT NULL,
	"search_doc" "tsvector" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "books_id_format" CHECK ("books"."id" ~ '^[0-9]{1,12}$'),
	CONSTRAINT "books_price_positive" CHECK ("books"."price_cents" > 0 AND "books"."list_price_cents" >= "books"."price_cents"),
	CONSTRAINT "books_stock_not_negative" CHECK ("books"."stock" >= 0),
	CONSTRAINT "books_availability_known" CHECK ("books"."availability" IN ('in_stock', 'supplier', 'out_of_stock'))
);
--> statement-breakpoint
CREATE TABLE "categories" (
	"slug" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"parent_slug" text,
	"position" integer DEFAULT 0 NOT NULL,
	"book_count" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "checkouts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"cart_id" uuid,
	"user_id" text,
	"email" text NOT NULL,
	"lines" jsonb NOT NULL,
	"currency" text NOT NULL,
	"subtotal_cents" integer NOT NULL,
	"shipping_cents" integer NOT NULL,
	"total_cents" integer NOT NULL,
	"shipping_method" text NOT NULL,
	"shipping_name" text NOT NULL,
	"shipping_phone" text,
	"shipping_address" jsonb NOT NULL,
	"stripe_session_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "checkouts_stripe_session_id_unique" UNIQUE("stripe_session_id"),
	CONSTRAINT "checkouts_totals_add_up" CHECK ("checkouts"."total_cents" = "checkouts"."subtotal_cents" + "checkouts"."shipping_cents")
);
--> statement-breakpoint
CREATE TABLE "series" (
	"slug" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"folded" text NOT NULL,
	"book_count" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "series_name_unique" UNIQUE("name")
);
--> statement-breakpoint
ALTER TABLE "cart_items" DROP CONSTRAINT "cart_items_book_id_format";--> statement-breakpoint
ALTER TABLE "wishlist_items" DROP CONSTRAINT "wishlist_items_book_id_format";--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "shipping_method" text;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "shipping_phone" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "username" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "display_username" text;--> statement-breakpoint
ALTER TABLE "categories" ADD CONSTRAINT "categories_parent_slug_categories_slug_fk" FOREIGN KEY ("parent_slug") REFERENCES "public"."categories"("slug") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "checkouts" ADD CONSTRAINT "checkouts_cart_id_carts_id_fk" FOREIGN KEY ("cart_id") REFERENCES "public"."carts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "checkouts" ADD CONSTRAINT "checkouts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "books_search_idx" ON "books" USING gin ("search_doc");--> statement-breakpoint
CREATE INDEX "books_category_slugs_idx" ON "books" USING gin ("category_slugs");--> statement-breakpoint
CREATE INDEX "books_authors_idx" ON "books" USING gin ("authors");--> statement-breakpoint
CREATE INDEX "books_series_idx" ON "books" USING btree ("series");--> statement-breakpoint
CREATE INDEX "books_popularity_idx" ON "books" USING btree ("ratings_count" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "categories_parent_idx" ON "categories" USING btree ("parent_slug","position");--> statement-breakpoint
CREATE INDEX "checkouts_cart_id_idx" ON "checkouts" USING btree ("cart_id");--> statement-breakpoint
-- Added by hand: until now book IDs pointed at Open Library ("OL27448W"). The shop now has its own
-- catalogue, so carts and wishlists can only hold books from it; the old entries can't be kept.
DELETE FROM "cart_items" WHERE "book_id" NOT IN (SELECT "id" FROM "books");--> statement-breakpoint
DELETE FROM "wishlist_items" WHERE "book_id" NOT IN (SELECT "id" FROM "books");--> statement-breakpoint
ALTER TABLE "cart_items" ADD CONSTRAINT "cart_items_book_id_books_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."books"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wishlist_items" ADD CONSTRAINT "wishlist_items_book_id_books_id_fk" FOREIGN KEY ("book_id") REFERENCES "public"."books"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_username_unique" UNIQUE("username");