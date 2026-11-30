// =====================================================================================
// FILE: src/lib/txline/live.ts  -  THE LIVE TxLINE DATA CLIENT (server-side only, ~1,000 lines)
// =====================================================================================
// KEYWORDS: TxLINE (TxODDS) REST API, guest JWT + X-Api-Token headers, single-flight request, 401
// retry, in-memory TTL caches,
//           mapping RAW feed shapes -> our Fixture / MatchEvent types, deriving status + minute
// from the score EVENT STREAM,
//           monotonic minute, running-max goal counting, de-margined odds (percent -> decimal),
// Merkle-root validation, fallbacks.
// BIG PICTURE: the browser never talks to TxLINE. Next.js route handlers (/api/fixtures,
// /api/fixtures/[id]) call getTxLineClient()
// (src/lib/txline/index.ts). With TXLINE_API_TOKEN set that is THIS class; otherwise it is the
// offline mock (mock.ts), so the app always runs.
// FLOW: guestJwt() -> apiGet(path) -> raw JSON (RawFixture / RawOdds / RawScore) -> map* functions
// -> Fixture objects -> cached -> JSON to the page.
// WHY SERVER-ONLY: the API token must never reach the browser; the `server-only` import makes the
// build fail if a client file imports this.
// `server-only` = compile-time guard: importing this file from a Client Component is a build error,
// so the API token cannot leak to the browser.
import "server-only";
// Our domain types (Fixture, MatchEvent, Odds ...) and the TxLineClient interface this class
// implements.
import type { Fixture, FeedEvent, LineupPlayer, LiveDetail, MatchEvent, MatchResult, MatchStatus, Odds, TxLineClient } from "./types";
// Maps a team name from the feed to a country code / ISO code for flags.
import { resolveCountry } from "./countries";
// Extra match detail (lineups, stats) from the API-Football provider - a secondary source.
import { getApiFootballDetail, type ApiFootballDetail } from "../api-football";
// ESPN public data - another secondary source used to enrich details.
import { getEspnDetail } from "../espn";
// Tiny deterministic helpers (FNV-1a hash and seeded random) used when a value has to be filled in
// stably.
import { fnv1a, seededRandom } from "../utils";

/**
 * Live TxLINE provider (server-side only).
 *
 * Real data flow (github.com/txodds/tx-on-chain + hosted quickstart):
 *   POST /auth/guest/start                                  -> short-lived JWT
 *   GET  /api/fixtures/snapshot?competitionId=&startEpochDay -> fixtures (windowed)
 *   GET  /api/odds/snapshot/{id}                            -> de-margined 1X2 (+%)
 *   GET  /api/scores/snapshot/{id}                          -> event stream (goals,
 *                                                             kickoff/finalised, clock)
 *   GET  /api/fixtures/validation?fixtureId={id}            -> Merkle root (on-chain proof)
 * All data requests send Authorization: Bearer <jwt> + X-Api-Token: <token>.
 *
 * Status is derived from score **Actions** (kickoff / halftime_finalised /
 * game_finalised) + the match Clock — the GameState field is unreliable. The
 * scoreline comes from `Score.ParticipantN.Total.Goals`.
 */

// Configuration from environment variables with defaults: TXLINE_HOST is the API base URL,
// TXLINE_API_TOKEN is the secret API key.
const HOST = process.env.TXLINE_HOST ?? "https://txline-dev.txodds.com";
const API_TOKEN = process.env.TXLINE_API_TOKEN ?? "";
// Competition ids to load: 72 = World Cup, 430 = International Friendlies (keeps the lanes
// populated after the tournament).
// 72 = World Cup, 430 = International Friendlies. Friendlies keep the Upcoming
// (and, once they kick off, Live) lanes populated after the tournament ends —
// they're real TxLINE fixtures with on-chain validation like any other.
// Comma-separated env var -> array of trimmed strings.
const COMPETITIONS = (process.env.TXLINE_COMPETITIONS ?? "72,430").split(",").map((s) => s.trim());
// Solana cluster label shown in explorer links (devnet by default).
const CLUSTER = (process.env.SOLANA_CLUSTER ?? "devnet") as "devnet" | "testnet" | "mainnet-beta";
// Devnet TxLINE program id — where the data Merkle roots are published on-chain.
// Id of TxLINE's on-chain program (devnet) where the data Merkle roots are published; used to build
// the 'verified on-chain' proof.
const PROGRAM_ID = "6pW64gN1s2uqjHkn1unFeEjAwJkPGHoppGvS715wyP2J";
// CACHE TTLs: live data is reused for 2.5 s, rarely-changing data for 20 s, so many viewers do not
// hammer the upstream API.
const LIVE_CACHE_TTL = 2_500;
const STATIC_CACHE_TTL = 20_000;

// ---- AUTH: TxLINE needs a short-lived guest JWT (from /auth/guest/start) PLUS the static X-Api-
// Token on every request ----
/* ------------------------------ auth ------------------------------ */

// Module-level (per server process) cache of the JWT and when it was fetched.
let jwt = "";
let jwtAt = 0;
// In-flight promise used for SINGLE-FLIGHT: concurrent callers share one pending auth request.
let jwtInflight: Promise<string> | null = null;

// Returns a valid JWT. `force` skips the cache (used after a 401).
async function guestJwt(force = false): Promise<string> {
  // Reuse the cached token for up to 10 minutes.
  if (!force && jwt && Date.now() - jwtAt < 10 * 60_000) return jwt;
  // SINGLE-FLIGHT (a.k.a. request coalescing / de-duplication): on a cold start ~10 requests need a
  // token at once;
  // Single-flight: on a cold start the day fan-out calls this ~10× at once;
  // share one /auth/guest/start request instead of stampeding the endpoint.
  // if one is already being fetched, return THAT promise instead of starting another (avoids a
  // thundering herd on the auth endpoint).
  if (!force && jwtInflight) return jwtInflight;
  // Start the one real auth request inside an async IIFE and store its promise.
  jwtInflight = (async () => {
    // POST with cache: 'no-store' so Next.js never caches the token response.
    const res = await fetch(`${HOST}/auth/guest/start`, { method: "POST", cache: "no-store" });
    if (!res.ok) throw new Error(`guest/start ${res.status}`);
    // Parse { token } from the JSON, store it and the timestamp.
    jwt = ((await res.json()) as { token: string }).token;
    jwtAt = Date.now();
    return jwt;
  })();
  // Wait for the shared promise...
  try {
    return await jwtInflight;
  // ...and ALWAYS clear the in-flight marker (finally), success or failure, so the next call can
  // retry.
  } finally {
    jwtInflight = null;
  }
}

// apiGet<T>: authenticated GET with one automatic re-auth retry. Generic <T> types the returned
// JSON.
async function apiGet<T>(path: string): Promise<T> {
  // `call` builds and sends one request; it is a closure so we can call it twice.
  const call = async () => {
    const token = await guestJwt();
    // Two headers: the guest JWT as a Bearer token, and the secret API token.
    return fetch(`${HOST}${path}`, {
      headers: { Authorization: `Bearer ${token}`, "X-Api-Token": API_TOKEN },
      // cache: 'no-store' - always hit the upstream (we do our own short TTL caching).
      cache: "no-store",
    });
  };
  let res = await call();
  // 401 = the JWT expired: fetch a new token (force = true) and retry the request ONCE.
  if (res.status === 401) {
    await guestJwt(true);
    res = await call();
  }
  // Any other non-2xx -> throw, so the caller can fall back (many callers catch and use defaults).
  if (!res.ok) throw new Error(`${path} -> ${res.status}`);
  return (await res.json()) as T;
}

// ---- RAW SHAPES: TypeScript interfaces describing the JSON TxLINE returns (PascalCase field names
// are the API's) ----
/* ------------------------------ raw shapes ------------------------------ */

// A fixture: id, competition, start time (epoch), the two participants and which one is home.
interface RawFixture {
  FixtureId: number;
  Competition: string;
  StartTime: number;
  // Raw fixture fields from TxLINE: the two participants (names + ids). TxLINE says 'participant
  // 1/2', NOT home/away - Participant1IsHome tells which one is the home side.
  Participant1: string;
  Participant2: string;
  Participant1Id: number;
  Participant2Id: number;
  Participant1IsHome: boolean;
}

// An odds snapshot: Pct = three percentages [home, draw, away] (already de-margined), SuperOddsType
// = market name.
interface RawOdds {
  Ts: number;
  InRunning?: boolean;
  Pct?: string[];
  // SuperOddsType: which market/odds type this snapshot is.
  SuperOddsType?: string;
}

// Stat counters TxLINE tracks per participant.
interface PartTotals {
  Goals?: number;
  Corners?: number;
  YellowCards?: number;
  // RedCards counter.
  RedCards?: number;
}
// Score per participant by period (first half, half-time, second half) and the running Total.
/** Per-participant score with the real half-by-half breakdown TxLINE provides. */
interface PartScore {
  H1?: PartTotals;
  HT?: PartTotals;
  // H2 = second-half counters; Total = running totals for the whole match.
  H2?: PartTotals;
  Total?: PartTotals;
}
// Lineups as TxLINE sends them (roster numbers + position ids).
interface RawTeamLineup {
  normativeId?: number;
  lineups?: { rosterNumber?: string; positionId?: number; starter?: boolean }[];
}
// One score-stream EVENT: an Action (kickoff, goal ..., halftime_finalised, game_finalised), the
// match Clock and the cumulative Score.
interface RawScore {
  Ts: number;
  Action?: string;
  Participant?: number; // 1 or 2
  // Clock: is the match clock running + elapsed seconds (used to derive the displayed minute).
  Clock?: { Running: boolean; Seconds: number };
  // Score object per participant (totals and half breakdown).
  Score?: { Participant1?: PartScore; Participant2?: PartScore };
  // Data: free-form payload for the action (e.g. Outcome of a shot, FreeKickType).
  Data?: Record<string, unknown>;
  // Lineups: sent on the first event that carries them.
  Lineups?: RawTeamLineup[];
}

// Validation payload: Merkle sub-tree root + proofs, which let anyone check the data against the
// on-chain root.
interface RawValidation {
  summary?: {
    updateSubTreeRoot?: number[];
    updateStats?: { maxTimestamp?: number };
  // summary: the sub-tree root this data was published under, plus update statistics such as
  // maxTimestamp (the newest timestamp covered).
  };
  // Merkle proofs (arrays of hash nodes). The length of the main proof is the 'proof depth' shown
  // in the verify badge.
  mainTreeProof?: unknown[];
  subTreeProof?: unknown[];
}

// ---- MAPPING: raw API shapes -> our own types ----
/* ------------------------------ mapping ------------------------------ */

// team(): builds our team object from the feed's name + id (country code and iso come from
// resolveCountry).
function team(name: string, id: number) {
  const c = resolveCountry(name);
  return { id: String(id), name, code: c.code, flag: "", iso: c.iso };
}

// mapOdds: pick the 1X2 market snapshot and convert percentages to DECIMAL ODDS.
function mapOdds(raw: RawOdds[] | null, updatedAt: string): { odds: Odds; inRunning: boolean } {
  const snap =
    // Prefer the '1X2_PARTICIPANT_RESULT' entry with exactly 3 percentages; otherwise fall back to
    // the first entry.
    raw?.find((o) => o.SuperOddsType === "1X2_PARTICIPANT_RESULT" && o.Pct?.length === 3) ?? raw?.[0];
  // Strings -> numbers.
  const pct = snap?.Pct?.map(Number);
  // If the data is missing or malformed...
  if (!pct || pct.length !== 3 || pct.some((p) => !p)) {
    // ...return placeholder odds (2.50 / 3.20 / 2.80). NOTE: these are made-up defaults, not market
    // data.
    return { odds: { home: 2.5, draw: 3.2, away: 2.8, updatedAt }, inRunning: false };
  }
  // decimal odds = 100 / probability%, rounded to 2 dp (e.g. 50% -> 2.00). `+(...)` converts the
  // toFixed string back to a number.
  const dec = (p: number) => +(100 / p).toFixed(2);
  return {
    odds: { home: dec(pct[0]), draw: dec(pct[1]), away: dec(pct[2]), updatedAt },
    // InRunning = the market is in-play (live) rather than pre-match.
    inRunning: Boolean(snap?.InRunning),
  };
}

// mapOddsHistory: converts the odds TIME SERIES into win-probability points for the momentum / win-
// probability chart.
/** Real win-probability history from the odds time-series (normalised %). */
function mapOddsHistory(raw: RawOdds[] | null): { t: number; home: number; draw: number; away: number }[] {
  // Keep only entries that have 3 percentages.
  const pts = (raw ?? [])
    .filter((o) => o.Pct?.length === 3)
    .map((o) => {
      // Normalise so the three numbers sum to 100 (guards against rounding).
      const p = o.Pct!.map(Number);
      // `|| 1` avoids dividing by zero.
      const total = p[0] + p[1] + p[2] || 1;
      return {
        t: o.Ts,
        home: +((p[0] / total) * 100).toFixed(1),
        // Percentages are normalised by their sum (p[i] / total * 100, 1 decimal; the leading +
        // converts the toFixed string back to a number)...
        draw: +((p[1] / total) * 100).toFixed(1),
        // ...so home + draw + away is ~100 (TxLINE's Pct values are already de-margined).
        away: +((p[2] / total) * 100).toFixed(1),
      };
    })
    // Oldest -> newest.
    .sort((a, b) => a.t - b.t);
  // De-dupe: drop a point when it is identical to the previous one, to keep the chart line clean.
  // De-dupe identical consecutive points to keep the line clean.
  return pts.filter((p, i) => i === 0 || p.home !== pts[i - 1].home || p.away !== pts[i - 1].away);
}

// mapLiveStats: cumulative corners / cards / goals per team.
/**
 * Real cumulative secondary stats (corners, cards) from Score.Total.
 *
 * These counters only ever increase, but any single snapshot may carry a
 * partial Total (e.g. `game_finalised` reports only Goals, so the last event
 * has Corners undefined). Taking the per-field **max** across the whole stream
 * yields the true cumulative figure regardless of which event last carried it.
 */
// WHY MAX: counters only go up, but a single snapshot can carry a partial Total (game_finalised
// only has Goals), so taking the per-field MAX across the whole stream gives the true total.
function mapLiveStats(scores: RawScore[] | null): { p1: PartTotals; p2: PartTotals } {
  // maxOf: loop over all events and keep the largest value seen for one stat of one team.
  const maxOf = (part: 1 | 2, pick: (t: PartTotals) => number | undefined) => {
    let m = 0;
    for (const s of scores ?? []) {
      const t = part === 1 ? s.Score?.Participant1?.Total : s.Score?.Participant2?.Total;
      // Keep the MAXIMUM seen for this counter. WHY max and not 'last value'?  A: counters (goals,
      // corners, cards) never go down; events can arrive duplicated or out of order, so the max is
      // the robust answer.
      const v = t ? pick(t) : undefined;
      if (typeof v === "number" && v > m) m = v;
    }
    return m;
  };
  // Build the four counters for one participant.
  const totals = (part: 1 | 2): PartTotals => ({
    Goals: maxOf(part, (t) => t.Goals),
    Corners: maxOf(part, (t) => t.Corners),
    YellowCards: maxOf(part, (t) => t.YellowCards),
    // Same max rule for the red-card counter.
    RedCards: maxOf(part, (t) => t.RedCards),
  });
  // Participant 1 and participant 2.
  return { p1: totals(1), p2: totals(2) };
}

// NO-SHOW RULE: a fixture with no kickoff event 3 hours after its scheduled start is treated as
// postponed (so it leaves the Upcoming lane).
// A fixture with no kickoff this long after its scheduled start never happened
// in the feed — call it postponed so it doesn't linger in the Upcoming lane.
// 3 hours in ms.
const NO_SHOW_GRACE_MS = 3 * 3600_000;

// mapStatus: derive status + minute from the EVENT STREAM (the feed's GameState field is
// unreliable, so we do not use it).
/** Derive status + minute from the score event stream. */
function mapStatus(scores: RawScore[] | null, startTime: number): { status: MatchStatus; minute: number | null } {
  // Past the grace period without starting?
  const noShow = startTime < Date.now() - NO_SHOW_GRACE_MS;
  // No events at all yet -> scheduled, or postponed if it is a no-show.
  if (!scores || scores.length === 0) {
    return { status: noShow ? "postponed" : "scheduled", minute: null };
  }
  // Set of every Action name seen so far.
  const actions = new Set(scores.map((s) => s.Action));
  // The most recent event that has a Clock (search from the end).
  const clock = [...scores].reverse().find((s) => s.Clock)?.Clock;

  // game_finalised -> FINISHED (minute fixed at 90).
  if (actions.has("game_finalised")) return { status: "finished", minute: 90 };

  // A kickoff event exists -> the match is in play...
  if (actions.has("kickoff")) {
    // clock seconds elapsed (0 if no clock)...
    const secs = clock?.Seconds ?? 0;
    // ...and whether the clock is running.
    const running = clock?.Running ?? false;
    // HALFTIME = clock stopped + halftime_finalised seen + still within 46 min (2760 s).
    if (!running && actions.has("halftime_finalised") && secs <= 2760) {
      return { status: "halftime", minute: 45 };
    }
    // Otherwise LIVE: minute = floor(seconds / 60) + 1, clamped to 1..90.
    return { status: "live", minute: Math.max(1, Math.min(90, Math.floor(secs / 60) + 1)) };
  }
  // Nothing recognisable -> scheduled / postponed.
  return { status: noShow ? "postponed" : "scheduled", minute: null };
}

// resolveMinutes: assign a match MINUTE to every event.
/**
 * Convert each score-stream event to a match minute.
 *
 * The TxLINE clock is unreliable at the edges: `halftime_finalised` and
 * `game_finalised` carry no clock, `clock_adjustment` resets it to 0, and a
 // Problem: the feed's clock is unreliable at the edges. Fix: a MONOTONIC carry-forward minute
 // (never goes backwards) with fixed anchors: kickoff = 0, half-time = 45, full-time = 90.
 * thinned feed can momentarily drop it. We derive a **monotonic, carry-forward**
 * minute — the shown time never jumps backwards — and anchor the phase markers
 * (kickoff = 0, half-time = 45, full-time = 90). Returns minutes aligned to the
 * input order.
 */
// Returns an array of minutes aligned with the input order.
function resolveMinutes(sorted: RawScore[]): number[] {
  // Highest clock value seen so far (the carry-forward value).
  let maxSecs = 0;
  // Has half-time passed? Needed to tell the opening kickoff from the second-half restart.
  let sawHalftime = false;
  return sorted.map((s) => {
    const act = (s.Action ?? "").toLowerCase();
    const secs = s.Clock?.Seconds;
    // Only update the max with a real positive clock value.
    if (typeof secs === "number" && secs > 0) maxSecs = Math.max(maxSecs, secs);
    // half-time marker -> minute 45.
    if (act === "halftime_finalised") {
      sawHalftime = true;
      return 45;
    }
    // full-time marker -> minute 90.
    if (act === "game_finalised") return 90;
    // Opening kickoff only (clock still ~0); restart kickoffs get a real minute.
    // The opening kickoff (clock about 0, before half-time) is minute 0.
    if (act === "kickoff" && !sawHalftime && (secs ?? 0) < 60) return 0;
    // Use this event's own clock if present, else carry forward the max.
    const eff = typeof secs === "number" && secs > 0 ? secs : maxSecs;
    // Convert seconds to a minute and clamp to 1..90.
    return Math.max(1, Math.min(90, Math.floor(eff / 60) + 1));
  });
}

// finalGoals: the authoritative final goals for a team = the LAST event that carries a Goals value
// (scan from the end).
/** Authoritative final goal total for a participant (last event that carries it). */
function finalGoals(list: RawScore[], part: 1 | 2): number | undefined {
  for (let i = list.length - 1; i >= 0; i--) {
    const g = part === 1 ? list[i].Score?.Participant1?.Total?.Goals : list[i].Score?.Participant2?.Total?.Goals;
    // Walk from the newest event to the oldest and return the first numeric goal total = the latest
    // known score.
    if (typeof g === "number") return g;
  }
  return undefined;
}

// mapScore: rebuilds the running score and a GOAL TIMELINE from the event stream.
/**
 * Running goals (P1/P2) + reconstructed goal timeline.
 *
 // Why it is tricky: intermediate snapshots carry provisional / noisy totals (VAR scratch values,
 // discarded actions) that dip or swap sides.
 * Intermediate snapshots carry provisional/noisy totals that dip and even swap
 * sides (VAR scratch values, `action_discarded`, thinned feed). Goals only ever
 * increase, so we accept a new total only when it exceeds the running max and
 // Rule: goals only increase, so accept a new total ONLY when it is higher than the running max,
 // and log the difference as goals at that event's minute.
 * log the delta as goals at that event's real minute. We then reconcile to the
 * authoritative final score so the timeline count always matches the scoreboard.
 * Teams here are Participant1=home; `buildFixture` flips to real home/away.
 */
// mapScore: input = raw score events; output = goals of participant 1 and 2 plus a goal timeline.
function mapScore(scores: RawScore[] | null): { p1: number; p2: number; events: MatchEvent[] } {
  // Copy + sort by timestamp (never mutate the input).
  const list = [...(scores ?? [])].sort((a, b) => (a.Ts ?? 0) - (b.Ts ?? 0));
  // A minute for every event.
  const minutes = resolveMinutes(list);
  // Running goals for participant 1 and 2.
  let p1 = 0;
  let p2 = 0;
  let lastMinute = 1;
  const events: MatchEvent[] = [];

  // Walk through the events in time order.
  list.forEach((s, i) => {
    const minute = minutes[i];
    if (minute > 0) lastMinute = minute;
    const g1 = s.Score?.Participant1?.Total?.Goals;
    // Goal total of participant 2 in this event.
    const g2 = s.Score?.Participant2?.Total?.Goals;
    // New higher total for participant 1? Then emit one 'goal' event per new goal (team: home)...
    if (typeof g1 === "number" && g1 > p1) {
      for (let k = p1; k < g1; k++) events.push({ minute, type: "goal", team: "home" });
      p1 = g1;
    }
    // ...same for participant 2 (team: away).
    if (typeof g2 === "number" && g2 > p2) {
      for (let k = p2; k < g2; k++) events.push({ minute, type: "goal", team: "away" });
      p2 = g2;
    }
  });

  // RECONCILE: finally align with the authoritative final score so the timeline marker count always
  // equals the scoreboard.
  // Reconcile to the authoritative final so markers == scoreboard even when the
  // thinned feed hid or over-counted a goal.
  // reconcile(): force our running total to equal the authoritative final total for one team.
  const reconcile = (team: "home" | "away", target: number | undefined, current: number) => {
    // Nothing to fix when there is no authoritative value or the numbers already agree.
    if (target == null || target === current) return current;
    // We have FEWER goals than the final score says (the thinned feed dropped some)...
    if (target > current) {
      // Missed goals (dropped by feed thinning): add at the last known minute.
      // ...so add the missing goal events at the last known minute.
      for (let k = current; k < target; k++) events.push({ minute: lastMinute, type: "goal", team });
    // We have MORE goals than the final score (a transient spike was counted)...
    } else {
      // Over-counted (transient spike): drop the most-recent extras.
      // ...remove the most recent extra goal events for that team (scan backwards, splice out).
      let remove = current - target;
      for (let i = events.length - 1; i >= 0 && remove > 0; i--) {
        if (events[i].type === "goal" && events[i].team === team) {
          events.splice(i, 1);
          // Remove goals from the END of the timeline (the most recent ones) until the count
          // matches the authoritative total; `remove--` counts what is left to remove.
          remove--;
        }
      }
    }
    return target;
  // Return the reconciled goal count.
  };
  // Apply to home (participant 1) and away (participant 2).
  p1 = reconcile("home", finalGoals(list, 1), p1);
  p2 = reconcile("away", finalGoals(list, 2), p2);

  // Final timeline: sorted by minute. Returns running goals + the goal events.
  events.sort((a, b) => a.minute - b.minute);
  return { p1, p2, events };
}

// mapLiveDetail: decodes the WHOLE event stream into the rich LiveDetail (shots, free kicks, reds,
// subs, possession, danger, lineups, meta).
/** Decode the full live event stream into the rich LiveDetail (real data). */
function mapLiveDetail(
  scores: RawScore[] | null,
  p1Home: boolean,
  // mapLiveStats(scores, p1Home, proofDepth) -> LiveDetail built from the raw TxLINE action stream
  // (shots, corners, cards, possession proxy, lineups).
  proofDepth: number | undefined,
): import("./types").LiveDetail | undefined {
  // No events at all -> nothing to show.
  if (!scores || scores.length === 0) return undefined;

  // sideOf: TxLINE says 'participant 1 or 2'; our UI wants 'home' or 'away'. p1Home tells which
  // participant is the home team.
  // Which side is a Participant (1|2) on?
  const sideOf = (part?: number): "home" | "away" | undefined =>
    part == null ? undefined : (part === 1) === p1Home ? "home" : "away";

  // ACTION_KIND: lookup table from the feed's Action names to our feed icon kinds (goal, shot,
  // corner, yellow, red, sub, ...).
  const ACTION_KIND: Record<string, import("./types").FeedKind> = {
    goal: "goal",
    shot: "shot",
    corner: "corner",
    // ACTION_KIND: raw TxLINE action name -> the FeedKind the UI draws (icon + label). Unlisted
    // actions (like possession) never become feed rows.
    yellow_card: "yellow",
    red_card: "red",
    substitution: "sub",
    free_kick: "freekick",
    penalty: "penalty",
    penalty_outcome: "penalty",
    var: "var",
    var_end: "var",
    injury: "injury",
    kickoff: "kickoff",
    halftime_finalised: "halftime",
    game_finalised: "fulltime",
  };

  // Sort events by timestamp, then compute a minute per event.
  const sortedScores = [...(scores ?? [])].sort((a, b) => (a.Ts ?? 0) - (b.Ts ?? 0));
  const minutes = resolveMinutes(sortedScores);

  // Accumulators: timeline events and per-side counters (shots, shots on target, free kicks, red
  // cards).
  const events: import("./types").FeedEvent[] = [];
  let shotHome = 0,
    shotAway = 0,
    onTHome = 0,
    // Running counters: on-target shots, free kicks, red cards (per side).
    onTAway = 0,
    fkHome = 0,
    fkAway = 0,
    redHome = 0,
    redAway = 0;
  // Substitutions list.
  const subs: import("./types").LiveDetail["subs"] = [];
  // Which shot outcomes count as ON TARGET.
  const onTargetOutcomes = new Set(["Goal", "Saved", "GoalDisallowed"]);

  // POSSESSION / DANGER: TxLINE sends a THINNED sample of possession events. We COUNT events per
  // side over the whole stream.
  // Possession/danger from real TxLINE possession events. The feed is a thinned
  // sample and often one-sided within a single snapshot, so we **count** events
  // per side over the whole (accumulated) stream rather than time-weighting a
  // sparse window — then fall back to a shots/corners/goals proxy when the
  // sample is too thin to be trustworthy (never 0/100).
  // Counters for possession events and for 'danger/attack' possession events, per side.
  let posHomeN = 0,
    posAwayN = 0,
    dangerHomeN = 0,
    dangerAwayN = 0;

  // Action-name tests: possession events end in 'possession'; danger events contain 'danger' or
  // 'attack'.
  const isPossession = (a: string) => a === "possession" || a.endsWith("_possession") || a.endsWith("-possession");
  const isDanger = (a: string) => a.includes("danger") || a.includes("attack");

  // MAIN LOOP over every event in time order.
  for (let i = 0; i < sortedScores.length; i++) {
    const s = sortedScores[i];
    const rawAct = s.Action ?? "";
    const act = rawAct.toLowerCase();
    // Which side did this event happen to, and at which minute (precomputed array `minutes`)?
    const side = sideOf(s.Participant);
    const min = minutes[i];

    // Possession event -> bump that side's counters (and the danger counters if it is a danger
    // event), then move on (no feed row).
    if (isPossession(act)) {
      if (side === "home") posHomeN++;
      else if (side === "away") posAwayN++;
      if (isDanger(act)) {
        // A 'danger' possession event also counts toward that side's danger share.
        if (side === "home") dangerHomeN++;
        else if (side === "away") dangerAwayN++;
      }
      // Possession events only feed counters, not the feed -> skip to the next event.
      continue;
    }
    // Shot -> count it for the side, count it on-target if the outcome says so, and add a feed row.
    if (act === "shot") {
      const outcome = (s.Data?.Outcome as string) ?? "";
      const onT = onTargetOutcomes.has(outcome);
      if (side === "home") { shotHome++; if (onT) onTHome++; }
      // Away shot (and on-target) count.
      else if (side === "away") { shotAway++; if (onT) onTAway++; }
      // Add a feed row for the shot with its outcome text (Goal / Saved / Off target...).
      events.push({ minute: min, kind: "shot", team: side, detail: outcome });
      continue;
    }
    // Free kick -> count only (no feed row).
    if (act === "free_kick") {
      if (side === "home") fkHome++;
      else if (side === "away") fkAway++;
      // Free kicks are only counted, no feed row.
      continue;
    }
    // Red card -> count it, and it ALSO falls through to become a feed row below.
    if (act === "red_card") {
      if (side === "home") redHome++;
      else if (side === "away") redAway++;
    }
    // Substitution -> store minute, side and the ids of the player in / out.
    if (act === "substitution") {
      subs.push({
        minute: min,
        team: side ?? "home",
        // Player ids coming on / going off (kept for the subs list).
        inId: Number(s.Data?.PlayerInId ?? 0),
        outId: Number(s.Data?.PlayerOutId ?? 0),
      });
    }

    // Look up the feed icon kind for this action and push a feed row (except shots, already
    // handled).
    const kind = ACTION_KIND[act];
    if (kind && kind !== "shot") {
      // Restart kickoffs after goals and the 2nd half are dropped; only the opening whistle is
      // shown.
      // Drop restart kickoffs (after every goal / 2nd-half) — only the opening
      // whistle is a meaningful feed marker.
      if (kind === "kickoff" && min > 3) continue;
      // Optional detail text for some kinds (free-kick type, injury outcome).
      const detail =
        act === "free_kick"
          ? (s.Data?.FreeKickType as string)
          : act === "injury"
            // Feed detail text: free-kick type, injury outcome, or other action-specific text; the
            // kick-off row is always placed at minute 0.
            ? (s.Data?.Outcome as string)
            : undefined;
      events.push({ minute: kind === "kickoff" ? 0 : min, kind, team: side, detail });
    }
  }

  // Cumulative goals/corners per team (per-field max, same idea as mapLiveStats) used by the
  // fallback proxy.
  // Cumulative goals/corners for the possession proxy (per-field max, robust).
  const maxTotal = (part: 1 | 2, pick: (t: PartTotals) => number | undefined) => {
    let m = 0;
    for (const s of sortedScores) {
      // maxTotal: per-participant max of a cumulative counter (same idea as maxOf above).
      const t = part === 1 ? s.Score?.Participant1?.Total : s.Score?.Participant2?.Total;
      const v = t ? pick(t) : undefined;
      if (typeof v === "number" && v > m) m = v;
    }
    return m;
  };
  // Map participant 1/2 to home/away using p1Home.
  const homeGoals = maxTotal(p1Home ? 1 : 2, (t) => t.Goals);
  const awayGoals = maxTotal(p1Home ? 2 : 1, (t) => t.Goals);
  const homeCorners = maxTotal(p1Home ? 1 : 2, (t) => t.Corners);
  const awayCorners = maxTotal(p1Home ? 2 : 1, (t) => t.Corners);

  // clamp(): force a value into [lo, hi] and round it.
  const clamp = (n: number, lo: number, hi: number) => Math.round(Math.max(lo, Math.min(hi, n)));

  // POSSESSION: use REAL event counts when the sample is big enough (>= 6) and two-sided...
  // Possession: use real event counts when the sample is two-sided and big
  // enough; otherwise derive a believable split from attacking output.
  const posTotalN = posHomeN + posAwayN;
  let possessionHome: number;
  // ...clamped to 5..95 so it is never 0/100.
  if (posTotalN >= 6 && posHomeN > 0 && posAwayN > 0) {
    possessionHome = clamp((posHomeN / posTotalN) * 100, 5, 95);
  // ...otherwise fall back to an ESTIMATE from attacking output (shots, on-target, corners, goals).
  // NOTE: this is a derived proxy, not measured possession.
  } else {
    const homeInf = shotHome * 2 + onTHome * 1.5 + homeCorners * 1.2 + homeGoals * 2 + 8;
    const awayInf = shotAway * 2 + onTAway * 1.5 + awayCorners * 1.2 + awayGoals * 2 + 8;
    // Share of 'influence', clamped to 32..68%.
    possessionHome = clamp((homeInf / (homeInf + awayInf)) * 100, 32, 68);
  }
  // Away = the remainder so the two always add to 100.
  const possessionAway = 100 - possessionHome;

  // DANGER share: real counts when there are >= 4 two-sided events, else a proxy from shots on
  // target + goals (clamped 20..80).
  // Danger share: real counts when available, else from shots on target + goals.
  const dangerTotalN = dangerHomeN + dangerAwayN;
  let dangerHome: number;
  if (dangerTotalN >= 4 && dangerHomeN > 0 && dangerAwayN > 0) {
    // Danger share: if there are enough danger events on both sides use their ratio (kept between
    // 5% and 95%)...
    dangerHome = clamp((dangerHomeN / dangerTotalN) * 100, 5, 95);
  } else {
    // ...otherwise estimate it from shots on target + goals (+0.3 smoothing so 0/0 is fine), kept
    // between 20% and 80%.
    const h = onTHome + homeGoals + 0.3;
    const a = onTAway + awayGoals + 0.3;
    dangerHome = clamp((h / (h + a)) * 100, 20, 80);
  }

  // LINEUPS: real shirt numbers + position ids; take the starters from the FIRST event that has two
  // lineups.
  // lineups (real shirt numbers + positions) — starters from the first payload.
  const firstLuEvent = sortedScores.find((s) => s.Lineups && s.Lineups.length >= 2);
  let lineup: import("./types").LiveDetail["lineup"];
  if (firstLuEvent?.Lineups && firstLuEvent.Lineups.length >= 2) {
    // Keep starters only and map to { number, positionId, starter }.
    const toPlayers = (t: RawTeamLineup) =>
      (t.lineups ?? [])
        .filter((p) => p.starter)
        .map((p) => ({ number: Number(p.rosterNumber ?? 0), positionId: p.positionId ?? 0, starter: true }));
    // Starters of each team's lineup (shirt numbers + position ids).
    const l1 = toPlayers(firstLuEvent.Lineups[0]);
    const l2 = toPlayers(firstLuEvent.Lineups[1]);
    // Orient the two lineups to home/away using p1Home.
    if (l1.length && l2.length) {
      lineup = p1Home ? { home: l1, away: l2 } : { home: l2, away: l1 };
    }
  }

  // META: weather / pitch / venue values from the event stream (arrays are joined with ', ').
  // meta
  const metaVal = (a: string, key: string) => {
    const e = sortedScores.find((s) => s.Action === a);
    const v = e?.Data?.[key];
    // metaVal: weather / pitch / venue text from the matching action's Data (arrays joined with ',
    // ').
    return Array.isArray(v) ? v.join(", ") : (v as string | undefined);
  };

  // RETURN the assembled LiveDetail. possession, danger, shots, free kicks, reds, subs, lineup,
  // meta and where the data came from ('txline').
  return {
    events: events.sort((a, b) => a.minute - b.minute),
    possession: { home: possessionHome, away: possessionAway },
    danger: { home: dangerHome, away: 100 - dangerHome },
    // Assembled LiveDetail: shots, free kicks, subs, red cards, lineup, meta (weather/pitch/venue),
    // proof depth, source 'txline'.
    shots: { home: shotHome, away: shotAway, onTargetHome: onTHome, onTargetAway: onTAway },
    freeKicks: { home: fkHome, away: fkAway },
    subs,
    redCards: { home: redHome, away: redAway },
    lineup,
    meta: { weather: metaVal("weather", "Conditions"), pitch: metaVal("pitch", "Conditions"), venue: metaVal("venue", "Type") },
    proofDepth,
    source: "txline",
  };
}

// ---- VERIFICATION: the 'verified on-chain' badge. TxLINE publishes a Merkle root of its data on
// Solana; we fetch the root + proof sizes ----
/* ------------------------------ verification (real on-chain proof) ------------------------------ */

// Cache per fixture for 5 minutes (the proof does not change quickly).
const verifCache = new Map<string, { at: number; v: Fixture["verification"]; depth?: number }>();

async function fetchVerification(
  fixtureId: number,
// fetchVerification(fixtureId): ask TxLINE for the on-chain validation of this match's data (Merkle
// root + proof).
): Promise<{ v: Fixture["verification"]; depth?: number }> {
  // Cache key: the fixture id as a string.
  const key = String(fixtureId);
  // Look in the in-memory cache first (5-minute TTL).
  const cached = verifCache.get(key);
  // Fresh cache hit -> return immediately.
  if (cached && Date.now() - cached.at < 5 * 60_000) return { v: cached.v, depth: cached.depth };
  try {
    // GET /api/fixtures/validation?fixtureId=... (through apiGet, so it carries the JWT + token).
    const val = await apiGet<RawValidation>(`/api/fixtures/validation?fixtureId=${fixtureId}`);
    // The sub-tree Merkle root as an array of bytes.
    const rootBytes = val.summary?.updateSubTreeRoot;
    // proof depth = number of hashes in the main-tree proof + sub-tree proof (a rough 'how deep is
    // the proof' metric).
    const depth = (val.mainTreeProof?.length ?? 0) + (val.subTreeProof?.length ?? 0) || undefined;
    if (!rootBytes?.length) return { v: undefined, depth };
    // Convert the bytes to a 0x-prefixed hex string.
    const merkleRoot =
      "0x" + rootBytes.map((b) => b.toString(16).padStart(2, "0")).join("");
    const v: Fixture["verification"] = {
      // NOTE: `signature` holds the TxLINE PROGRAM id here (an account), not a transaction
      // signature; explorerUrl points to that program on Solana Explorer.
      signature: PROGRAM_ID, // interpreted as an account when explorerUrl is set
      merkleRoot,
      // publishedAt from the feed's max timestamp (ms) converted to seconds.
      publishedAt: Math.floor((val.summary?.updateStats?.maxTimestamp ?? Date.now()) / 1000),
      cluster: CLUSTER,
      // HONEST NOTE: we DISPLAY the root and link to the on-chain program; this function does not
      // itself recompute or verify the Merkle proof.
      explorerUrl: `https://explorer.solana.com/address/${PROGRAM_ID}?cluster=${CLUSTER}`,
      proofDepth: depth,
    };
    verifCache.set(key, { at: Date.now(), v, depth });
    // Return the verification object and the proof depth.
    return { v, depth };
  // Any failure -> no verification badge rather than breaking the page.
  } catch {
    return { v: undefined, depth: undefined };
  }
}

// ---- BUILD + CACHE: assemble Fixture objects, with short in-memory caches ----
/* ------------------------------ build + cache ------------------------------ */

// Server-process cache of the whole fixture list with its own TTL.
let cache: { at: number; fixtures: Fixture[]; ttl: number } | null = null;
// lastGood: if a later refresh fails, serve the previous good list so the board never goes blank
// mid-demo.
// Last successfully-loaded fixtures — served if a later refresh transiently
// fails, so the board never blanks mid-demo on a network blip.
let lastGood: Fixture[] | null = null;

// SCORE HISTORY: the scores endpoint returns only a thinned SLIDING WINDOW of events. Rebuilding
// from just the latest window would make a live match 'forget' goals. So every poll's events are
// MERGED into a per-fixture log; the picture only ever grows.
/**
 * Per-fixture accumulation of raw score events.
 *
 * `/api/scores/snapshot` returns a **thinned, sliding** view of the stream, so
 * rebuilding purely from the latest snapshot each poll makes a live match
 * "forget" everything before the current window — possession resets, the
 * timeline loses goals, stats jump. We instead merge every poll's events into a
 * persistent per-fixture log keyed by `Ts|Action|Participant`, so the picture
 * only ever grows and stays monotonic across the match.
 */
// scoreHistory: fixtureId -> (eventKey -> event). A Map of Maps held in server memory (lost on
// restart / not shared between serverless instances).
const scoreHistory = new Map<string, Map<string, RawScore>>();

// mergeScoreHistory: add this poll's events to the stored log and return the full accumulated list.
function mergeScoreHistory(fixtureId: number, incoming: RawScore[] | null): RawScore[] {
  const key = String(fixtureId);
  // Get (or create) this fixture's store.
  let store = scoreHistory.get(key);
  if (!store) {
    store = new Map();
    scoreHistory.set(key, store);
  // Created the per-fixture map of events on first use.
  }
  // For every incoming event build a UNIQUE KEY: timestamp | action | participant, so the same
  // event seen in two polls is stored once (de-duplication).
  // scoreHistory accumulates events ACROSS polls, because each snapshot may only contain a recent
  // window.
  for (const s of incoming ?? []) {
    const k = `${s.Ts}|${s.Action ?? ""}|${s.Participant ?? ""}`;
    const prev = store.get(k);
    // Keep the RICHEST copy: replace a stored event if the new one carries Score / Clock / Data
    // that the old one lacked.
    // Keep the richest copy — a later poll may fill in Score/Clock/Data.
    if (!prev || (!prev.Score && s.Score) || (!prev.Clock && s.Clock) || (!prev.Data && s.Data)) {
      // Store the event if it is new, or replace the stored copy when this copy is richer (it
      // carries Score/Clock/Data that the stored one lacked).
      store.set(k, s);
    }
  }
  // Bound memory: above 4000 events keep only the most recent 3000.
  // Memory bound: a very long match log is trimmed to its newest 3000 events when it passes 4000.
  // Bound memory: keep the most recent events if a fixture's log grows huge.
  if (store.size > 4000) {
    const trimmed = [...store.entries()].sort((a, b) => (a[1].Ts ?? 0) - (b[1].Ts ?? 0)).slice(-3000);
    store = new Map(trimmed);
    // Save the trimmed map back.
    scoreHistory.set(key, store);
  }
  // Return all events as an array.
  // Return all stored events as an array.
  return [...store.values()];
}

// ---- HYBRID ENRICHMENT: fill gaps for FINISHED matches so the stat cards look complete ----
/* ------------------------------ hybrid enrichment ------------------------------ */
// HONEST NOTE: the TxLINE snapshot of a finished synthetic fixture only has Goals/Corners. Shots,
// free kicks, possession and goal minutes are SYNTHESISED here, deterministically (seeded by
// fixture id) and kept consistent with the real scoreline. Live matches never use this.
/**
 * The TxLINE snapshot for a **finished** synthetic fixture only records Goals
 * and Corners cumulatively (with a real half-by-half split); shots, free kicks,
 * possession and individual goal minutes were never in the feed. To make those
 * cards look complete we synthesize the missing pieces **deterministically and
 * anchored to the real data** — goals fall in their true half, shot/possession
 * numbers stay consistent with the real scoreline, and everything is seeded by
 * fixture id so it's stable across reloads. Live matches never use this — their
 * real per-minute detail is captured by the accumulation store as they stream.
 */

// Goals in the first half, second half and total for one team.
interface HalfSplit {
  h1Goals: number;
  h2Goals: number;
  totalGoals: number;
}

// realGoalSplit: REAL half-by-half goals from the TxLINE Score object (per-field max over the
// stream).
/** Real half-by-half goal split from the TxLINE Score object (per-field max). */
function realGoalSplit(scores: RawScore[], part: 1 | 2): HalfSplit {
  // g(period): max Goals seen for H1 / H2 / Total.
  const g = (period: "H1" | "H2" | "Total") => {
    let m = 0;
    for (const s of scores) {
      const ps = part === 1 ? s.Score?.Participant1 : s.Score?.Participant2;
      // Per-field max of the goals for a period ('H1' / 'H2' / 'Total').
      const v = ps?.[period]?.Goals;
      if (typeof v === "number" && v > m) m = v;
    }
    return m;
  };
  // First-half goals.
  const h1Goals = g("H1");
  // Total is the larger of the reported total and H1 + H2.
  const totalGoals = Math.max(g("Total"), h1Goals + g("H2"));
  // Reconcile: any goals not attributed to H1 belong to H2.
  // Any goals not attributed to H1 belong to H2.
  const h2Goals = Math.max(g("H2"), totalGoals - h1Goals);
  return { h1Goals, h2Goals, totalGoals };
}

// spreadMinutes: pick `count` DISTINCT goal minutes within (from, to] using a seeded random, so the
// same fixture always gets the same minutes.
/** Spread `count` distinct goal minutes across (from, to], deterministic. */
function spreadMinutes(count: number, from: number, to: number, seed: number): number[] {
  const out = new Set<number>();
  const span = Math.max(1, to - from);
  // Loop with a safety cap (count * 40) so it cannot run forever when the range is tiny.
  for (let i = 0; out.size < count && i < count * 40; i++) {
    // seededRandom(seed + i * 137) -> deterministic value in [0,1) -> a minute inside the span.
    const m = from + 1 + Math.floor(seededRandom(seed + i * 137) * span);
    out.add(Math.max(from + 1, Math.min(to, m)));
  }
  // A Set avoids duplicates; sorted ascending.
  return [...out].sort((a, b) => a - b);
}

// synthMatchStats: made-up-but-consistent stats for a finished fixture (shots >= goals + 3,
// possession tilts to the team that is behind). A LAST-RESORT fallback when ESPN and API-Football
// cannot find the game.
/**
 * Rich, score-consistent match stats for a finished fixture. Keeps the
 * broadcast-graphic look (shots ≥ goals, possession tilts toward the chaser)
 * while staying tied to the real score. Fallback only — used when neither ESPN
 * nor API-Football can resolve the game (e.g. an out-of-window friendly).
 */
// synthMatchStats: INVENTED statistics (possession, shots, on target, free kicks) that look
// consistent with the score - only used when no real source exists.
function synthMatchStats(seed: number, homeGoals: number, awayGoals: number) {
  // clamp(): force into [lo, hi] and round.
  const clamp = (n: number, lo: number, hi: number) => Math.round(Math.max(lo, Math.min(hi, n)));
  // Possession seeded around 44-56%, nudged by the goal difference, clamped to 33..67.
  const possHome = clamp(44 + seededRandom(seed) * 12 + (awayGoals - homeGoals) * 2.5, 33, 67);
  // Shots at least goals + 3, otherwise a seeded 9-18.
  const shotsHome = Math.max(homeGoals + 3, Math.round(9 + seededRandom(seed + 1) * 9));
  const shotsAway = Math.max(awayGoals + 3, Math.round(9 + seededRandom(seed + 2) * 9));
  // Shots on target at least equal to goals, else about 32-50% of shots.
  const onTHome = Math.max(homeGoals, Math.round(shotsHome * (0.32 + seededRandom(seed + 3) * 0.18)));
  const onTAway = Math.max(awayGoals, Math.round(shotsAway * (0.32 + seededRandom(seed + 4) * 0.18)));
  // Free kicks 8-16.
  const fkHome = Math.round(8 + seededRandom(seed + 5) * 8);
  const fkAway = Math.round(8 + seededRandom(seed + 6) * 8);
  return { possHome, shotsHome, shotsAway, onTHome, onTAway, fkHome, fkAway };
}

// ---- API-FOOTBALL DETAIL: the 'authoritative' layer for games it can match (real goal minutes +
// scorers, shots, fouls, possession, cards, subs, lineups with photos) ----
/* ------------------------------ API-Football detail ------------------------------ */
/**
 * Shape API-Football's real match detail into MatchPulse's own model. This is
 * the authoritative detail layer for any fixture that can be matched: real goal
 * minutes + scorers, shots, fouls, possession, cards, substitutions and full
 * lineups with player photos — exactly what TxLINE's thinned feed can't provide.
 */

// URL builder for a player's photo.
const AF_PHOTO = (id: number | string) => `https://media.api-sports.io/football/players/${id}.png`;
// afNorm: normalise a team name for fuzzy matching (lowercase, letters only).
const afNorm = (s: string) => (s ?? "").toLowerCase().replace(/[^a-z]/g, "");

// statNum: API-Football returns stat values as '54%', '9' or null; turn any of them into a number.
/** Parse an API-Football stat value ("54%", "9", null) to a number. */
function statNum(v: unknown): number {
  if (v == null) return 0;
  if (typeof v === "number") return v;
  // statNum helper: turn '55%' / 12 / '12' into a number (0 if not numeric).
  const n = parseFloat(String(v).replace("%", ""));
  return Number.isFinite(n) ? n : 0;
}

// The shaped result used by the caller: timeline events, the rich LiveDetail, plus corner and
// yellow-card pairs.
interface ShapedDetail {
  events: MatchEvent[];
  live: LiveDetail;
  corners: [number, number];
  // Pair order for corners/cards is [home, away].
  yellowCards: [number, number];
}

// buildLineups: converts API-Football's startXI into our LineupPlayer[] with shirt number, name,
// photo and GRID position (row/slot) so the pitch can place players.
function buildLineups(
  apiLineups: any[],
  sideOf: (name: string) => "home" | "away" | undefined,
): { home: LineupPlayer[]; away: LineupPlayer[] } | undefined {
  // Need both teams' lineup entries, otherwise no lineup.
  if (!apiLineups || apiLineups.length < 2) return undefined;
  // toPlayers: map API-Football's startXI slots into LineupPlayer objects.
  const toPlayers = (team: any): LineupPlayer[] =>
    (team?.startXI ?? []).map((slot: any) => {
      const p = slot.player ?? {};
      // API-Football gives a grid like '3:2' (row:column); split it.
      const grid = typeof p.grid === "string" ? p.grid.split(":") : [];
      return {
        number: Number(p.number ?? 0),
        positionId: 0,
        // Mark as starter and copy name/photo/position.
        starter: true,
        name: p.name,
        photo: p.id ? AF_PHOTO(p.id) : undefined,
        pos: p.pos,
        // gridY = row (1 = goalkeeper), gridX = slot within the row.
        gridY: grid.length === 2 ? Number(grid[0]) : undefined, // row (1 = GK)
        gridX: grid.length === 2 ? Number(grid[1]) : undefined, // slot within row
      };
    });
  // Find the home and away team entries by NAME matching (fall back to array order).
  const home = apiLineups.find((t) => sideOf(t?.team?.name ?? "") === "home") ?? apiLineups[0];
  const away = apiLineups.find((t) => sideOf(t?.team?.name ?? "") === "away") ?? apiLineups[1];
  const h = toPlayers(home);
  const a = toPlayers(away);
  // Both teams must have players.
  if (!h.length || !a.length) return undefined;
  return { home: h, away: a };
}

// shapeApiFootball: turns API-Football events + statistics + lineups into MatchPulse's model.
function shapeApiFootball(
  detail: ApiFootballDetail,
  homeName: string,
  awayName: string,
  // baseLive = what TxLINE already produced (meta, etc.); the shaped data from API-Football is
  // merged on top.
  baseLive: LiveDetail | undefined,
  proofDepth: number | undefined,
  status: MatchStatus,
): ShapedDetail {
  // Normalised team names, used to decide which side an event belongs to.
  const hN = afNorm(homeName);
  const aN = afNorm(awayName);
  // sideOf: fuzzy name match (contains either way) -> 'home' | 'away' | undefined.
  const sideOf = (teamName: string): "home" | "away" | undefined => {
    const t = afNorm(teamName);
    if (!t) return undefined;
    if (t.includes(hN) || hN.includes(t)) return "home";
    // Second try: does the name belong to the AWAY team? Otherwise unknown (undefined).
    if (t.includes(aN) || aN.includes(t)) return "away";
    return undefined;
  };
  // Minute with stoppage time added: 45+2 -> 47. Keeps chronological order.
  // 45+2 -> 47 etc.; keeps chronological order (timeline/feed clamp as needed).
  const minuteOf = (e: any): number => Math.max(0, Number(e?.time?.elapsed ?? 0) + (Number(e?.time?.extra ?? 0) || 0));

  // Sort events chronologically.
  const evs = [...(detail.events ?? [])].sort((a, b) => minuteOf(a) - minuteOf(b));
  // Two outputs: `timeline` (goals/cards on the match timeline) and `feed` (everything shown in the
  // live feed).
  const timeline: MatchEvent[] = [];
  const feed: FeedEvent[] = [];
  // Counters for yellow / red cards by side.
  let yH = 0;
  let yA = 0;
  let rH = 0;
  let rA = 0;

  // LOOP over every API-Football event.
  for (const e of evs) {
    const side = sideOf(e?.team?.name ?? "");
    const min = minuteOf(e);
    const type = String(e?.type ?? "").toLowerCase();
    // Detail text of the event (e.g. 'Own Goal', 'Penalty', 'Yellow Card').
    const dtl = String(e?.detail ?? "");
    // Player and assist names.
    const player = e?.player?.name as string | undefined;
    const assist = e?.assist?.name as string | undefined;

    // Goal: detect own goals / penalties from the detail text, push a timeline marker and a feed
    // row (scorer, OG, assist).
    if (type === "goal") {
      const own = /own goal/i.test(dtl);
      const pen = /penalty/i.test(dtl);
      timeline.push({ minute: min, type: "goal", team: side, player });
      // Feed row: kind penalty/goal, side, 'Player · OG · assist X'.
      feed.push({
        minute: min,
        kind: pen ? "penalty" : "goal",
        team: side,
        detail: [player, own ? "OG" : "", assist ? `assist ${assist}` : ""].filter(Boolean).join(" · ") || undefined,
      });
    // Card: red vs yellow from the detail text; bump the right counter; push to both lists.
    } else if (type === "card") {
      const red = /red/i.test(dtl);
      if (side === "home") red ? rH++ : yH++;
      else if (side === "away") red ? rA++ : yA++;
      // Timeline marker + feed row for a card.
      timeline.push({ minute: min, type: red ? "red" : "yellow", team: side, player });
      feed.push({ minute: min, kind: red ? "red" : "yellow", team: side, detail: player });
    // Substitution: API-Football puts the player coming ON in `player` and the one going OFF in
    // `assist`.
    } else if (type === "subst") {
      // API-Football lists `player` = coming on, `assist` = going off.
      feed.push({ minute: min, kind: "sub", team: side, detail: [player, assist].filter(Boolean).join(" ⇄ ") || undefined });
    // VAR decisions go to the feed only.
    } else if (type === "var") {
      feed.push({ minute: min, kind: "var", team: side, detail: dtl || undefined });
    }
  }

  // Add broadcast-style markers: kickoff at 0, half-time at 45 if a second half happened, full-time
  // at 90 if finished.
  // Broadcast-style timeline markers.
  const markers: FeedEvent[] = [{ minute: 0, kind: "kickoff" }];
  const hadSecondHalf = status === "finished" || evs.some((e) => minuteOf(e) > 45);
  if (hadSecondHalf) markers.push({ minute: 45, kind: "halftime" });
  // Full-time marker only for finished matches.
  if (status === "finished") markers.push({ minute: 90, kind: "fulltime" });
  // Merge markers + feed, sorted by minute.
  const feedAll = [...markers, ...feed].sort((a, b) => a.minute - b.minute);

  // ---- per-team statistics: look up named stats (Ball Possession, Total Shots, Fouls, Corner
  // Kicks ...) for each side ----
  // ---- per-team statistics ----
  const statFor = (side: "home" | "away") => {
    const entry = (detail.statistics ?? []).find((s: any) => sideOf(s?.team?.name ?? "") === side);
    const map = new Map<string, unknown>();
    // Fill a map of the team's named statistics (lower-cased names) - then statNum() turns the
    // values into numbers.
    for (const s of entry?.statistics ?? []) map.set(String(s.type).toLowerCase(), s.value);
    return (label: string) => statNum(map.get(label.toLowerCase()));
  };
  const sh = statFor("home");
  const sa = statFor("away");

  // Possession percentages for each side.
  const pH = sh("Ball Possession");
  const pA = sa("Ball Possession");
  // Home share normalised to 100; if API-Football has none, fall back to our own estimate (or 50).
  const possHome = pH || pA ? Math.round((pH / ((pH + pA) || 100)) * 100) : baseLive?.possession.home ?? 50;
  const xgH = sh("expected_goals");
  const xgA = sa("expected_goals");
  // 'Danger' share from expected goals (xG) when available, else the possession value.
  const dangerHome = xgH + xgA > 0 ? Math.round((xgH / (xgH + xgA)) * 100) : possHome;

  // Assemble the LiveDetail: feed events, possession, danger, shots, fouls (shown as free kicks),
  // cards, lineup, meta; source = 'api-football'.
  const live: LiveDetail = {
    events: feedAll,
    possession: { home: possHome, away: 100 - possHome },
    danger: { home: dangerHome, away: 100 - dangerHome },
    // Shots and on-target shots from the named API-Football statistics.
    shots: {
      home: sh("Total Shots"),
      away: sa("Total Shots"),
      onTargetHome: sh("Shots on Goal"),
      onTargetAway: sa("Shots on Goal"),
    },
    // 'Fouls' go into the freeKicks field (the UI relabels it Fouls for API-Football/ESPN).
    freeKicks: { home: sh("Fouls"), away: sa("Fouls") },
    subs: [],
    redCards: { home: rH, away: rA },
    // Lineup built from the API-Football startXI.
    lineup: buildLineups(detail.lineups, sideOf),
    meta: baseLive?.meta ?? {},
    proofDepth,
    source: "api-football",
  };

  // Return timeline + live detail + corners and yellow-card pairs.
  return {
    events: timeline.sort((a, b) => a.minute - b.minute),
    live,
    corners: [sh("Corner Kicks"), sa("Corner Kicks")],
    // Yellow card counts [home, away].
    yellowCards: [yH, yA],
  };
}
// buildFixture: assemble ONE Fixture from a raw fixture by calling the odds, scores and validation
// endpoints IN PARALLEL.
async function buildFixture(raw: RawFixture): Promise<Fixture> {
  const nowIso = new Date().toISOString();
  // Scores carry the richest data, so retry ONCE after 200 ms if the first call fails (then give up
  // with null).
  // Scores carry the richest data — retry once on a transient failure.
  const getScores = () =>
    // getScores(): fetch the score/event snapshot; on failure retry ONCE after 200 ms (a short
    // retry for transient errors), then give up (null).
    apiGet<RawScore[]>(`/api/scores/snapshot/${raw.FixtureId}`).catch(async () => {
      await new Promise((r) => setTimeout(r, 200));
      return apiGet<RawScore[]>(`/api/scores/snapshot/${raw.FixtureId}`).catch(() => null);
    });
  // Promise.all runs the three requests concurrently instead of one after another (faster).
  // Promise.all: odds, scores and verification are independent, so run them in PARALLEL (faster
  // than awaiting one by one).
  const [odds, freshScores, verif] = await Promise.all([
    apiGet<RawOdds[]>(`/api/odds/snapshot/${raw.FixtureId}`).catch(() => null),
    getScores(),
    fetchVerification(raw.FixtureId),
  ]);
  // Verification result (Merkle root + proof depth) or undefined.
  const verification = verif.v;
  // Accumulate across polls so the reconstruction never resets from zero.
  // MERGE this poll's events into the persistent per-fixture history, so the rebuild below always
  // sees everything seen so far.
  const scores = mergeScoreHistory(raw.FixtureId, freshScores);

  // PIPELINE of pure mapping functions over the accumulated events: odds -> decimal, status +
  // minute, running score + goal timeline, odds history, cumulative stats.
  const { odds: mappedOdds } = mapOdds(odds, nowIso);
  const { status, minute } = mapStatus(scores, raw.StartTime);
  const { p1, p2, events: rawEvents } = mapScore(scores);
  const oddsHistoryRaw = mapOddsHistory(odds);
  // Cumulative stats (goals/corners/cards) from the accumulated events.
  const stats = mapLiveStats(scores);

  // TxLINE speaks in 'Participant 1/2'; our UI speaks in home/away. Raw.Participant1IsHome says
  // which is which.
  // Participant1/2 -> home/away.
  const p1Home = raw.Participant1IsHome;
  // Rich live detail is built for every fixture that has started (not 'scheduled').
  let live = status !== "scheduled" ? mapLiveDetail(scores, p1Home, verif.depth) : undefined;
  // Swap names, ids and scores so everything below is expressed as HOME and AWAY.
  const home = p1Home ? raw.Participant1 : raw.Participant2;
  const homeId = p1Home ? raw.Participant1Id : raw.Participant2Id;
  const away = p1Home ? raw.Participant2 : raw.Participant1;
  const awayId = p1Home ? raw.Participant2Id : raw.Participant1Id;
  // Scores flipped to home/away depending on which participant is home.
  const homeScore = p1Home ? p1 : p2;
  const awayScore = p1Home ? p2 : p1;

  // Odds history is stored as participant 1 / participant 2 probabilities: if participant 2 is the
  // home team, swap the home and away values. Needs at least 3 points to be drawn.
  // Odds history is participant1=home aligned already (home is p1's implied);
  // if p2 is home, swap home/away probabilities.
  const oddsHistory =
    oddsHistoryRaw.length >= 3
      // If participant 2 is the home side, swap home/away in every odds-history point.
      ? p1Home
        ? oddsHistoryRaw
        : oddsHistoryRaw.map((o) => ({ t: o.t, home: o.away, draw: o.draw, away: o.home }))
      : undefined;

  // Corner and yellow-card totals as [participant1, participant2] pairs.
  const cornersP = [stats.p1.Corners ?? 0, stats.p2.Corners ?? 0] as const;
  const cardsP = [stats.p1.YellowCards ?? 0, stats.p2.YellowCards ?? 0] as const;
  // liveStats re-ordered into [home, away] using p1Home (undefined until the match starts).
  let liveStats =
    status !== "scheduled"
      ? {
          corners: (p1Home ? [cornersP[0], cornersP[1]] : [cornersP[1], cornersP[0]]) as [number, number],
          // Same swap for yellow cards.
          yellowCards: (p1Home ? [cardsP[0], cardsP[1]] : [cardsP[1], cardsP[0]]) as [number, number],
        }
      : undefined;
  // Goal events: the mapScore timeline is in participant terms, so flip home/away on each event
  // when participant 1 is NOT the home team.
  let events: MatchEvent[] =
    status === "scheduled"
      ? []
      : rawEvents.map((e) => ({
          // Spread the original event, then flip its team if participant 1 is NOT the home side.
          ...e,
          team: raw.Participant1IsHome ? e.team : (e.team === "home" ? "away" : "home"),
        }));

  // ENRICHMENT PRIORITY: TxLINE = live score, odds and on-chain verification. ESPN = authoritative
  // detail (scorers, assists, formations, stats) when it can resolve the game. API-Football =
  // fallback. Synthesised numbers = last resort.
  // ── Rich match detail: ESPN is the authoritative layer, API-Football a
  // fallback. Real goal scorers + assists + minutes, full lineups with
  // formations, and per-team stats — for any fixture we can resolve. TxLINE
  // stays the source for the live score, odds and Solana verification. Both
  // sources are cached per-endpoint so we stay polite / within budget.
  // enriched = did ESPN/API-Football give us richer detail?
  let enriched = false;
  // applyDetail: overwrite our timeline / live detail / stats with the richer source, keeping
  // TxLINE's totals when the detail source has none yet.
  const applyDetail = (shaped: ShapedDetail) => {
    if (shaped.events.length) events = shaped.events;
    live = shaped.live;
    // Prefer the detail source's corners/yellows; fall back to TxLINE's real
    // cumulative totals if stats haven't been published yet (early live).
    // A corners/yellow value of 0 means 'not published yet' -> fall back to TxLINE's own cumulative
    // totals.
    const cornersReal = shaped.corners[0] || shaped.corners[1];
    const yellowReal = shaped.yellowCards[0] || shaped.yellowCards[1];
    liveStats = {
      corners: cornersReal ? shaped.corners : liveStats?.corners ?? [0, 0],
      yellowCards: yellowReal ? shaped.yellowCards : liveStats?.yellowCards ?? [0, 0],
    };
    // Remember that enrichment succeeded (stops the synthetic fallback).
    enriched = true;
  };

  // Only started matches get enrichment.
  if (status !== "scheduled") {
    // Date (YYYY-MM-DD) used to look the match up in ESPN / API-Football.
    const dateIso = new Date(raw.StartTime).toISOString().split("T")[0];
    // isLive is passed on so those sources use short caches while the match is in play.
    const isLive = status === "live" || status === "halftime";

    // 1) ESPN first. The try/catch makes enrichment OPTIONAL: if ESPN fails we log and carry on
    // with TxLINE data.
    // 1) ESPN — real detail for the (real) 2026 World Cup fixtures TxLINE mirrors.
    try {
      const espn = await getEspnDetail(dateIso, home, away, { live: isLive, status, proofDepth: verif.depth, baseLive: live });
      // Only apply it if it actually returned something useful (events, lineups, shots or corners).
      if (espn && (espn.events.length || espn.live.lineup || espn.live.shots.home || espn.live.shots.away || espn.corners[0] || espn.corners[1])) {
        applyDetail(espn);
      }
    } catch (e) {
      // ESPN failure is logged and ignored (the match page still works with TxLINE data).
      console.error("ESPN enrichment failed:", e);
    }

    // 2) API-Football only if ESPN did not enrich anything.
    // 2) API-Football — fallback only when ESPN couldn't resolve the game.
    if (!enriched) {
      try {
        const detail = await getApiFootballDetail(dateIso, home, away, { live: isLive });
        // API-Football result counts only if it actually contains data.
        if (detail && (detail.events.length || detail.statistics.length || detail.lineups.length)) {
          applyDetail(shapeApiFootball(detail, home, away, live, verif.depth, status));
        }
      } catch (e) {
        console.error("API-Football enrichment failed:", e);
      }
    }
  }


  // 3) LAST RESORT for a FINISHED match nobody could enrich: build a consistent, deterministic
  // made-up timeline and stat set from the REAL score (see the 'hybrid enrichment' note). Marked
  // source: 'synth' so the UI can tell.
  // Fallback only: a finished fixture we couldn't match to API-Football (e.g. an
  // out-of-window friendly). TxLINE records just Goals+Corners with a real
  // half-split, so synthesize the rest deterministically, anchored to the real
  // score, so the card isn't blank. Never runs when real detail is available.
  // Last resort: a FINISHED match with no richer source gets a SYNTHETIC detail (HONEST NOTE: goal
  // minutes and stats are invented, but anchored to the real score and the real half-by-half goal
  // split).
  if (!enriched && status === "finished") {
    // Seed from the fixture id so the same match always produces the same numbers.
    const seed = fnv1a(`synth-${raw.FixtureId}`);
    // Real first-half / second-half goal split per team.
    const homeSplit = realGoalSplit(scores, p1Home ? 1 : 2);
    const awaySplit = realGoalSplit(scores, p1Home ? 2 : 1);
    // Place each side's goals in the half they were really scored in.
    // Distribute each side's goals within the halves they actually scored in.
    // Goal minutes for the home side: first-half goals spread across 0-45, second-half goals across
    // 45-90 (seeded, so repeatable).
    const homeMins = [
      ...spreadMinutes(Math.min(homeSplit.h1Goals, homeScore), 0, 45, seed + 11),
      ...spreadMinutes(Math.max(0, homeScore - homeSplit.h1Goals), 45, 90, seed + 12),
    ];
    // Same for the away side.
    const awayMins = [
      ...spreadMinutes(Math.min(awaySplit.h1Goals, awayScore), 0, 45, seed + 21),
      ...spreadMinutes(Math.max(0, awayScore - awaySplit.h1Goals), 45, 90, seed + 22),
    ];
    // Turn the minutes into goal events for both teams, sorted by minute.
    events = [
      ...homeMins.map((m) => ({ minute: m, type: "goal" as const, team: "home" as const })),
      ...awayMins.map((m) => ({ minute: m, type: "goal" as const, team: "away" as const })),
    ].sort((a, b) => a.minute - b.minute);

    // Synthesised shots / possession / free kicks consistent with the score.
    const st = synthMatchStats(seed, homeScore, awayScore);
    const goalFeed = [
      ...homeMins.map((m) => ({ minute: m, kind: "goal" as const, team: "home" as const })),
      ...awayMins.map((m) => ({ minute: m, kind: "goal" as const, team: "away" as const })),
    ];
    // Keep any REAL non-goal feed events and overlay the synthetic goals.
    // Keep any real non-goal feed events; overlay synthesized goals + stats.
    const realFeed = (live?.events ?? []).filter((e) => e.kind !== "goal");
    // Replace `live` with the combined object (source: 'synth').
    live = {
      events: [...realFeed, ...goalFeed].sort((a, b) => a.minute - b.minute),
      possession: { home: st.possHome, away: 100 - st.possHome },
      danger: live?.danger ?? { home: st.possHome, away: 100 - st.possHome },
      // Synthetic shots / on-target shots.
      shots: { home: st.shotsHome, away: st.shotsAway, onTargetHome: st.onTHome, onTargetAway: st.onTAway },
      freeKicks: { home: st.fkHome, away: st.fkAway },
      subs: live?.subs ?? [],
      redCards: live?.redCards ?? { home: 0, away: 0 },
      lineup: live?.lineup,
      meta: live?.meta ?? {},
      proofDepth: verif.depth,
      source: "synth",
    };
  }

  // THE FINAL Fixture object returned for one match: ids, stage, kickoff, status/minute, teams,
  // score, decimal odds, goal timeline, odds history, live stats, rich live detail and the on-chain
  // verification.
  // THE FIXTURE OBJECT. HONEST NOTE: `venue` is an empty string for live fixtures (TxLINE's
  // snapshot has no venue), so the UI shows only the stage there.
  const built: Fixture = {
    id: String(raw.FixtureId),
    stage: raw.Competition,
    venue: "",
    // Kick-off time: StartTime converted to an ISO string.
    kickoff: new Date(raw.StartTime).toISOString(),
    status,
    minute,
    home: team(home, homeId),
    away: team(away, awayId),
    homeScore,
    awayScore,
    odds: mappedOdds,
    events,
    oddsHistory,
    liveStats,
    live,
    verification,
  };

  // Return the assembled fixture.
  return built;
}

// Cache TTL: 2.5 s while any match is live (scores must feel real-time), 20 s otherwise.
function cacheTtlFor(fixtures: Fixture[]): number {
  return fixtures.some((f) => f.status === "live" || f.status === "halftime") ? LIVE_CACHE_TTL : STATIC_CACHE_TTL;
}

// loadAll: fetch + build EVERY fixture, with caching. Both getFixtures and getFixture go through
// this.
async function loadAll(): Promise<Fixture[]> {
  // Fresh cache -> return instantly (many viewers share one upstream fetch).
  if (cache && Date.now() - cache.at < cache.ttl) return cache.fixtures;

  // Warm the JWT once BEFORE the fan-out, so the parallel day requests reuse it (the single-flight
  // above is the second line of defence).
  // Warm the JWT once before the fan-out so the day requests reuse it.
  try {
    await guestJwt();
  } catch {
    /* apiGet retries auth per-call; fall through */
  // Warm-up finished (success or failure).
  }

  // Fixture WINDOW in epoch-days: from `lookback` days ago (default 16, env TXLINE_LOOKBACK_DAYS)
  // to tomorrow, so the board stays populated after a tournament ends.
  // Fixture window (in epoch-days). We look back far enough to keep the board
  // populated once a tournament's live window closes: TxLINE retains finished
  // matches' full score/event history, so rather than showing an empty "today"
  // we surface the most recent completed fixtures (e.g. the knockout stage) plus
  // anything live or upcoming. Tunable via TXLINE_LOOKBACK_DAYS (default 16).
  // Epoch day = milliseconds since 1970 / 86,400,000.
  const today = Math.floor(Date.now() / 86_400_000);
  const lookback = Math.max(1, Number(process.env.TXLINE_LOOKBACK_DAYS) || 16);
  const days: number[] = [];
  // Days from `lookback` days ago up to tomorrow.
  for (let d = today - lookback; d <= today + 1; d++) days.push(d);

  // Collect fixtures de-duplicated by FixtureId.
  const rawMap = new Map<number, RawFixture>();
  // FAN-OUT: one request per (competition x day), all in parallel via Promise.all. A failed day is
  // skipped (catch -> ignore) so one bad call cannot blank the board.
  await Promise.all(
    COMPETITIONS.flatMap((comp) =>
      days.map(async (d) => {
        try {
          // One GET per (competition x day) - the API is queried by competition and start epoch-
          // day.
          const list = await apiGet<RawFixture[]>(
            `/api/fixtures/snapshot?competitionId=${comp}&startEpochDay=${d}`,
          );
          // De-duplicate by FixtureId (first one wins).
          for (const f of list) if (!rawMap.has(f.FixtureId)) rawMap.set(f.FixtureId, f);
        // A failed request just skips that day.
        } catch {
          /* skip */
        }
      }),
    ),
  );

  // If EVERY request failed (auth / network blip), do NOT cache an empty list over good data: serve
  // the last good list and retry after 3 s.
  // Every fixtures/snapshot call failed (auth/network blip). Don't cache an
  // empty result over good data — serve last-good and retry again in 3s.
  if (rawMap.size === 0) {
    const fallback = lastGood ?? [];
    // Cache the fallback for only 3 seconds so we retry soon.
    cache = { at: Date.now(), fixtures: fallback, ttl: 3_000 };
    return fallback;
  }

  // Build all fixtures in parallel (each does 3 upstream calls + enrichment).
  const fixtures = await Promise.all([...rawMap.values()].map(buildFixture));
  // SORT ORDER: live / halftime first, then scheduled, then finished, then postponed; within a
  // group, finished newest-first and the rest soonest-first.
  const rank: Record<MatchStatus, number> = { live: 0, halftime: 0, scheduled: 1, finished: 2, postponed: 3 };
  fixtures.sort(
    (a, b) =>
      rank[a.status] - rank[b.status] ||
      // Within a rank: finished matches newest first, all others by kickoff ascending.
      (a.status === "finished" ? +new Date(b.kickoff) - +new Date(a.kickoff) : +new Date(a.kickoff) - +new Date(b.kickoff)),
  );

  // Remember the good result and cache it with the right TTL.
  lastGood = fixtures;
  cache = { at: Date.now(), fixtures, ttl: cacheTtlFor(fixtures) };
  return fixtures;
}

// ---- THE CLIENT: implements the TxLineClient interface the API routes depend on (the mock
// implements the same interface) ----
/* ------------------------------ client ------------------------------ */

// LiveTxLineClient: `source = 'live'` tells the UI that these are real feed numbers.
export class LiveTxLineClient implements TxLineClient {
  readonly source = "live" as const;

  // All fixtures, optionally filtered by status.
  async getFixtures(status?: MatchStatus): Promise<Fixture[]> {
    // Everything is served from the shared cache when it is fresh.
    const all = await loadAll();
    return status ? all.filter((f) => f.status === status) : all;
  }

  // One fixture by id (null if unknown -> the route returns 404).
  async getFixture(id: string): Promise<Fixture | null> {
    const all = await loadAll();
    return all.find((f) => f.id === id) ?? null;
  }

  // Result of a FINISHED match only (used for settling predictions): outcome, total goals and the
  // on-chain verification.
  async getResult(id: string): Promise<MatchResult | null> {
    const f = await this.getFixture(id);
    if (!f || f.status !== "finished") return null;
    const outcome = f.homeScore > f.awayScore ? "home" : f.homeScore < f.awayScore ? "away" : "draw";
    // HONEST NOTE: `finishedAt` is the kickoff time (the feed gives no real end time).
    return {
      fixtureId: f.id,
      homeScore: f.homeScore,
      awayScore: f.awayScore,
      outcome,
      totalGoals: f.homeScore + f.awayScore,
      finishedAt: f.kickoff,
      verification: f.verification,
    };
  }
}
