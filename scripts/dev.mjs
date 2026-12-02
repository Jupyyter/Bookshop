// `npm run dev`: the development server, plus a warm-up.
//
// While developing, Next.js prepares each page the first time it is opened (and again after a
// change), which is why the first click on a page can take seconds. Right after the server starts,
// this opens the main pages once in the background, so they are ready before you click. The server
// itself is the usual `next dev`; anything after `npm run dev --` is passed on to it.

import { spawn } from "node:child_process";
import { createRequire } from "node:module";

const port = process.env.PORT ?? "3000";
const base = `http://localhost:${port}`;

// The pages most visits pass through. A book, a series and an author that exist in the catalogue.
const PAGES = [
  "/",
  "/c/fiction",
  "/search?q=dune",
  "/books/2657-to-kill-a-mockingbird",
  "/series/one-piece",
  "/author/j-r-r-tolkien",
  "/cart",
  "/checkout",
  "/wishlist",
  "/account",
  "/sign-in",
  "/orders",
  "/help",
  "/api/suggest?q=one",
];

const next = createRequire(import.meta.url).resolve("next/dist/bin/next");
const server = spawn(process.execPath, [next, "dev", "--port", port, ...process.argv.slice(2)], {
  stdio: ["inherit", "pipe", "inherit"],
  env: { ...process.env, FORCE_COLOR: process.env.FORCE_COLOR ?? "1" },
});

let started = false;
server.stdout.on("data", (chunk) => {
  process.stdout.write(chunk);
  if (!started && /Ready in/.test(String(chunk))) {
    started = true;
    warmUp();
  }
});

async function warmUp() {
  const begin = Date.now();
  for (const path of PAGES) {
    try {
      // "manual": a page that sends visitors elsewhere (like /account when signed out) is still prepared.
      const response = await fetch(base + path, { redirect: "manual", headers: { "x-warm-up": "1" } });
      await response.arrayBuffer();
    } catch {
      // the server stopped, or this page failed: it will show its error when you open it
    }
  }
  console.log(`\n  Warm-up done in ${((Date.now() - begin) / 1000).toFixed(1)}s: the main pages are ready.\n`);
}

for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => server.kill(signal));
server.on("exit", (code) => process.exit(code ?? 0));
