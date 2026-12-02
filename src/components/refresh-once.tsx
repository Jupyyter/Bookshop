"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

// Asks the server for the page once more, right after it first appears. The thank-you page uses it:
// the header's cart count was worked out a moment before the order emptied the cart, and this
// brings it up to date without a visible reload.
export function RefreshOnce() {
  const router = useRouter();
  useEffect(() => {
    router.refresh();
  }, [router]);
  return null;
}
