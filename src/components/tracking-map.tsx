"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import type { GeoJSONSource, Map as MapLibreMap, Marker } from "maplibre-gl";
import { useEffect, useMemo, useRef, useState } from "react";

// The parcel's trip on a map: from the shop's warehouse to the door of the delivery address.
//
// Each stop says when the parcel gets there and when it leaves. Between two stops the parcel moves
// on its own, a little every moment, at the speed the timetable sets: along the roads (asked from
// OSRM, the free OpenStreetMap route planner) or, for a flight, in a curve through the air. If the
// route planner doesn't answer, that stretch is a straight line. The part already travelled is
// drawn solid, the rest dashed.

export type MapStop = { name: string; lat: number; lng: number; arrive: number; leave: number; flight: boolean };
type Props = { stops: MapStop[] };
type Point = [number, number]; // [longitude, latitude], the order map libraries use

// The same colours as the rest of the site (see globals.css); the map library needs them as plain values.
const COLORS = { done: "#0b5d66", todo: "#9aaab0", parcel: "#ffe14d", ink: "#13242c", brand: "#0b5d66" };

// Free map tiles from OpenStreetMap data: no account, no API key.
const MAP_STYLE = "https://tiles.openfreemap.org/styles/liberty";
const ROUTER = "https://router.project-osrm.org/route/v1/driving";

export function TrackingMap({ stops }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const parcelRef = useRef<Marker | null>(null);
  // The roads found so far, by stretch. Until a stretch's road is known it is a straight line (a
  // flight is always a curve).
  const [roads, setRoads] = useState<Record<string, Point[]>>({});
  const asked = useRef(new Set<string>());
  const legs = useMemo(
    () =>
      stops.slice(0, -1).map((from, index) => {
        const to = stops[index + 1];
        if (from.flight) return arc([from.lng, from.lat], [to.lng, to.lat]);
        return roads[legKey(from, to)] ?? ([[from.lng, from.lat], [to.lng, to.lat]] as Point[]);
      }),
    [stops, roads],
  );
  const latest = useRef({ stops, legs });
  useEffect(() => {
    latest.current = { stops, legs };
  }, [stops, legs]);

  // Ask for each road once (the page refreshing as the parcel goes doesn't ask again).
  useEffect(() => {
    stops.slice(0, -1).forEach(async (from, index) => {
      const to = stops[index + 1];
      const key = legKey(from, to);
      if (from.flight || asked.current.has(key) || (from.lng === to.lng && from.lat === to.lat)) return;
      asked.current.add(key);
      try {
        const response = await fetch(`${ROUTER}/${from.lng},${from.lat};${to.lng},${to.lat}?overview=full&geometries=geojson`, { signal: AbortSignal.timeout(8000) });
        const body = (await response.json()) as { routes?: { geometry: { coordinates: Point[] } }[] };
        const road = body.routes?.[0]?.geometry.coordinates;
        if (road && road.length > 1) setRoads((current) => ({ ...current, [key]: [[from.lng, from.lat], ...road, [to.lng, to.lat]] }));
      } catch {
        // no answer: this stretch stays a straight line
      }
    });
  }, [stops]);

  // Create the map once, when the component first appears in the browser.
  useEffect(() => {
    let cancelled = false;
    let frame = 0;

    (async () => {
      // MapLibre needs a real browser (WebGL), so it's loaded here instead of at the top of the file.
      const { Map, Marker, NavigationControl, setWorkerUrl } = await import("maplibre-gl");
      if (cancelled || !containerRef.current) return;
      setWorkerUrl("/maplibre-gl-worker.mjs"); // copied into public/ by scripts/copy-map-worker.mjs

      const route = latest.current.stops;
      const first = route[0];
      const map = new Map({ container: containerRef.current, style: MAP_STYLE, center: first ? [first.lng, first.lat] : [26.1, 44.43], zoom: 6 });
      map.addControl(new NavigationControl({ showCompass: false }));
      mapRef.current = map;

      // The shop where the trip starts, the door where it ends, and the parcel in between.
      const last = route.at(-1);
      if (first) new Marker({ element: pin("shop", `Starts at ${first.name}`) }).setLngLat([first.lng, first.lat]).addTo(map);
      if (last && route.length > 1) new Marker({ element: pin("home", `Delivery address: ${last.name}`) }).setLngLat([last.lng, last.lat]).addTo(map);
      parcelRef.current = new Marker({ element: pin("parcel", "Your parcel is here") });

      map.on("load", () => {
        map.addSource("route-done", { type: "geojson", data: line([]) });
        map.addSource("route-todo", { type: "geojson", data: line([]) });
        map.addSource("stops", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
        map.addLayer({ id: "route-todo", type: "line", source: "route-todo", paint: { "line-color": COLORS.todo, "line-width": 3, "line-dasharray": [2, 2] } });
        map.addLayer({ id: "route-done", type: "line", source: "route-done", paint: { "line-color": COLORS.done, "line-width": 4 } });
        map.addLayer({
          id: "stops",
          type: "circle",
          source: "stops",
          paint: {
            "circle-radius": 5,
            "circle-color": ["case", ["get", "reached"], COLORS.done, "#ffffff"],
            "circle-stroke-color": ["case", ["get", "reached"], "#ffffff", COLORS.todo],
            "circle-stroke-width": 2,
          },
        });

        const all = latest.current.legs.flat();
        if (all.length > 1) {
          const lngs = all.map((point) => point[0]);
          const lats = all.map((point) => point[1]);
          map.fitBounds(
            [
              [Math.min(...lngs), Math.min(...lats)],
              [Math.max(...lngs), Math.max(...lats)],
            ],
            { padding: 56, maxZoom: 14, duration: 0 },
          );
        }

        if (first) parcelRef.current?.setLngLat([first.lng, first.lat]).addTo(map);

        // Move the parcel a little, several times a second.
        let lastDraw = 0;
        const tick = (time: number) => {
          if (time - lastDraw > 150) {
            lastDraw = time;
            draw(map, parcelRef.current, latest.current.stops, latest.current.legs, Date.now());
          }
          frame = requestAnimationFrame(tick);
        };
        frame = requestAnimationFrame(tick);
      });
    })();

    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
      mapRef.current?.remove(); // free the WebGL resources when the page is left
      mapRef.current = null;
    };
  }, []);

  return <div ref={containerRef} role="img" aria-label="Map of the parcel's route" className="mt-7 h-80 w-full overflow-hidden rounded-lg border border-line sm:h-[28rem]" />;
}

// ---------- where the parcel is ----------

const legKey = (from: MapStop, to: MapStop) => `${from.lng},${from.lat}>${to.lng},${to.lat}`;

// A flight, drawn as a gentle curve (the straight line on a flat map looks wrong for a plane).
function arc(from: Point, to: Point): Point[] {
  const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
  const bend = 0.18;
  return Array.from({ length: 41 }, (_, step) => {
    const t = step / 40;
    const lift = Math.sin(Math.PI * t) * bend;
    return [from[0] + dx * t - dy * lift, from[1] + dy * t + dx * lift] as Point;
  });
}

function distance(a: Point, b: Point) {
  const rad = Math.PI / 180;
  const dLat = (b[1] - a[1]) * rad;
  const dLng = (b[0] - a[0]) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

// The leg's line cut at `fraction` of its length: the part travelled, ending where the parcel is.
function travelled(leg: Point[], fraction: number): Point[] {
  if (fraction <= 0) return [leg[0]];
  const lengths = leg.slice(1).map((point, i) => distance(leg[i], point));
  let left = lengths.reduce((sum, length) => sum + length, 0) * Math.min(fraction, 1);
  const path: Point[] = [leg[0]];
  for (let i = 0; i < lengths.length; i++) {
    if (left <= lengths[i] || i === lengths.length - 1) {
      const t = lengths[i] === 0 ? 1 : Math.min(left / lengths[i], 1);
      path.push([leg[i][0] + (leg[i + 1][0] - leg[i][0]) * t, leg[i][1] + (leg[i + 1][1] - leg[i][1]) * t]);
      return path;
    }
    left -= lengths[i];
    path.push(leg[i + 1]);
  }
  return path;
}

// Which stretch the parcel is on right now, and how far along it (0 to 1). Waiting at a stop is
// fraction 0 of the stretch that starts there; once delivered, the end of the last one.
function position(stops: MapStop[], now: number): { leg: number; fraction: number } {
  for (let i = 0; i < stops.length - 1; i++) {
    const start = stops[i].leave;
    const end = stops[i + 1].arrive;
    if (now < start) return { leg: i, fraction: 0 };
    if (now < end) return { leg: i, fraction: (now - start) / Math.max(1, end - start) };
  }
  return { leg: Math.max(0, stops.length - 2), fraction: 1 };
}

function draw(map: MapLibreMap, parcel: Marker | null, stops: MapStop[], legs: Point[][], now: number) {
  if (stops.length < 2 || legs.length === 0) return;
  const { leg, fraction } = position(stops, now);
  const partial = travelled(legs[leg], fraction);
  const here = partial[partial.length - 1];
  const done = [...legs.slice(0, leg).flat(), ...partial];
  const todo = [here, ...legs[leg].slice(partial.length - 1 > 0 ? partial.length - 1 : 1), ...legs.slice(leg + 1).flat()];

  (map.getSource("route-done") as GeoJSONSource | undefined)?.setData(line(done));
  (map.getSource("route-todo") as GeoJSONSource | undefined)?.setData(line(todo));
  (map.getSource("stops") as GeoJSONSource | undefined)?.setData({
    type: "FeatureCollection",
    features: stops.slice(1, -1).map((stop) => ({
      type: "Feature",
      properties: { name: stop.name, reached: now >= stop.arrive },
      geometry: { type: "Point", coordinates: [stop.lng, stop.lat] },
    })),
  });
  parcel?.setLngLat(here);
}

function line(coordinates: Point[]): GeoJSON.Feature<GeoJSON.LineString> {
  return { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates } };
}

// The markers drawn on top of the map: the shop (a petrol square with a white roof line), the
// delivery address (a dark house-shaped pin) and the parcel (a yellow dot, so it stands out on any
// background). Plain styled elements, in the shop's colours.
function pin(kind: "shop" | "home" | "parcel", title: string) {
  const element = document.createElement("div");
  element.title = title;
  element.setAttribute("aria-label", title);
  if (kind === "parcel") {
    Object.assign(element.style, {
      width: "22px",
      height: "22px",
      borderRadius: "50%",
      background: COLORS.parcel,
      border: `3px solid ${COLORS.ink}`,
      boxShadow: "0 1px 4px rgb(19 36 44 / 0.45)",
      zIndex: "2",
    });
    return element;
  }
  const color = kind === "shop" ? COLORS.brand : COLORS.ink;
  element.innerHTML =
    kind === "shop"
      ? `<svg width="30" height="30" viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="2" width="20" height="20" rx="4" fill="${color}" stroke="#fff" stroke-width="2"/><path d="M6 10h12M7 10v7h10v-7M6 10l2-3h8l2 3" fill="none" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>`
      : `<svg width="30" height="36" viewBox="0 0 24 29" aria-hidden="true"><path d="M12 28s9-8.6 9-15.2A9 9 0 0 0 3 12.8C3 19.4 12 28 12 28z" fill="${color}" stroke="#fff" stroke-width="2"/><path d="M8 13.5 12 10l4 3.5V18H8z" fill="#fff"/></svg>`;
  Object.assign(element.style, { lineHeight: "0", filter: "drop-shadow(0 1px 3px rgb(19 36 44 / 0.4))" });
  return element;
}
