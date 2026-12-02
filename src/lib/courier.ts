import { randomInt } from "node:crypto";
import type Stripe from "stripe";
import type { ShipmentEventType, ShippingMethod } from "@/db/schema";
import { countryName, crossesCustoms, type DeliveryZone, deliveryZoneOf, findCountry } from "@/lib/countries";
import { SUPPLIER_EXTRA_DAYS } from "@/lib/pricing";
import { distanceKm, findPlace, type Place } from "@/lib/romania";
import { DELIVERY_SERVICE, SHOP_COUNTRY, WAREHOUSE_NAME } from "@/lib/site";
import { DEMO_SPEED, timetableMs } from "@/lib/speed";
import worldPlaces from "@/lib/world-places.json";

// The shop's own delivery service. When an order is paid, the whole trip is planned at once, with a
// time for every step: packed at the warehouse, sorted in Bucharest, sent on towards the buyer,
// out for delivery, delivered. The order page shows the steps whose time has already passed.
//
// The timetable below is a real one, the same days the checkout promises (DELIVERY in
// lib/pricing.ts): inside the shop's own country two to three days, or the next day by express;
// longer for the rest of Europe and the world. This being a demo shop, it runs much faster: two days
// pass in about two minutes (DELIVERY_SPEEDUP, see lib/speed.ts). At that speed the parcel also
// keeps moving instead of waiting overnight at each hub (see keepMoving below).

export const CARRIER_NAME = DELIVERY_SERVICE;

// "This many hours after `start`", at the shop's pace (a demo: minutes instead of days, see lib/speed.ts).
export function hoursAfter(start: Date, hours: number): Date {
  return new Date(start.getTime() + timetableMs(hours));
}

const WAREHOUSE: Place = { name: WAREHOUSE_NAME, lat: 44.4497, lng: 25.9815 };
const AIRPORT: Place = { name: "Bucharest airport, cargo terminal", lat: 44.5711, lng: 26.085 };

// One sorting hub per region, on the edge of its city like real ones (so the last stretch to
// the buyer shows on the map). Every parcel goes through Bucharest, then the hub nearest the buyer.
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

// Hours after payment for each step, by zone and method. (Books we order from the publisher add
// days before "packed".) "Arrived" is the main hub of the buyer's country (or region, at home);
// "depot" the one in the buyer's own town, when that is somewhere else.
type Timetable = { packed: number; pickedUp: number; hub: number; leftHub: number; arrived: number; customs: number; depot: number; outForDelivery: number; delivered: number };
const TIMETABLE: Record<DeliveryZone, Record<ShippingMethod, Timetable>> = {
  home: {
    standard: { packed: 20, pickedUp: 24, hub: 28, leftHub: 34, arrived: 44, customs: 44, depot: 44, outForDelivery: 54, delivered: 60 },
    express: { packed: 3, pickedUp: 5, hub: 7, leftHub: 9, arrived: 17, customs: 17, depot: 17, outForDelivery: 20, delivered: 24 },
  },
  europe: {
    standard: { packed: 20, pickedUp: 24, hub: 28, leftHub: 34, arrived: 66, customs: 72, depot: 80, outForDelivery: 90, delivered: 96 },
    express: { packed: 3, pickedUp: 5, hub: 7, leftHub: 9, arrived: 20, customs: 23, depot: 26, outForDelivery: 31, delivered: 36 },
  },
  world: {
    standard: { packed: 20, pickedUp: 24, hub: 28, leftHub: 48, arrived: 120, customs: 140, depot: 160, outForDelivery: 182, delivered: 192 },
    express: { packed: 3, pickedUp: 5, hub: 7, leftHub: 12, arrived: 44, customs: 56, depot: 70, outForDelivery: 88, delivered: 96 },
  },
};

// When a parcel ordered now would arrive: what the checkout shows before anything is paid.
export function estimatedArrival(zone: DeliveryZone, method: ShippingMethod, waitsForSupplier: boolean, from = new Date()): Date {
  return hoursAfter(from, TIMETABLE[zone][method].delivered + (waitsForSupplier ? SUPPLIER_EXTRA_DAYS * 24 : 0));
}

// ---------- where the parcel goes ----------

type WorldPlaces = Record<string, [string, number, number][]>; // country → [names, lat, lng], biggest first
const PLACES = worldPlaces as unknown as WorldPlaces;

// "São Paulo", "sao paulo" and "SAO PAULO" are the same town.
const simplify = (text: string) =>
  text
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[’'`]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

// The buyer's town on the map. In the shop's own country, every county seat is known; elsewhere,
// about 7,000 towns and cities of the world (Natural Earth). A town that isn't on the list is shown
// at its country's capital, so for small places the map is approximate.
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

// `door`: the address's own position, when the map search found it (lib/geocode.ts). Without it the
// parcel ends at the town.
export function planShipment(
  address: Pick<Stripe.Address, "city" | "state" | "country">,
  paidAt: Date,
  method: ShippingMethod,
  waitsForSupplier: boolean,
  door: { lat: number; lng: number } | null = null,
) {
  const town = findDestination(address);
  const destination: Place = door ? { name: town.name, lat: door.lat, lng: door.lng } : town;
  const zone = deliveryZoneOf(address.country ?? SHOP_COUNTRY);
  const times = TIMETABLE[zone][method];
  const wait = waitsForSupplier ? SUPPLIER_EXTRA_DAYS * 24 : 0;
  const at = (hours: number) => hoursAfter(paidAt, wait + hours);

  let events: PlannedEvent[] = [
    { type: "packed", description: "Packed at the warehouse", place: WAREHOUSE, happensAt: at(times.packed) },
    { type: "picked_up", description: `Collected by ${CARRIER_NAME}`, place: WAREHOUSE, happensAt: at(times.pickedUp) },
    { type: "arrived_at_hub", description: "Arrived at the sorting hub", place: BUCHAREST_HUB, happensAt: at(times.hub) },
  ];

  let lastHub: Place;
  if (zone === "home") {
    lastHub = HUBS.reduce((best, hub) => (distanceKm(hub, destination) < distanceKm(best, destination) ? hub : best));
    if (lastHub !== BUCHAREST_HUB) {
      events.push(
        { type: "departed_hub", description: "On its way to the regional hub", place: BUCHAREST_HUB, happensAt: at(times.leftHub) },
        { type: "arrived_at_hub", description: "Arrived at the regional hub", place: lastHub, happensAt: at(times.arrived) },
      );
    }
  } else {
    // Abroad: by road within Europe, by air to the rest of the world, to the main hub of the buyer's
    // country (at its capital), through customs if there is a border, then to the buyer's own town.
    const country = findCountry(address.country) ?? { name: countryName(address.country), lat: destination.lat, lng: destination.lng };
    const gateway: Place = { name: `${country.name} sorting hub`, lat: country.lat, lng: country.lng };
    events.push(
      zone === "world"
        ? { type: "departed_hub", description: `Flown out to ${country.name}`, place: AIRPORT, happensAt: at(times.leftHub) }
        : { type: "departed_hub", description: `On its way to ${country.name}`, place: BUCHAREST_HUB, happensAt: at(times.leftHub) },
      { type: "arrived_at_hub", description: `Arrived in ${country.name}`, place: gateway, happensAt: at(times.arrived) },
    );
    if (crossesCustoms(address.country)) {
      events.push({ type: "arrived_at_hub", description: "Cleared customs", place: gateway, happensAt: at(times.customs) });
    }
    lastHub = gateway;
    if (distanceKm(gateway, destination) > 40) {
      // A depot on the edge of the buyer's town, a few kilometres out, like the hubs at home.
      lastHub = { name: `${destination.name} depot`, lat: destination.lat + 0.03, lng: destination.lng - 0.04 };
      events.push(
        { type: "departed_hub", description: `On its way to ${destination.name}`, place: gateway, happensAt: at(times.customs + 2) },
        { type: "arrived_at_hub", description: "Arrived at the local depot", place: lastHub, happensAt: at(times.depot) },
      );
    }
  }
  events.push(
    { type: "out_for_delivery", description: "Out for delivery", place: lastHub, happensAt: at(times.outForDelivery) },
    { type: "delivered", description: "Delivered", place: destination, happensAt: at(times.delivered) },
  );

  if (DEMO_SPEED) events = keepMoving(events, hoursAfter(paidAt, wait), timetableMs(times.delivered));

  // "EL" for Endleaf, plus 10 random digits.
  const trackingNumber = `EL${randomInt(1_000_000_000, 10_000_000_000)}`;
  return { trackingNumber, events };
}

// The demo's timetable. A real parcel spends most of its trip waiting: overnight at the warehouse,
// a day at a hub. Sped up to minutes, that is a parcel standing still on the map for most of the
// time. So at demo speed the same steps are spread differently: packed and collected within a few
// seconds, a short stop at each place on the way, and the rest of the time on the move, each
// stretch taking time in proportion to its length (the parcel keeps an even pace across the map).
// It still arrives exactly when the timetable says (and the checkout promised).
const PACKING_MS = 8_000; // at most: from paid (or from the books coming in) to collected
const STOP_MS = 3_000; // at most: between two steps at the same place (arrived, then sent on)

function keepMoving(events: PlannedEvent[], start: Date, totalMs: number): PlannedEvent[] {
  // The places in order, each with its steps (the warehouse: packed, collected; a hub: arrived, left…).
  const places: { place: Place; events: PlannedEvent[] }[] = [];
  for (const event of events) {
    const last = places.at(-1);
    if (last && last.place.lat === event.place.lat && last.place.lng === event.place.lng) last.events.push(event);
    else places.push({ place: event.place, events: [event] });
  }

  const packing = Math.min(totalMs * 0.08, PACKING_MS);
  const stop = Math.min(totalMs * 0.025, STOP_MS);
  const stops = places.slice(1).reduce((sum, { events }) => sum + (events.length - 1) * stop, 0);
  const moving = totalMs - packing - stops;

  // Each stretch's share of the moving time. A very short one (a few streets) still takes a moment.
  const lengths = places.slice(1).map(({ place }, i) => distanceKm(places[i].place, place));
  const total = lengths.reduce((sum, length) => sum + length, 0);
  const weights = lengths.map((length) => Math.max(length, total * 0.03));
  const weightSum = weights.reduce((sum, weight) => sum + weight, 0) || 1;

  const timed: PlannedEvent[] = [];
  const at = (ms: number) => new Date(start.getTime() + Math.round(ms));
  // At the warehouse: packed, then collected when the packing time is up.
  places[0].events.forEach((event, i, all) => timed.push({ ...event, happensAt: at(packing * (all.length === 1 ? 1 : 0.4 + (0.6 * i) / (all.length - 1))) }));
  let clock = packing;
  places.slice(1).forEach(({ events }, i) => {
    clock += (moving * weights[i]) / weightSum;
    events.forEach((event, j) => timed.push({ ...event, happensAt: at(clock + j * stop) }));
    clock += (events.length - 1) * stop;
  });
  timed[timed.length - 1].happensAt = at(totalMs); // delivered: exactly on time
  return timed;
}

// What the buyer sees for each step, and how far along the progress bar it is (0 = just paid).
export const PROGRESS_STEPS = ["Order placed", "Packed", "On its way", "Out for delivery", "Delivered"] as const;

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

// The trip back, for a return: our driver collects the parcel the next day, it travels back to the
// warehouse as long as a standard delivery takes, and once the books are checked the refund goes out.
export function planReturnTrip(startedAt: Date, country: string | null | undefined) {
  const travel = TIMETABLE[deliveryZoneOf(country ?? SHOP_COUNTRY)].standard.delivered;
  return {
    droppedOffAt: hoursAfter(startedAt, 24), // collected from the buyer
    receivedAt: hoursAfter(startedAt, 24 + travel), // back at our warehouse
    refundDueAt: hoursAfter(startedAt, 48 + travel), // checked, refund sent
  };
}
