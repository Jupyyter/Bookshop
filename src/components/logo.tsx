import { SITE_NAME } from "@/lib/site";

// The shop's mark: three book spines standing together, the last one leaning, next to the name.
//   "dark":  on white (the usual)
//   "light": on the green bar of the compact header, where the first spine turns white
//   "night": on the dark endpaper of the footer, where the dark middle spine would disappear: it
//            turns white, and the first one a light petrol
export function Logo({ className = "", tone = "dark" }: { className?: string; tone?: "dark" | "light" | "night" }) {
  const colours = {
    dark: { first: "var(--color-brand)", firstBand: "#fff", middle: "var(--color-ink)", middleBands: "var(--color-marker)" },
    light: { first: "#fff", firstBand: "var(--color-brand)", middle: "var(--color-ink)", middleBands: "var(--color-marker)" },
    night: { first: "#7fbfc4", firstBand: "var(--color-brand-dark)", middle: "#fff", middleBands: "var(--color-brand)" },
  }[tone];
  return (
    <span className={`inline-flex items-center gap-2 ${tone === "dark" ? "" : "text-white"} ${className}`}>
      <svg viewBox="0 0 30 32" className="h-7 w-auto sm:h-8" aria-hidden="true">
        <rect x="1" y="5" width="7" height="26" rx="1.2" fill={colours.first} />
        <rect x="2.6" y="9" width="3.8" height="1.6" fill={colours.firstBand} opacity=".7" />
        <rect x="10" y="1" width="7" height="30" rx="1.2" fill={colours.middle} />
        <rect x="11.6" y="5" width="3.8" height="1.6" fill={colours.middleBands} />
        <rect x="11.6" y="8.2" width="3.8" height="1.6" fill={colours.middleBands} />
        <rect x="20.5" y="8.4" width="7" height="23" rx="1.2" fill="var(--color-marker)" transform="rotate(9 24 31)" />
      </svg>
      <span className="font-serif text-[1.4rem] leading-none font-bold tracking-tight sm:text-[1.65rem]">{SITE_NAME}</span>
    </span>
  );
}
