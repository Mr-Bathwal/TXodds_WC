// FILE: src/app/api/fixtures/[id]/route.ts - GET /api/fixtures/:id : one match plus its final
// result (polled every ~4 s on the match page via useFixture).
// KEYWORDS: dynamic route segment [id], params is a PROMISE in this Next.js version (must be
// awaited), 404 handling.
// NextResponse for JSON replies.
// CROSS-Q (brief): WHY await params?  A: in this Next version the dynamic route params arrive as a
// Promise. WHY return result as well?  A: the match page and the prediction settlement need the
// final result of a finished match in the same call.
import { NextResponse } from "next/server";
// The provider factory (live or mock).
import { getTxLineClient } from "@/lib/txline";

// Never cached: live data.
export const dynamic = "force-dynamic";

// GET handler. The folder name [id] makes `id` a dynamic segment; Next passes it in `params`.
export async function GET(
  // First argument (the Request) is unused, hence the underscore.
  _request: Request,
  // `params` is a Promise in recent Next.js versions, so its type is Promise<{ id: string }> and it
  // is awaited below.
  // params is a Promise<{ id }> in this Next version.
  { params }: { params: Promise<{ id: string }> },
) {
  // Await the params to read the id.
  // Wait for the route parameters.
  const { id } = await params;
  // Choose the provider.
  const client = getTxLineClient();
  // Look up the fixture.
  const fixture = await client.getFixture(id);
  // Unknown id -> 404.
  // Unknown fixture id -> 404.
  if (!fixture) {
    return NextResponse.json({ error: "Fixture not found" }, { status: 404 });
  }
  // Final result (outcome, total goals...) only exists once the match is finished; otherwise null.
  // Result is only non-null for FINISHED matches.
  const result = await client.getResult(id);
  // Reply with the fixture, its result and the source; no-store caching.
  return NextResponse.json(
    { fixture, result, source: client.source },
    { headers: { "Cache-Control": "no-store" } },
  );
}
