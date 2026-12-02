// Next.js runs register() once when the server starts. It starts the shop's clock (lib/clock.ts):
// the "delivered" emails and the refunds that are due go out on time even when no page is open.
export async function register() {
  // Only in the Node.js server (not the edge runtime), and not while `next build` prepares pages.
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NEXT_PHASE === "phase-production-build") return;
  const { startClock } = await import("@/lib/clock");
  startClock();
}
