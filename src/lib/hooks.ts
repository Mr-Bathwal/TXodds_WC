// FILE: src/lib/hooks.ts - SWR DATA HOOKS for live fixtures (the client-side half of the "live"
// feel)
// KEYWORDS: SWR (stale-while-revalidate), refreshInterval polling (5 s list / 4 s detail),
// revalidateOnFocus, conditional fetching (null key), generics, fetcher.
// WHY POLLING: simple and works on serverless; the trade-off is up to a few seconds of delay and
// constant requests (a push channel like WebSocket / SSE would be the upgrade).
// 'use client': hooks run in the browser.
// CROSS-Q (brief): WHY SWR and not useEffect+fetch or React Query?  A: it gives caching, request
// de-duplication across components, background polling and refetch-on-focus in one hook, which is
// all this read-only live view needs. WHY polling and not a WebSocket?  A: the data source is a
// plain HTTP API behind our own Next routes; polling is simpler and robust, at the cost of up to a
// few seconds of delay (5 s list / 4 s detail; the match page passes 5 s).
"use client";

// SWR: caches by key, de-duplicates identical requests across components, revalidates in the
// background.
import useSWR from "swr";
import type { Fixture, MatchResult } from "@/lib/txline";

// Fetcher: GET the URL and parse JSON (note: it does not check r.ok, so an error body is parsed
// like data).
const fetcher = (url: string) => fetch(url).then((r) => r.json());

// Response shape of /api/fixtures: fixtures, and whether they come from the mock or live provider.
export interface FixturesResponse {
  fixtures: Fixture[];
  source: "mock" | "live";
  live: boolean;
}

// useFixtures: polls /api/fixtures every refreshMs (default 5 s).
/** Live fixtures list. Auto-refreshes so scores/odds tick during a match. */
export function useFixtures(refreshMs = 5_000) {
  // SWR key = the URL. refreshInterval = polling; revalidateOnFocus = refetch when the tab regains
  // focus.
  // SWR calls fetcher('/api/fixtures') -> our Next route handler -> getTxLineClient().getFixtures()
  // on the server.
  const { data, error, isLoading } = useSWR<FixturesResponse>("/api/fixtures", fetcher, {
    refreshInterval: refreshMs,
    revalidateOnFocus: true,
  });
  // Return only what callers need.
  return { data, error, isLoading };
}

// Response shape of /api/fixtures/:id.
export interface FixtureResponse {
  fixture: Fixture;
  result: MatchResult | null;
  source: "mock" | "live";
}

// useFixture(id): per-match polling every 4 s.
// useFixture(id): the same pattern for one match (route /api/fixtures/[id]).
export function useFixture(id: string, refreshMs = 4_000) {
  // A `null` key tells SWR NOT to fetch (used while the id is empty).
  const { data, error, isLoading } = useSWR<FixtureResponse>(
    id ? `/api/fixtures/${id}` : null,
    fetcher,
    { refreshInterval: refreshMs, revalidateOnFocus: true },
  );
  // Unwrap fixture and result for convenience.
  return { fixture: data?.fixture, result: data?.result, error, isLoading };
}
