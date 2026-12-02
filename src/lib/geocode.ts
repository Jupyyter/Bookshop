import type Stripe from "stripe";
import { countryName } from "@/lib/countries";
import { SITE_NAME } from "@/lib/site";

// Where on the map a delivery address is, so the tracking map can end at the buyer's own door and
// not just somewhere in their town. Asks OpenStreetMap's free search service, Nominatim
// (nominatim.org): it needs no account, only a name for the app asking, and at most one question a
// second, which one per paid order easily keeps. If it doesn't answer in a few seconds, or doesn't
// know the street, the caller falls back to the town (lib/courier.ts), so an order never waits for it.

const ENDPOINT = "https://nominatim.openstreetmap.org/search";

type Point = { lat: number; lng: number };

async function search(params: Record<string, string>): Promise<Point | null> {
  const url = `${ENDPOINT}?${new URLSearchParams({ format: "jsonv2", limit: "1", ...params })}`;
  const response = await fetch(url, {
    headers: { "user-agent": `${SITE_NAME} bookshop (${process.env.SITE_URL ?? "localhost"})`, "accept-language": "en" },
    signal: AbortSignal.timeout(4000),
  });
  if (!response.ok) return null;
  const [first] = (await response.json()) as { lat: string; lon: string }[];
  const point = first ? { lat: Number(first.lat), lng: Number(first.lon) } : null;
  return point && Number.isFinite(point.lat) && Number.isFinite(point.lng) ? point : null;
}

export async function geocodeAddress(address: Pick<Stripe.Address, "line1" | "city" | "state" | "postal_code" | "country">): Promise<Point | null> {
  if (process.env.GEOCODING === "off" || !address.line1 || !address.city) return null;
  const place = {
    city: address.city,
    ...(address.postal_code ? { postalcode: address.postal_code } : {}),
    ...(address.country ? { countrycodes: address.country.toLowerCase() } : {}),
  };
  try {
    // The street first; then the same without the postal code, which is often the part that's off.
    const country = address.country ? { countrycodes: address.country.toLowerCase() } : {};
    const tries: Record<string, string>[] = [
      { street: address.line1, ...place },
      { street: address.line1, city: address.city, ...country },
      { q: [address.line1, address.city, address.state, countryName(address.country)].filter(Boolean).join(", ") },
    ];
    for (const [index, params] of tries.entries()) {
      if (index > 0) await new Promise((resolve) => setTimeout(resolve, 1100)); // one question a second
      const point = await search(params);
      if (point) return point;
    }
    return null;
  } catch {
    return null; // offline, slow or refused: the town will do
  }
}
