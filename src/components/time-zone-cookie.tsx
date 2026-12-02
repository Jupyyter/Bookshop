"use client";

import { useEffect } from "react";

// Tells the shop which time zone this browser is in, so pages can show dates and times in it
// (lib/time-zone.ts). A cookie, because the pages are made on the server, which can't ask.
export function TimeZoneCookie() {
  useEffect(() => {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (!zone || document.cookie.split("; ").includes(`tz=${zone}`)) return;
    document.cookie = `tz=${zone}; path=/; max-age=31536000; samesite=lax`;
  }, []);
  return null;
}
