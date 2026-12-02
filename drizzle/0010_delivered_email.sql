ALTER TABLE "orders" ADD COLUMN "delivered_email_at" timestamp with time zone;--> statement-breakpoint
-- Orders whose parcel had already arrived count as emailed, so the update doesn't send a burst of
-- "delivered" emails for old orders. Added by hand after the generated statement.
UPDATE "orders" SET "delivered_email_at" = now() WHERE EXISTS (
  SELECT 1 FROM "shipments" JOIN "shipment_events" ON "shipment_events"."shipment_id" = "shipments"."id"
  WHERE "shipments"."order_id" = "orders"."id" AND "shipment_events"."type" = 'delivered' AND "shipment_events"."happens_at" <= now()
);
