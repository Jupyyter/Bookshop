"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

// Asks the server for a fresh version of the current page: at each of the moments in `at` (when
// the next step of a delivery happens, say), and every `seconds` as well, if given.
// Only the changed parts are swapped in: no full reload, no lost scroll position.
export function AutoRefresh({ seconds, at = [] }: { seconds?: number; at?: number[] }) {
  const router = useRouter();

  useEffect(() => {
    const timers: ReturnType<typeof setTimeout>[] = [];
    const now = Date.now();
    for (const moment of at) {
      // A moment later than the step itself, so the server already counts it as done.
      const wait = moment - now + 500;
      if (wait > 0 && wait < 2 ** 31 - 1) timers.push(setTimeout(() => router.refresh(), wait));
    }
    const every = seconds ? setInterval(() => router.refresh(), seconds * 1000) : undefined;
    return () => {
      // stop when the page is left (or the moments change)
      timers.forEach(clearTimeout);
      clearInterval(every);
    };
  }, [router, seconds, at]);

  return null; // shows nothing
}
