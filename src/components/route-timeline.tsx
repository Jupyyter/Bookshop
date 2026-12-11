import { DragScroller } from "@/components/drag-scroller";

// A trip drawn from left to right: one column per place, joined by a road. Solid where the parcel
// has already been, dashed ahead of it; the place where it is now has a ring round its dot. Under
// each place, what happened there and when. Used for an order's delivery and for its returns.
// When there are more places than fit across, the row scrolls (or drags) sideways and opens at
// the current one.

export type RouteStop = {
  key: string;
  place: string; // "Bucharest sorting hub", "Your address"
  detail?: string; // under the place: "Strada Memorandumului 28, Cluj-Napoca"
  steps: { label: string; at: string }[]; // what happened there, oldest first, with the time already written out
  note?: string; // what is still to come: "Expected by Tuesday 15 December"
  state: "done" | "current" | "ahead";
};

export function RouteTimeline({ stops, label }: { stops: RouteStop[]; label: string }) {
  return (
    <DragScroller as="ol" className="route" startAt='[aria-current="step"]' tabIndex={0} aria-label={label}>
      {stops.map((stop, index) => {
        const next = stops[index + 1];
        return (
          <li
            key={stop.key}
            className={`route-stop is-${stop.state} ${next && next.state === "ahead" ? "leads-ahead" : ""}`}
            aria-current={stop.state === "current" ? "step" : undefined}
          >
            <p className={`text-[0.9375rem] leading-snug font-semibold ${stop.state === "ahead" ? "text-muted" : ""}`}>{stop.place}</p>
            {stop.detail && <p className="mt-0.5 text-sm text-ink-soft">{stop.detail}</p>}
            {stop.steps.length > 0 && (
              <ul className="mt-1.5 space-y-1 text-sm">
                {stop.steps.map((step, stepIndex) => (
                  <li key={`${step.label}-${stepIndex}`} className="leading-snug">
                    <span className={`block ${stop.state === "current" && stepIndex === stop.steps.length - 1 ? "font-semibold" : ""}`}>{step.label}</span>
                    <span className="block text-[0.8125rem] text-muted">{step.at}</span>
                  </li>
                ))}
              </ul>
            )}
            {stop.note && <p className="mt-2 text-sm font-semibold text-brand">{stop.note}</p>}
          </li>
        );
      })}
    </DragScroller>
  );
}
