"use client";

import { createContext, use, useEffect, useRef, useState } from "react";
import { CloseIcon, SearchIcon } from "@/components/icons";

// The header stays on screen while the page scrolls, and only its green bar stays, so it doesn't
// take more of the window than it needs.
//
// Wide window: the band with the logo scrolls away and the green bar of departments stays at the
// top (the header is "sticky" with a negative top, which is the band's height). Once the bar has
// settled there ("stuck"), the search field and account, wishlist and cart drop into it, in the same
// columns they had above, so they are always in reach. site-header.tsx says where they go.
//
// Narrower window: the green bar (menu, name, account, cart) stays at the top, and the search row
// under it scrolls away with the page. Once the row is gone, a magnifier in the bar brings it back,
// floating under the bar, without moving the page.

type HeaderState = { stuck: boolean; searchOpen: boolean; setSearchOpen: (open: boolean) => void };
const HeaderContext = createContext<HeaderState>({ stuck: false, searchOpen: false, setSearchOpen: () => {} });

const WIDE = "(min-width: 80rem)"; // where the wide header takes over (Tailwind's xl)
const BAR = 56; // the narrow header's green bar, which covers the top of the window (h-14)
const SEARCH_ID = "header-search";
const SEARCH_BUTTON_ID = "header-search-button";

export function HeaderFrame({ children, below }: { children: React.ReactNode; below: React.ReactNode }) {
  const header = useRef<HTMLElement>(null);
  const [stuck, setStuck] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  // "Stuck" means: the part that scrolls away is out of sight. Wide: the band above the green bar
  // (marked data-scrolls-away). Narrow: the search row (data-search-row), once it has slid under the
  // bar. Whichever of the two isn't showing at this width is simply never "in view" and not asked.
  useEffect(() => {
    const band = header.current?.querySelector("[data-scrolls-away]");
    const row = document.querySelector("[data-search-row]");
    const wide = window.matchMedia(WIDE);
    let bandInView = true;
    let rowInView = true;
    const update = () => {
      const now = wide.matches ? !bandInView : !rowInView;
      setStuck(now);
      if (!now) setSearchOpen(false); // back near the top, the search row is in its own place again
    };
    // The 1px: something whose bottom edge just touches the top of the window still counts as in view.
    const bandWatch = new IntersectionObserver(
      ([entry]) => {
        bandInView = entry.isIntersecting;
        update();
      },
      { rootMargin: "-1px 0px 0px 0px" },
    );
    const rowWatch = new IntersectionObserver(
      ([entry]) => {
        rowInView = entry.isIntersecting;
        update();
      },
      { rootMargin: `-${BAR + 1}px 0px 0px 0px` },
    );
    if (band) bandWatch.observe(band);
    if (row) rowWatch.observe(row);
    wide.addEventListener("change", update);
    return () => {
      bandWatch.disconnect();
      rowWatch.disconnect();
      wide.removeEventListener("change", update);
    };
  }, []);

  return (
    <HeaderContext value={{ stuck, searchOpen, setSearchOpen }}>
      <header
        ref={header}
        data-stuck={stuck || undefined}
        className="group/header sticky top-0 z-40 transition-shadow duration-200 data-[stuck]:shadow-[0_2px_10px_rgb(19_36_44/0.22)] xl:-top-[5.375rem] print:hidden"
      >
        {children}
      </header>
      {below}
    </HeaderContext>
  );
}

// The magnifier in the narrow green bar. It only appears once the search row has scrolled away.
export function HeaderSearchButton() {
  const { stuck, searchOpen, setSearchOpen } = use(HeaderContext);
  return (
    <button
      id={SEARCH_BUTTON_ID}
      type="button"
      onClick={() => setSearchOpen(!searchOpen)}
      aria-expanded={searchOpen}
      aria-controls={SEARCH_ID}
      className={`${stuck ? "grid" : "hidden"} size-11 cursor-pointer place-items-center rounded-md text-white hover:bg-brand-dark`}
    >
      {searchOpen ? <CloseIcon className="size-6" /> : <SearchIcon className="size-6" />}
      <span className="sr-only">{searchOpen ? "Close the search" : "Search the shop"}</span>
    </button>
  );
}

// The search row of the narrow header. The outer box always keeps the row's place in the page, so
// when the row floats up under the bar nothing below it moves.
export function MobileSearchRow({ children }: { children: React.ReactNode }) {
  const { searchOpen, setSearchOpen } = use(HeaderContext);
  const panel = useRef<HTMLDivElement>(null);

  // Opened from the bar: straight into the field. Escape, or a tap anywhere else, puts it away.
  useEffect(() => {
    if (!searchOpen) return;
    panel.current?.querySelector("input")?.focus({ preventScroll: true }); // it's in view: under the bar
    const onKeyDown = (event: KeyboardEvent) => {
      // The field uses Escape first to close its list of suggestions.
      if (event.key !== "Escape" || event.defaultPrevented) return;
      setSearchOpen(false);
      document.getElementById(SEARCH_BUTTON_ID)?.focus({ preventScroll: true });
    };
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Element;
      if (!panel.current?.contains(target) && !target.closest(`#${SEARCH_BUTTON_ID}`)) setSearchOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [searchOpen, setSearchOpen]);

  return (
    <div data-search-row className="h-[4.0625rem] xl:hidden print:hidden">
      <div
        ref={panel}
        id={SEARCH_ID}
        data-open={searchOpen || undefined}
        // Searching (Enter, the magnifier, or a suggestion) leaves for another page: put it away.
        onSubmitCapture={() => setSearchOpen(false)}
        onKeyDownCapture={(event) => event.key === "Enter" && setSearchOpen(false)}
        onMouseDownCapture={(event) => (event.target as Element).closest('[role="option"]') && setSearchOpen(false)}
        className="border-b border-line bg-mist data-[open]:fixed data-[open]:inset-x-0 data-[open]:top-14 data-[open]:z-40 data-[open]:shadow-lift"
      >
        <div className="wrap py-2.5">{children}</div>
      </div>
    </div>
  );
}
