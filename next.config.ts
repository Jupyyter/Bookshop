import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  // How much faster than real time deliveries run (lib/speed.ts; real time unless .env.local says
  // otherwise), so the browser's texts use the same speed.
  env: { DELIVERY_SPEEDUP: process.env.DELIVERY_SPEEDUP ?? "" },
  partialPrefetching: true,
  // The account's addresses and cards used to have pages of their own; they are sections of the
  // account page now. Returns are part of their order (on the order's page), so the old list of
  // returns lands on the account's orders. Old links and bookmarks land on the right section.
  async redirects() {
    return [
      { source: "/account/addresses/:rest*", destination: "/account#addresses", permanent: true },
      { source: "/account/cards", destination: "/account#cards", permanent: true },
      { source: "/account/returns", destination: "/account#orders", permanent: true },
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
