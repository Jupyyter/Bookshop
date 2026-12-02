-- Addresses can now be anywhere in the world. Romanian addresses used to store a county code
-- ("CJ"); the new "region" column holds a region's name instead ("Cluj"), like a state or a
-- province does elsewhere. Orders and payments in progress keep their address as JSON in Stripe's
-- shape (the county code was its "state"), so the same change is made there. Added by hand
-- between the generated statements.
ALTER TABLE "addresses" ALTER COLUMN "postal_code" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "addresses" ALTER COLUMN "country" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "addresses" ADD COLUMN "region" text;--> statement-breakpoint
ALTER TABLE "checkouts" ADD COLUMN "time_zone" text;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "time_zone" text;--> statement-breakpoint
CREATE TEMPORARY TABLE "county_names" ("code" text PRIMARY KEY, "name" text NOT NULL);--> statement-breakpoint
INSERT INTO "county_names" VALUES
  ('B', 'Bucharest'),
  ('AB', 'Alba'),
  ('AR', 'Arad'),
  ('AG', 'Argeș'),
  ('BC', 'Bacău'),
  ('BH', 'Bihor'),
  ('BN', 'Bistrița-Năsăud'),
  ('BT', 'Botoșani'),
  ('BV', 'Brașov'),
  ('BR', 'Brăila'),
  ('BZ', 'Buzău'),
  ('CS', 'Caraș-Severin'),
  ('CL', 'Călărași'),
  ('CJ', 'Cluj'),
  ('CT', 'Constanța'),
  ('CV', 'Covasna'),
  ('DB', 'Dâmbovița'),
  ('DJ', 'Dolj'),
  ('GL', 'Galați'),
  ('GR', 'Giurgiu'),
  ('GJ', 'Gorj'),
  ('HR', 'Harghita'),
  ('HD', 'Hunedoara'),
  ('IL', 'Ialomița'),
  ('IS', 'Iași'),
  ('IF', 'Ilfov'),
  ('MM', 'Maramureș'),
  ('MH', 'Mehedinți'),
  ('MS', 'Mureș'),
  ('NT', 'Neamț'),
  ('OT', 'Olt'),
  ('PH', 'Prahova'),
  ('SM', 'Satu Mare'),
  ('SJ', 'Sălaj'),
  ('SB', 'Sibiu'),
  ('SV', 'Suceava'),
  ('TR', 'Teleorman'),
  ('TM', 'Timiș'),
  ('TL', 'Tulcea'),
  ('VS', 'Vaslui'),
  ('VL', 'Vâlcea'),
  ('VN', 'Vrancea');--> statement-breakpoint
UPDATE "addresses" SET "region" = "county_names"."name" FROM "county_names" WHERE "addresses"."county" = "county_names"."code";--> statement-breakpoint
UPDATE "addresses" SET "region" = "county" WHERE "region" IS NULL;--> statement-breakpoint
UPDATE "orders" SET "shipping_address" = jsonb_set("shipping_address", '{state}', to_jsonb("county_names"."name"))
  FROM "county_names" WHERE "orders"."shipping_address"->>'country' = 'RO' AND "orders"."shipping_address"->>'state' = "county_names"."code";--> statement-breakpoint
UPDATE "checkouts" SET "shipping_address" = jsonb_set("shipping_address", '{state}', to_jsonb("county_names"."name"))
  FROM "county_names" WHERE "checkouts"."shipping_address"->>'country' = 'RO' AND "checkouts"."shipping_address"->>'state' = "county_names"."code";--> statement-breakpoint
DROP TABLE "county_names";--> statement-breakpoint
ALTER TABLE "addresses" DROP COLUMN "county";
