import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  // The demo speed of deliveries (lib/speed.ts), so the browser's texts use the same one.
  env: { DELIVERY_SPEEDUP: process.env.DELIVERY_SPEEDUP ?? "" },
  partialPrefetching: true,
  // The account's addresses, cards and returns used to have pages of their own. They are sections
  // of the account page now, so old links and bookmarks land on the right section.
  async redirects() {
    return [
      { source: "/account/addresses/:rest*", destination: "/account#addresses", permanent: true },
      { source: "/account/cards", destination: "/account#cards", permanent: true },
      { source: "/account/returns", destination: "/account#returns", permanent: true },
      // Help was briefly one page per topic; it is one page again.
      { source: "/help/:topic", destination: "/help#:topic", permanent: false },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
