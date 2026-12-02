import Link from "next/link";
import { countryName, deliveryZoneOf } from "@/lib/countries";
import { DELIVERY, deliveryTime, formatPrice } from "@/lib/pricing";
import { getCurrentUser } from "@/lib/session";
import { likelyDeliveryCountry } from "@/lib/visitor";

// "Delivery to Germany in 3 to 5 days, free from €50.00. Express: 1 to 2 days." For the country
// this visitor most likely orders to. It depends on the visitor, so pages show it inside Suspense
// and the rest of the page doesn't wait for it.
export async function DeliveryPromise() {
  const user = await getCurrentUser();
  const country = await likelyDeliveryCountry(user?.id);
  const zone = deliveryZoneOf(country);
  const free = DELIVERY[zone].standard.freeFromCents;
  return (
    <>
      Delivery to {countryName(country)} in {deliveryTime(zone, "standard")}
      {free !== null && <>, free from {formatPrice(free)}</>}. Express: {deliveryTime(zone, "express")}.{" "}
      <Link href="/help#delivery" className="link whitespace-nowrap">
        Other countries
      </Link>
    </>
  );
}
