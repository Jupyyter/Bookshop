import { SITE_NAME } from "@/lib/site";

// The shop's mark: three book spines standing together, the last one leaning, next to the name.
// "light" is for the green bar of the compact header: the first spine turns white so it still shows.
export function Logo({ className = "", tone = "dark" }: { className?: string; tone?: "dark" | "light" }) {
  const light = tone === "light";
  return (
    <span className={`inline-flex items-center gap-2 ${light ? "text-white" : ""} ${className}`}>
      <svg viewBox="0 0 30 32" className="h-7 w-auto sm:h-8" aria-hidden="true">
        <rect x="1" y="5" width="7" height="26" rx="1.2" fill={light ? "#fff" : "var(--color-brand)"} />
        <rect x="2.6" y="9" width="3.8" height="1.6" fill={light ? "var(--color-brand)" : "#fff"} opacity=".7" />
        <rect x="10" y="1" width="7" height="30" rx="1.2" fill="var(--color-ink)" />
        <rect x="11.6" y="5" width="3.8" height="1.6" fill="var(--color-marker)" />
        <rect x="11.6" y="8.2" width="3.8" height="1.6" fill="var(--color-marker)" />
        <rect x="20.5" y="8.4" width="7" height="23" rx="1.2" fill="var(--color-marker)" transform="rotate(9 24 31)" />
      </svg>
      <span className="font-serif text-[1.4rem] leading-none font-bold tracking-tight sm:text-[1.65rem]">{SITE_NAME}</span>
    </span>
  );
}
