// =====================================================================================
// FILE: src/lib/api-football.ts  -  SERVER-ONLY CLIENT FOR API-FOOTBALL v3 (api-sports.io): events,
// statistics, lineups, daily fixtures
// =====================================================================================
// KEYWORDS: 'server-only', API key from process.env (never in the browser), headers x-rapidapi-key
// / x-rapidapi-host, in-memory TTL cache, Free-plan constraints (100 requests/day, only +-1 day
// window), Promise.all for parallel requests, graceful null when no key.
// SECURITY / CROSS-Q: WHY server-only?  A: the API key must never reach the browser; the build
// fails if a client component imports this file. WHY cache?  A: the Free plan allows 100 calls/day.
// WHY +-1 day candidates?  A: the two providers can disagree on the date (timezones).
// HONEST NOTES: the cache is per-process memory (lost on restart, not shared between server
// instances); team matching is a loose `includes` on normalised names; without API_FOOTBALL_KEY
// every function returns empty/null and the app falls back to ESPN or estimates.
// 'server-only': prevents this module (and the key) from being bundled into client code.
import "server-only";

// The key comes from the environment (set in .env.local / hosting config) - never hard-coded in the
// repo. It is undefined when not configured.
const API_KEY = process.env.API_FOOTBALL_KEY;
// API host.
const HOST = "https://v3.football.api-sports.io";

/**
 * API-Football (v3) enrichment layer.
 *
 * TxLINE is the real-time + on-chain source of truth (fixtures, live score,
 * odds, Solana verification). API-Football supplies the *rich human detail*
 * TxLINE's thinned feed doesn't carry: real goal minutes + scorers, shots,
 * fouls, possession, cards, substitutions, and full lineups with player photos.
 *
 * The hard constraint is the Free plan: **100 requests/day** and only dates in a
 * ±1-day window around today are accessible. Every fetch is therefore cached
 * per-endpoint with a TTL tuned to how fast the data changes — finished matches
 * are cached for hours (their data is final), live matches for a few minutes,
 * and the daily fixture list for a day. During a live match the *score* still
 * updates every couple of seconds via TxLINE; API-Football only refreshes the
 * heavier stats periodically, which keeps us comfortably under the daily cap.
 */

// TTLs in ms per data type.
// TTLs (ms).
// Daily fixture list: 24 h.
const TTL_DAILY = 24 * 3600_000; // fixture list for a date — effectively static
// Finished match: 12 h.
const TTL_FINISHED = 12 * 3600_000; // final match data never changes
// Live data: 5 min (keeps requests under the daily cap).
const TTL_LIVE = 300_000; // live stats/events — refresh every 5 min
// Starting XI: 12 h (stable after kickoff).
const TTL_LINEUPS = 12 * 3600_000; // starting XI is set at kickoff, then stable

// In-memory cache: endpoint -> { response, timestamp }.
// In-memory cache to stay under the 100 req/day limit. In production this would
// be Redis or a DB; a single Node process is enough for the hackathon demo.
// Module-level Map (survives between requests while the server process lives).
const cache = new Map<string, { data: any; at: number }>();

// fetchAPI(endpoint, ttl): the single place that talks to the API.
async function fetchAPI(endpoint: string, ttlMs: number): Promise<any> {
  // No key configured -> return null (callers treat it as 'no data').
  if (!API_KEY) return null;
  // Return a fresh cached response if there is one.
  const cached = cache.get(endpoint);
  if (cached && Date.now() - cached.at < ttlMs) return cached.data;

  // Network call with try/catch.
  try {
    // GET host + endpoint with the key in the auth headers.
    const res = await fetch(`${HOST}${endpoint}`, {
      headers: {
        "x-rapidapi-key": API_KEY,
        "x-rapidapi-host": "v3.football.api-sports.io",
      },
    });
    // Parse the JSON body.
    const json = await res.json();
    // The API reports plan/limit errors inside a 200 response (`errors` object).
    if (json.errors && Object.keys(json.errors).length > 0) {
      // Out-of-window dates on the Free plan land here (e.g. "Free plans do not
      // have access to this date"). Cache the empty result so we don't re-spend
      // the daily budget hammering a date we can never read.
      // Cache an EMPTY response for such errors, so we don't keep spending the daily quota on a
      // date we can never read.
      cache.set(endpoint, { data: { ...json, response: [] }, at: Date.now() });
      // Return the empty-response version.
      return { ...json, response: [] };
    }
    // Normal success: cache and return.
    cache.set(endpoint, { data: json, at: Date.now() });
    return json;
  // Network/parse error -> log and return null.
  } catch (e) {
    console.error("API-Football fetch failed:", e);
    return null;
  }
}

// getDailyFixtures(date): all fixtures on a date (cached ~24 h).
/** Fetch all fixtures for a date (YYYY-MM-DD). Cached ~24h. */
export async function getDailyFixtures(dateIso: string): Promise<any[]> {
  const json = await fetchAPI(`/fixtures?date=${dateIso}`, TTL_DAILY);
  // `?? []` = empty list if the response is missing.
  return json?.response ?? [];
}

// getLineups: starting XI, subs, formation, grid and coach.
/** Lineups (startXI + subs, formation, grid, coach) for an API-Football fixture. */
export async function getLineups(fixtureId: number, ttlMs = TTL_LINEUPS): Promise<any[]> {
  const json = await fetchAPI(`/fixtures/lineups?fixture=${fixtureId}`, ttlMs);
  return json?.response ?? [];
}

// getEvents: goals, cards, substitutions, VAR with minute, player and assist.
/** Timeline events (goals, cards, subs, VAR) with minute + player + assist. */
export async function getEvents(fixtureId: number, ttlMs: number): Promise<any[]> {
  const json = await fetchAPI(`/fixtures/events?fixture=${fixtureId}`, ttlMs);
  return json?.response ?? [];
}

// getStatistics: per-team stats (shots, possession, fouls, corners, xG, passes...).
/** Per-team statistics (shots, possession, fouls, corners, xG, passes…). */
export async function getStatistics(fixtureId: number, ttlMs: number): Promise<any[]> {
  const json = await fetchAPI(`/fixtures/statistics?fixture=${fixtureId}`, ttlMs);
  return json?.response ?? [];
}

// normalize(): lowercase letters only, for fuzzy name comparison.
const normalize = (s: string) => (s ?? "").toLowerCase().replace(/[^a-z]/g, "");

// matchFixtureToApiFootball: find the API-Football fixture id of a TxLINE match by team names on a
// given date.
/**
 * Find the API-Football fixture id for a TxLINE match by fuzzy team-name match
 * on a given date. Free-plan-safe: the daily list is cached.
 */
export async function matchFixtureToApiFootball(
  dateIso: string,
  homeName: string,
  awayName: string,
): Promise<number | null> {
  // Get that date's fixtures (cached).
  const daily = await getDailyFixtures(dateIso);
  // Nothing -> no match.
  if (!daily || daily.length === 0) return null;

  // Normalised target names.
  const hNorm = normalize(homeName);
  const aNorm = normalize(awayName);
  // Scan the day's fixtures.
  for (const match of daily) {
    // Normalised names of this fixture's teams.
    const fHome = normalize(match.teams?.home?.name ?? "");
    const fAway = normalize(match.teams?.away?.name ?? "");
    // Fuzzy test: one name contains the other (non-empty).
    const homeOk = fHome && (fHome.includes(hNorm) || hNorm.includes(fHome));
    const awayOk = fAway && (fAway.includes(aNorm) || aNorm.includes(fAway));
    // Both teams match -> return the fixture id.
    if (homeOk && awayOk) return match.fixture.id;
  }
  return null;
}

// ApiFootballDetail: raw events, statistics and lineups plus the API's fixture id.
export interface ApiFootballDetail {
  apiId: number;
  events: any[];
  statistics: any[];
  lineups: any[];
}

// getApiFootballDetail: resolve + fetch everything for one fixture.
/**
 * Resolve + fetch the full rich detail for a TxLINE fixture from API-Football.
 * Returns null when the fixture can't be matched (e.g. an out-of-window date the
 * Free plan can't read). Tries the kickoff date and ±1 day to absorb any
 * timezone/date skew between the two providers.
 */
export async function getApiFootballDetail(
  dateIso: string,
  homeName: string,
  awayName: string,
  opts: { live: boolean },
): Promise<ApiFootballDetail | null> {
  // No key -> nothing to do.
  if (!API_KEY) return null;

  // Parse the kickoff date (midnight UTC).
  const base = new Date(`${dateIso}T00:00:00Z`);
  // Candidate dates: same day, the day before, the day after (timezone skew).
  const candidates = [0, -1, 1].map((d) => {
    // Copy the date and shift it.
    const dt = new Date(base);
    dt.setUTCDate(dt.getUTCDate() + d);
    // Format as YYYY-MM-DD.
    return dt.toISOString().split("T")[0];
  });

  // apiId = API-Football's fixture id.
  let apiId: number | null = null;
  // Try each candidate date until one matches.
  for (const date of candidates) {
    apiId = await matchFixtureToApiFootball(date, homeName, awayName);
    if (apiId) break;
  }
  // Not found (e.g. outside the Free plan window) -> null.
  if (!apiId) return null;

  // Choose the TTL: short for live matches, long for finished.
  const ttl = opts.live ? TTL_LIVE : TTL_FINISHED;
  // Fetch events, statistics and lineups IN PARALLEL (Promise.all).
  const [events, statistics, lineups] = await Promise.all([
    getEvents(apiId, ttl),
    getStatistics(apiId, ttl),
    getLineups(apiId, TTL_LINEUPS),
  ]);
  // Return the raw detail for the caller (live.ts) to shape.
  return { apiId, events, statistics, lineups };
}
