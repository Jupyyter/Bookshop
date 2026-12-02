import { cookies, headers } from "next/headers";
import { listAddresses } from "@/lib/addresses";
import { findCountry } from "@/lib/countries";
import { isTimeZone } from "@/lib/dates";
import { SHOP_COUNTRY, SHOP_TIME_ZONE } from "@/lib/site";

// What the shop can tell about a visitor without asking: their time zone and, roughly, their country.

// Their time zone, as their browser reported it (components/time-zone-cookie.tsx), so "Arrives by
// Wednesday" and the tracking times are in their own time. The shop's until the browser has said.
export async function viewerTimeZone(): Promise<string> {
  const value = (await cookies()).get("tz")?.value;
  return isTimeZone(value) ? value : SHOP_TIME_ZONE;
}

// A first guess at the country for a new address: the region of the browser's language ("en-GB" →
// United Kingdom). Only a starting value: the country is the first field, easy to change.
export async function guessCountry(): Promise<string> {
  const languages = (await headers()).get("accept-language") ?? "";
  for (const tag of languages.split(",")) {
    const region = tag.trim().split(";")[0].split("-").find((part, index) => index > 0 && /^[A-Za-z]{2}$/.test(part));
    const country = findCountry(region);
    if (country) return country.code;
  }
  return SHOP_COUNTRY;
}

// Where this visitor's books will most likely go: their default saved address, else the guess
// above. The cart and the book pages quote delivery prices and times for it.
export async function likelyDeliveryCountry(userId: string | null | undefined): Promise<string> {
  if (userId) {
    const saved = await listAddresses(userId);
    const address = saved.find((candidate) => candidate.isDefault) ?? saved[0];
    if (address) return address.country;
  }
  return guessCountry();
}
