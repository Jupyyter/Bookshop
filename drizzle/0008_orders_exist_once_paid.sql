-- Added by hand: an order now exists only once it is paid (payments in progress live in "checkouts").
-- The rows that were never paid ("pending", "expired") were never orders: remove them, then the
-- status column has nothing left to say.
DELETE FROM "orders" WHERE "status" <> 'paid';--> statement-breakpoint
ALTER TABLE "orders" DROP COLUMN "status";--> statement-breakpoint
DROP TYPE "public"."order_status";