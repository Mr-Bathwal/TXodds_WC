// FILE: src/app/api/fixtures/route.ts - GET /api/fixtures : the list of matches the whole UI polls
// (every ~5 s via SWR, see lib/hooks.ts).
// KEYWORDS: Route Handler, force-dynamic, no-store caching headers, searchParams filter by status,
// the TxLineClient abstraction (live OR mock).
// NextResponse for JSON replies.
import { NextResponse } from "next/server";
// getTxLineClient() returns the live or mock provider; isLive() says which.
import { getTxLineClient, isLive } from "@/lib/txline";
import type { MatchStatus } from "@/lib/txline";

// force-dynamic: never prerender or cache this route - it returns live scores.
export const dynamic = "force-dynamic"; // always fresh — live scores

// GET /api/fixtures[?status=live|finished|scheduled...]
export async function GET(request: Request) {
  // Read the query string.
  const { searchParams } = new URL(request.url);
  // Optional status filter (cast to our union type; an unknown value simply matches nothing).
  const status = searchParams.get("status") as MatchStatus | null;
  // Pick the data provider (real TxLINE when TXLINE_API_TOKEN is set, otherwise the offline mock).
  const client = getTxLineClient();
  // Fetch (the live client uses its own 2.5 s / 20 s in-memory cache).
  const fixtures = await client.getFixtures(status ?? undefined);
  // Reply: the fixtures, where they came from ('live' | 'mock') and a live flag. Cache-Control: no-
  // store stops browsers / CDNs from caching it.
  return NextResponse.json(
    { fixtures, source: client.source, live: isLive() },
    { headers: { "Cache-Control": "no-store" } },
  );
}
