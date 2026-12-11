import type { ShippingMethod } from "@/db/schema";
import { countryName, type DeliveryZone, deliveryZoneOf } from "@/lib/countries";
import { SHOP_COUNTRY } from "@/lib/site";
import { duration } from "@/lib/speed";

// Money rules shared by the server and the browser (no database code in here).
// Prices are whole cents (1799 = €17.99). Money is never stored as a float,
// because 0.1 + 0.2 !== 0.3 in floating point. Each book's price is in the database.

export const CURRENCY = "eur";

const euros = new Intl.NumberFormat("en-IE", { style: "currency", currency: "EUR" });

export function formatPrice(cents: number) {
  return euros.format(cents / 100);
}

// ---------- delivery ----------

export const SHIPPING_LABEL: Record<ShippingMethod, string> = {
  standard: "Standard delivery",
  express: "Express delivery",
};

type Rate = { cents: number; freeFromCents: number | null; days: [number, number] };

// What delivery costs and how long it takes, by zone (lib/countries.ts says which country is in
// which). The days are working days (Monday to Friday), counted from payment, for books in stock:
// the first number when the order is paid before the day's last collection, the second when it
// leaves the next day or has further to go. The delivery planner (lib/courier.ts) keeps to the same
// days, so what the checkout promises is what the tracking page shows.
export const DELIVERY: Record<DeliveryZone, { name: string; standard: Rate; express: Rate }> = {
  home: {
    name: countryName(SHOP_COUNTRY),
    standard: { cents: 499, freeFromCents: 5000, days: [2, 3] },
    express: { cents: 999, freeFromCents: null, days: [1, 2] },
  },
  europe: {
    name: "Rest of Europe",
    standard: { cents: 499, freeFromCents: 5000, days: [3, 5] },
    express: { cents: 999, freeFromCents: null, days: [1, 2] },
  },
  world: {
    name: "Rest of the world",
    standard: { cents: 1299, freeFromCents: 10000, days: [6, 10] },
    express: { cents: 2999, freeFromCents: null, days: [3, 5] },
  },
};

// The lowest amount anywhere from which standard delivery is free (for "free delivery from …").
export const FREE_DELIVERY_FROM_CENTS = DELIVERY.europe.standard.freeFromCents!;

// "2 to 3 working days", "1 to 2 working days"; sped up, "2 to 4 minutes" (see lib/speed.ts).
export function deliveryTime(zone: DeliveryZone, method: ShippingMethod): string {
  const [from, to] = DELIVERY[zone][method].days;
  return duration(from, to);
}

// Books we order from the publisher only when someone buys them need this long before packing.
export const SUPPLIER_EXTRA_DAYS = 3;
// The same, in words: "3 working days" (or minutes, sped up).
export const SUPPLIER_WAIT = duration(SUPPLIER_EXTRA_DAYS);

export function shippingCentsFor(method: ShippingMethod, subtotalCents: number, country: string | null | undefined): number {
  const rate = DELIVERY[deliveryZoneOf(country)][method];
  return rate.freeFromCents !== null && subtotalCents >= rate.freeFromCents ? 0 : rate.cents;
}
