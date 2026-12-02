import type { NextRequest } from "next/server";
import { getSuggestions } from "@/lib/suggest";

// GET /api/suggest?q=one+pie → what the search field offers while someone types.
export async function GET(request: NextRequest) {
  const q = (request.nextUrl.searchParams.get("q") ?? "").slice(0, 80);
  const suggestions = await getSuggestions(q);
  // The same words get the same answer for a few minutes, so the browser may keep it.
  return Response.json({ suggestions }, { headers: { "cache-control": "public, max-age=300" } });
}
