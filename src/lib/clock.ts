import { sendDeliveredEmails } from "@/lib/deliveries";
import { processDueRefunds } from "@/lib/returns";
import { DEMO_SPEED } from "@/lib/speed";

// The shop's clock: the things that are due at a set time, whether or not anyone has a page open.
// Every few seconds (every minute in real time) it emails the buyers whose parcels have arrived
// and sends the refunds whose returned books are back at the warehouse.
//
// Started once, when the server starts (src/instrumentation.ts). It runs inside `npm run dev` and
// `npm start`, which keep running. A host that starts the app only per request (serverless) needs a
// scheduled job that calls these two functions instead.

const EVERY_MS = DEMO_SPEED ? 5_000 : 60_000;

export function startClock() {
  // Started again (the dev server reloading this file, say): stop the earlier one first.
  const shared = globalThis as typeof globalThis & { shopClock?: ReturnType<typeof setInterval> };
  clearInterval(shared.shopClock);

  const siteUrl = process.env.SITE_URL;
  if (!siteUrl) console.warn("SITE_URL is not set, so no \"delivered\" emails go out (they link back to the shop). Add it to .env.local.");

  let busy = false;
  let lastProblem = "";
  shared.shopClock = setInterval(async () => {
    if (busy) return; // the previous tick is still working
    busy = true;
    try {
      if (siteUrl) await sendDeliveredEmails(siteUrl);
      await processDueRefunds();
      lastProblem = "";
    } catch (error) {
      // The same problem every few seconds (the database is down, say) is reported once.
      const problem = String(error);
      if (problem !== lastProblem) console.error("The shop's clock could not do its rounds:", error);
      lastProblem = problem;
    } finally {
      busy = false;
    }
  }, EVERY_MS);
  shared.shopClock.unref(); // never keeps the process alive on its own
}
