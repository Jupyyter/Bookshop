"use client";

import { usePathname } from "next/navigation";
import { Suspense, useEffect, useRef } from "react";

// Opening another page always starts at its top. (Next.js only scrolls when the new page's top is
// out of view, and a page still loading can be short enough to look "in view", which left a link
// clicked in the footer landing at the bottom of the next page.) That holds for an address with
// #section too: the page starts at the top.
// Going back or forward keeps the browser's own scroll position.
function ScrollOnNewPage() {
  const pathname = usePathname();
  const first = useRef(true);
  const historyMove = useRef(false);

  useEffect(() => {
    const remember = () => {
      historyMove.current = true;
    };
    window.addEventListener("popstate", remember);
    return () => window.removeEventListener("popstate", remember);
  }, []);

  useEffect(() => {
    if (first.current) {
      first.current = false; // the first page of a visit: the browser has already placed it
      return;
    }
    if (historyMove.current) {
      historyMove.current = false;
      return;
    }
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  }, [pathname]);

  return null;
}

export function ScrollToTop() {
  // Which page this is becomes known per visit, so it waits in Suspense like the other parts that read it.
  return (
    <Suspense fallback={null}>
      <ScrollOnNewPage />
    </Suspense>
  );
}
