import { randomInt } from "node:crypto";
import type Stripe from "stripe";
import type { ShipmentEventType, ShippingMethod } from "@/db/schema";
import { countryName, crossesCustoms, type DeliveryZone, deliveryZoneOf, findCountry } from "@/lib/countries";
import { DELIVERY, SUPPLIER_EXTRA_DAYS } from "@/lib/pricing";
import { distanceKm, findPlace, type Place } from "@/lib/romania";
import { DELIVERY_SERVICE, SHOP_COUNTRY, SHOP_TIME_ZONE, WAREHOUSE_NAME } from "@/lib/site";
import { SPEEDUP } from "@/lib/speed";
import { addWorkingDays, type Clock, dayOf, hourOf, isWorkingDay, longitudeClock, momentAt, previousWorkingDay, zoneClock } from "@/lib/working-days";
import worldPlaces from "@/lib/world-places.json";

// The shop's own delivery service. When an order is paid, the whole trip is planned at once, with a
// time for every step: packed at the warehouse, collected, sorted in Bucharest, sent on towards the
// buyer, out for delivery, delivered. The order page shows the steps whose time has already passed.
//
// The plan keeps to a courier's real working week, in working days (Monday to Friday):
//   - The warehouse packs during the day. An order paid before the day's last collection (14:00,
//     or 16:00 for express, Bucharest time) leaves that same evening; later, or at the weekend, it
//     leaves the next working day. Books ordered from the publisher add SUPPLIER_EXTRA_DAYS.
//   - Parcels travel at night, between hubs, and wait at a hub over the weekend.
//   - The van goes out in the morning and delivers between 10:00 and 17:00, the buyer's time, on a
//     working day: never at 3 in the morning or on a Sunday.
// How many working days the trip takes is in DELIVERY (lib/pricing.ts), the same days the checkout
// and the help page promise.
//
// For trying the shop out, DELIVERY_SPEEDUP (lib/speed.ts) squeezes the same plan into minutes.

export const CARRIER_NAME = DELIVERY_SERVICE;

const WAREHOUSE: Place = { name: WAREHOUSE_NAME, lat: 44.4497, lng: 25.9815 };
const AIRPORT: Place = { name: "Bucharest airport, cargo terminal", lat: 44.5711, lng: 26.085 };

// One sorting hub per region. Every parcel goes through Bucharest, then the hub nearest the buyer.
const BUCHAREST_HUB: Place = { name: "Bucharest sorting hub", lat: 44.49, lng: 26.2 };
const HUBS: Place[] = [
  BUCHAREST_HUB,
  { name: "Cluj-Napoca hub", lat: 46.81, lng: 23.74 },
  { name: "Iași hub", lat: 47.18, lng: 27.68 },
  { name: "Timișoara hub", lat: 45.77, lng: 21.29 },
  { name: "Brașov hub", lat: 45.66, lng: 25.51 },
  { name: "Craiova hub", lat: 44.37, lng: 23.73 },
  { name: "Constanța hub", lat: 44.23, lng: 28.56 },
];

// The warehouse's clock: Bucharest, summer time included.
const WAREHOUSE_CLOCK = zoneClock(SHOP_TIME_ZONE);
const LAST_COLLECTION: Record<ShippingMethod, number> = { standard: 14, express: 16 };

// ---------- how long the trip takes ----------

// Working days from leaving the warehouse to the door. The first number of each range in DELIVERY
// is the fastest case. Within Europe, a standard parcel that crosses a customs border (outside the
// European Union) spends a day there; the rest of the world takes a day more for every few thousand
// kilometres. Leaving the next day (paid after the last collection) adds one more, which is why the
// promise is a range.
function transitDays(zone: DeliveryZone, method: ShippingMethod, country: string | null | undefined, destination: Place | null): number {
  const fastest = DELIVERY[zone][method].days[0];
  if (zone === "home") return fastest;
  if (zone === "europe") return fastest + (method === "standard" && crossesCustoms(country) ? 1 : 0);
  // The rest of the world: no destination known yet (the checkout's estimate) counts as the farthest.
  const km = destination ? distanceKm(WAREHOUSE, destination) : Infinity;
  const far = method === "standard" ? (km < 4000 ? 0 : km < 8000 ? 1 : km < 12000 ? 2 : 3) : km < 7000 ? 0 : 1;
  return fastest + far;
}

// The working day the parcel leaves the warehouse.
function dispatchDay(paidAt: Date, method: ShippingMethod, waitsForSupplier: boolean): number {
  const today = dayOf(paidAt, WAREHOUSE_CLOCK);
  const inTime = isWorkingDay(today) && hourOf(paidAt, WAREHOUSE_CLOCK) < LAST_COLLECTION[method];
  const first = inTime ? today : addWorkingDays(today + 1, 0);
  return waitsForSupplier ? addWorkingDays(first, SUPPLIER_EXTRA_DAYS) : first;
}

// When a parcel paid now would arrive: what the checkout promises before anything is paid. It
// knows only the zone, so it takes the slowest country of the zone: the parcel never comes later.
export function estimatedArrival(zone: DeliveryZone, method: ShippingMethod, waitsForSupplier: boolean, from = new Date()): Date {
  const worstCountry = zone === "home" ? SHOP_COUNTRY : "CH"; // outside the EU: a day at customs
  const day = addWorkingDays(dispatchDay(from, method, waitsForSupplier), transitDays(zone, method, worstCountry, null));
  return demoSpeed(from, momentAt(day, 12, WAREHOUSE_CLOCK));
}

// ---------- where the parcel goes ----------

type WorldPlaces = Record<string, [string, number, number][]>; // country → [names, lat, lng], biggest first
const PLACES = worldPlaces as unknown as WorldPlaces;

// "São Paulo", "sao paulo" and "SAO PAULO" are the same town.
const simplify = (text: string) =>
  text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[’'`]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

// The buyer's town: which regional hub or local depot serves it, and roughly what time it is there.
// In the shop's own country every county seat is known; elsewhere about 7,000 towns and cities of the
// world (Natural Earth). A town that isn't on the list counts as its country's capital.
export function findDestination(address: Pick<Stripe.Address, "city" | "state" | "country">): Place {
  const code = (address.country ?? SHOP_COUNTRY).toUpperCase();
  if (code === SHOP_COUNTRY) return findPlace(address.city, address.state);
  const label = address.city?.trim() || countryName(code);
  const town = simplify(address.city ?? "");
  const places = PLACES[code] ?? [];
  const names = (entry: [string, number, number]) => entry[0].split("|");
  const match =
    (town && places.find((entry) => names(entry).includes(town))) ||
    (town && places.find((entry) => names(entry).some((name) => town.startsWith(`${name} `))));
  if (match) return { name: label, lat: match[1], lng: match[2] };
  const country = findCountry(code);
  return { name: label, lat: country?.lat ?? 0, lng: country?.lng ?? 0 };
}

export type PlannedEvent = {
  type: ShipmentEventType;
  description: string;
  place: Place;
  happensAt: Date;
};

export function planShipment(address: Pick<Stripe.Address, "city" | "state" | "country">, paidAt: Date, method: ShippingMethod, waitsForSupplier: boolean) {
  // "EL" for Endleaf, plus 10 random digits.
  const trackingNumber = `EL${randomInt(1_000_000_000, 10_000_000_000)}`;
  // Small, steady differences between parcels (the van comes at 11:20 for one, 15:05 for another),
  // taken from the tracking number so the same parcel always gets the same ones.
  const vary = (salt: number, spread: number) => (((Number(trackingNumber.slice(-6)) * (salt * 7 + 3)) % 997) / 997) * spread;

  const destination = findDestination(address);
  const country = (address.country ?? SHOP_COUNTRY).toUpperCase();
  const zone = deliveryZoneOf(country);
  const home = WAREHOUSE_CLOCK;
  // The buyer's clock: Bucharest's at home, the sun's elsewhere (see longitudeClock).
  const local: Clock = zone === "home" ? home : longitudeClock(destination.lng);

  const leaves = dispatchDay(paidAt, method, waitsForSupplier);
  const arrives = addWorkingDays(leaves, transitDays(zone, method, country, destination));
  const eve = previousWorkingDay(arrives); // the evening before the delivery day

  // At the warehouse: packed within the next hour or two when the order came in during the day,
  // otherwise first thing on the day it leaves; collected in the late afternoon.
  const sameDay = dayOf(paidAt, home) === leaves && hourOf(paidAt, home) >= 8;
  const packed = sameDay ? new Date(paidAt.getTime() + (40 + vary(1, 70)) * 60_000) : momentAt(leaves, 8.5 + vary(1, 1.5), home);
  let events: PlannedEvent[] = [
    { type: "packed", description: "Packed at the warehouse", place: WAREHOUSE, happensAt: packed },
    { type: "picked_up", description: `Collected by ${CARRIER_NAME}`, place: WAREHOUSE, happensAt: momentAt(leaves, method === "express" ? 18 : 17.25, home) },
    { type: "arrived_at_hub", description: "Arrived at the sorting hub", place: BUCHAREST_HUB, happensAt: momentAt(leaves, 19.5 + vary(2, 0.6), home) },
  ];

  let lastHub: Place = BUCHAREST_HUB;
  if (zone === "home") {
    // By road at night to the hub nearest the buyer (no extra stop for Bucharest and around it).
    const regional = HUBS.reduce((best, hub) => (distanceKm(hub, destination) < distanceKm(best, destination) ? hub : best));
    if (regional !== BUCHAREST_HUB) {
      const departs = momentAt(eve, 22.5, home);
      const hours = 1.5 + distanceKm(BUCHAREST_HUB, regional) / 75;
      events.push(
        { type: "departed_hub", description: "On its way to the regional hub", place: BUCHAREST_HUB, happensAt: departs },
        { type: "arrived_at_hub", description: "Arrived at the regional hub", place: regional, happensAt: new Date(departs.getTime() + hours * 3_600_000) },
      );
      lastHub = regional;
    }
  } else {
    // Abroad: by truck within Europe, by plane to the rest of the world (and by plane for express),
    // to the main hub of the buyer's country at its capital, through customs if there is a border,
    // then to the depot of the buyer's own town.
    const found = findCountry(country);
    const name = found?.name ?? countryName(country);
    const gateway: Place = { name: `${name} sorting hub`, lat: found?.lat ?? destination.lat, lng: found?.lng ?? destination.lng };
    const customs = crossesCustoms(country);
    const hour = 3_600_000;
    const flightHours = 2.5 + distanceKm(AIRPORT, gateway) / 800;
    // Delivered the very next working day (express within Europe): everything happens overnight.
    const overnight = eve === leaves;

    let departs: Date;
    let landed: Date;
    if (zone === "europe" && method === "standard") {
      // By truck, leaving the same night; in the country the afternoon before the delivery day
      // (the day before that when customs are on the way).
      departs = momentAt(leaves, 23, home);
      landed = momentAt(customs ? previousWorkingDay(eve) : eve, 13 + vary(3, 2), local);
    } else if (method === "standard") {
      // The rest of the world, standard: by air cargo. The parcel waits at the airport for a
      // flight that lands two working days before the delivery day.
      events.push({ type: "departed_hub", description: "On its way to the airport", place: BUCHAREST_HUB, happensAt: momentAt(leaves, 23, home) });
      landed = momentAt(previousWorkingDay(eve), 13 + vary(3, 2), local);
      departs = new Date(landed.getTime() - flightHours * hour);
    } else {
      // Express: on that night's flight.
      departs = momentAt(leaves, 23.25, home);
      landed = new Date(departs.getTime() + flightHours * hour);
    }
    events.push(
      zone === "europe" && method === "standard"
        ? { type: "departed_hub", description: `On its way to ${name}`, place: BUCHAREST_HUB, happensAt: departs }
        : { type: "departed_hub", description: `Flown out to ${name}`, place: AIRPORT, happensAt: departs },
      { type: "arrived_at_hub", description: `Arrived in ${name}`, place: gateway, happensAt: landed },
    );
    let cleared = landed;
    if (customs) {
      // Customs clear a parcel the day before it is delivered; overnight ones straight away.
      cleared = overnight ? new Date(landed.getTime() + 1.5 * hour) : momentAt(eve, 11 + vary(4, 3), local);
      events.push({ type: "arrived_at_hub", description: "Cleared customs", place: gateway, happensAt: cleared });
    }
    lastHub = gateway;
    if (distanceKm(gateway, destination) > 40) {
      // A depot on the edge of the buyer's town, reached during the night before the delivery day
      // (overnight parcels go straight on after landing).
      const depot: Place = { name: `${destination.name} depot`, lat: destination.lat + 0.03, lng: destination.lng - 0.04 };
      const onward = overnight ? new Date(cleared.getTime() + 0.75 * hour) : momentAt(eve, 21, local);
      const reached = overnight ? new Date(onward.getTime() + 2 * hour) : momentAt(arrives, 4.5, local);
      events.push(
        { type: "departed_hub", description: `On its way to ${destination.name}`, place: gateway, happensAt: onward },
        { type: "arrived_at_hub", description: "Arrived at the local depot", place: depot, happensAt: reached },
      );
      lastHub = depot;
    }
  }

  // The last day: the van leaves in the morning and calls between 10:00 and 17:00, the buyer's time.
  events.push(
    { type: "out_for_delivery", description: "Out for delivery", place: lastHub, happensAt: momentAt(arrives, 7.75 + vary(5, 0.75), local) },
    { type: "delivered", description: "Delivered", place: destination, happensAt: momentAt(arrives, 10 + vary(6, 7), local) },
  );

  // Never two steps out of order, whatever the time zones did: each at least a quarter of an hour
  // after the one before.
  for (let i = 1; i < events.length; i += 1) {
    const earliest = events[i - 1].happensAt.getTime() + 15 * 60_000;
    if (events[i].happensAt.getTime() < earliest) events[i] = { ...events[i], happensAt: new Date(earliest) };
  }

  events = events.map((event) => ({ ...event, happensAt: demoSpeed(paidAt, event.happensAt) }));
  return { trackingNumber, events };
}

// DELIVERY_SPEEDUP above 1 (for trying the shop out): the same plan, that many times sooner.
function demoSpeed(start: Date, at: Date): Date {
  if (SPEEDUP === 1) return at;
  return new Date(start.getTime() + (at.getTime() - start.getTime()) / SPEEDUP);
}

// Where an order stands, in a word or two, and how far along it is (0 = just paid, 4 = delivered).
export function progressFor(latest: ShipmentEventType | null): { step: number; label: string } {
  switch (latest) {
    case null:
      return { step: 0, label: "Preparing your order" };
    case "packed":
      return { step: 1, label: "Packed" };
    case "picked_up":
      return { step: 2, label: "On its way" };
    case "arrived_at_hub":
    case "departed_hub":
      return { step: 2, label: "In transit" };
    case "out_for_delivery":
      return { step: 3, label: "Out for delivery" };
    case "delivered":
      return { step: 4, label: "Delivered" };
  }
}

// The trip back, for a return: our driver collects the parcel during the next working day, at the
// buyer's address; it travels back to the warehouse in as many working days as a standard delivery
// takes, and the refund goes out the working day after the books are checked.
export function planReturnTrip(startedAt: Date, address: Pick<Stripe.Address, "city" | "state" | "country"> | null | undefined) {
  const country = (address?.country ?? SHOP_COUNTRY).toUpperCase();
  const zone = deliveryZoneOf(country);
  const destination = address ? findDestination(address) : null;
  const local: Clock = zone === "home" || !destination ? WAREHOUSE_CLOCK : longitudeClock(destination.lng);
  const vary = (salt: number, spread: number) => ((Math.floor(startedAt.getTime() / 1000) * (salt * 7 + 3)) % 997) / 997 * spread;

  const collectedDay = addWorkingDays(dayOf(startedAt, local) + 1, 0);
  const collected = momentAt(collectedDay, 10 + vary(1, 6), local);
  const receivedDay = addWorkingDays(dayOf(collected, WAREHOUSE_CLOCK), transitDays(zone, "standard", country, destination));
  const received = momentAt(receivedDay, 10 + vary(2, 4), WAREHOUSE_CLOCK);
  const refund = momentAt(addWorkingDays(receivedDay + 1, 0), 9.5 + vary(3, 2), WAREHOUSE_CLOCK);

  return {
    droppedOffAt: demoSpeed(startedAt, collected), // collected from the buyer
    receivedAt: demoSpeed(startedAt, received), // back at our warehouse
    refundDueAt: demoSpeed(startedAt, refund), // checked, refund sent
  };
}
