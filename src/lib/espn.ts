// =====================================================================================
// FILE: src/lib/espn.ts  -  SERVER-ONLY ENRICHMENT FROM ESPN'S PUBLIC SOCCER API (scorers, assists,
// lineups + formations, per-team stats)
// =====================================================================================
// KEYWORDS: 'server-only' (cannot be imported by client code), in-memory TTL cache (Map<url, {data,
// at}>), fuzzy team-name matching (normalise + alias groups), resolve gameId by date +/-1 day,
// parse keyEvents into a timeline/feed, lineup grid reconstruction from position names + formation
// string, graceful degradation (returns null).
// DATA FLOW: live.ts (TxLINE client) calls getEspnDetail(date, home, away, opts) -> resolveGameId
// (scoreboard) -> summary (keyEvents, rosters, boxscore) -> EspnDetail { events, live: LiveDetail
// (source: 'espn'), corners, yellowCards }.
// HONEST NOTES: it is an UNOFFICIAL, key-less endpoint with no SLA, so everything is cached and
// every failure returns null (the caller then falls back to TxLINE-only / synthesized detail). Team
// matching is by NAME (fuzzy `includes` + a small alias table), so an unusual spelling would
// silently fail to match.
// CROSS-Q: WHY a TTL cache?  A: be polite to a free API and keep polling cheap; finished matches
// never change (6 h), live ones refresh every minute, a past day's scoreboard is static (24 h). WHY
// 'server-only'?  A: this fetch must run on the server (CORS, caching, no user data leaks) and the
// build errors if a client component imports it. WHY in-memory?  A: one Node process for the demo;
// production would use Redis.
// 'server-only' package: importing this module from a Client Component makes the build fail (guard
// against bundling server code into the browser).
import "server-only";
// Shared domain types the shaped result must satisfy (feed events, lineup players, live detail,
// timeline events, match status).
import type { FeedEvent, LineupPlayer, LiveDetail, MatchEvent, MatchStatus } from "./txline/types";

/**
 * ESPN public soccer API — the authoritative match-detail layer.
 *
 * TxLINE is MatchPulse's real-time + on-chain source of truth (fixtures, live
 * score, de-margined odds, Solana verification). Its thinned public feed does
 * NOT carry the human detail a match page wants: goal scorers + assists +
 * minutes, full lineups with formations, and per-team statistics. ESPN's free,
 * key-less JSON API does — and because the TxLINE dev feed mirrors the real
 * 2026 World Cup, ESPN's real records line up match-for-match.
 *
 *   scoreboard?dates=YYYYMMDD  -> games that day (resolve gameId by date+teams)
 *   summary?event={gameId}     -> keyEvents (scorers/assists/subs/cards), rosters
 *                                 (formation + XI), boxscore (28 team stats)
 *
 * This is an *unofficial* endpoint (no key, no documented SLA), so every fetch
 * is cached per-endpoint with a TTL tuned to volatility: a finished match's
 * data is immutable (cached hours), the daily scoreboard for a past date is
 * static (cached a day), and a live match refreshes on the minute. Everything
 * degrades gracefully to TxLINE-only if ESPN is unreachable.
 */

// ESPN's public site API base for the FIFA World Cup soccer league.
const BASE = "https://site.api.espn.com/apis/site/v2/sports/soccer/fifa.world";

// TTLs in ms, tuned to how volatile each endpoint is.
// TTLs (ms).
// Daily scoreboard list: 24 h.
const TTL_SCOREBOARD = 24 * 3600_000; // a date's game list is effectively static
// A finished match's data: 6 h (immutable).
const TTL_FINISHED = 6 * 3600_000; // final match data never changes
// In-play summary: 60 s.
const TTL_LIVE = 60_000; // in-play summary — refresh on the minute

// Module-level cache (lives as long as the server process): url -> { data, timestamp }.
const cache = new Map<string, { data: unknown; at: number }>();

// fetchJson(url, ttl): cached GET returning parsed JSON or null on any failure (never throws).
async function fetchJson(url: string, ttlMs: number): Promise<any | null> {
  // Look for a cached entry...
  const hit = cache.get(url);
  // ...and return it if it is younger than the TTL.
  if (hit && Date.now() - hit.at < ttlMs) return hit.data;
  // Network call inside try/catch.
  try {
    // A User-Agent header (some APIs reject empty UAs).
    const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 (MatchPulse)" } });
    // Non-2xx response -> cache the null briefly so a bad date/id isn't hammered on every poll.
    if (!res.ok) {
      // Cache the miss briefly so a bad date/id doesn't get hammered every poll.
      cache.set(url, { data: null, at: Date.now() });
      return null;
    }
    // Parse JSON and cache it with the current timestamp.
    const json = await res.json();
    cache.set(url, { data: json, at: Date.now() });
    return json;
  } catch (e) {
    // Network/parse error: log it and degrade to null.
    console.error("ESPN fetch failed:", url, e);
    return null;
  }
}

// norm(): lowercase and strip everything except a-z so 'Côte d'Ivoire' / 'USA ' compare equal.
const norm = (s: string) => (s ?? "").toLowerCase().replace(/[^a-z]/g, "");

// ALIAS GROUPS: names that differ between TxLINE and ESPN. Any member of a group matches any other.
// Country-name variants that differ between TxLINE and ESPN. Each row is one
// team; any member matches any other. Keeps fixtures like "USA" ↔ "United
// States" or "Korea Republic" ↔ "South Korea" from silently falling back to
// synthesized detail. Normalized (lowercase, letters only) at build time.
// Each row = one country with its alternate spellings (already normalised at build time by the .map
// below).
const ALIAS_GROUPS = [
  ["usa", "unitedstates", "unitedstatesofamerica"],
  ["southkorea", "korearepublic", "korea"],
  ["northkorea", "koreadpr", "koreadprkorea"],
  ["iran", "iranislamicrepublic", "iriran"],
  ["ivorycoast", "cotedivoire"],
  ["china", "chinapr"],
  ["czechia", "czechrepublic"],
  ["capeverde", "caboverde"],
  ["turkey", "turkiye"],
  ["bosniaherzegovina", "bosniaandherzegovina", "bosnia"],
  ["drcongo", "congodr", "democraticrepublicofthecongo"],
].map((g) => g.map(norm));
// aliasGroupOf: index of the group a name belongs to, or -1.
const aliasGroupOf = (n: string): number => ALIAS_GROUPS.findIndex((g) => g.includes(n));

// namesMatch(a, b): true if normalised names contain each other (loose fuzzy match) or belong to
// the same alias group.
const namesMatch = (a: string, b: string) => {
  const x = norm(a);
  const y = norm(b);
  // Empty names never match.
  if (!x || !y) return false;
  // Substring check in either direction ('korea' within 'southkorea').
  if (x.includes(y) || y.includes(x)) return true;
  // Otherwise compare alias group ids (must both be found and equal).
  const gx = aliasGroupOf(x);
  return gx !== -1 && gx === aliasGroupOf(y);
};

// espnDate: 'YYYY-MM-DD' + offset days -> ESPN's 'YYYYMMDD' string.
/** YYYY-MM-DD -> ESPN's YYYYMMDD, offset by `deltaDays`. */
function espnDate(dateIso: string, deltaDays: number): string {
  // Midnight UTC of the given date.
  const d = new Date(`${dateIso}T00:00:00Z`);
  // Shift by deltaDays (setUTCDate handles month/year rollover).
  d.setUTCDate(d.getUTCDate() + deltaDays);
  // Format with zero padding (months are 0-based, hence +1).
  return `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, "0")}${String(d.getUTCDate()).padStart(2, "0")}`;
}

// resolveGameId: find ESPN's gameId for a fixture by date + team names.
/**
 * Resolve the ESPN gameId for a fixture by date + team names. Tries the kickoff
 * date and ±1 day to absorb any timezone/date skew between TxLINE and ESPN.
 */
async function resolveGameId(dateIso: string, homeName: string, awayName: string): Promise<string | null> {
  // Try the kickoff date and +-1 day to absorb timezone/date skew between providers.
  for (const delta of [0, -1, 1]) {
    // Fetch that day's scoreboard (cached 24 h).
    const sb = await fetchJson(`${BASE}/scoreboard?dates=${espnDate(dateIso, delta)}`, TTL_SCOREBOARD);
    // Look through the day's games.
    for (const ev of sb?.events ?? []) {
      // The two competitors of this game.
      const cs = ev?.competitions?.[0]?.competitors ?? [];
      // Their display names.
      const names = cs.map((c: any) => c?.team?.displayName ?? "");
      // Skip anything that isn't a two-team game.
      if (names.length !== 2) continue;
      // Does one competitor match the home name...
      const hitHome = names.some((n: string) => namesMatch(n, homeName));
      // ...and the other the away name?
      const hitAway = names.some((n: string) => namesMatch(n, awayName));
      // Both matched -> return ESPN's id as a string.
      if (hitHome && hitAway) return String(ev.id);
    }
  }
  // No game found on any of the three days.
  return null;
}

// EVENT PARSING helpers.
/* ------------------------------ event parsing ------------------------------ */

// parseClock: ESPN clock text -> additive minute. "45'+1'" -> 46, "90'+6'" -> 96.
/** "3'", "45'+1'", "90'+6'" -> additive minute (46, 96). */
function parseClock(display: string | undefined): number {
  // No text -> minute 0.
  if (!display) return 0;
  // Regex: first number, optionally followed by a '+extra'.
  const m = String(display).match(/(\d+)(?:'?\s*\+\s*(\d+))?/);
  if (!m) return 0;
  // Add main minute + stoppage minutes.
  return Number(m[1] || 0) + Number(m[2] || 0);
}

// athlete(): the player's display name (or short name) from a participant, else undefined.
const athlete = (p: any): string | undefined => p?.athlete?.displayName || p?.athlete?.shortName || undefined;

// LINEUP GRID: convert ESPN's position names + the formation string into pitch coordinates (gridY
// row, gridX column).
/* ------------------------------ lineup grid ------------------------------ */
/**
 * Turn ESPN's per-player position ("Center Left Defender", "Defensive
 * Midfielder", …) + the team formation ("4-2-3-1") into pitch grid coordinates
 * the LineupPitch renderer understands: `gridY` = row (1 = keeper, ascending
 * toward the opponent goal), `gridX` = 1..N slot within that row, left→right.
 *
 * ESPN's own `formationPlace` is a fixed positional code, not row-ordered, so
 * we instead rank each outfielder by how advanced their position is, then slice
 * that ordering into the bands the formation string declares (e.g. 4-2-3-1 ->
 * rows of 4, 2, 3, 1). Because ESPN's position vocabulary and the formation
 * counts are consistent, the slice lands each player in the right band.
 */
// positionName: lowercase position text (displayName / name / abbreviation).
function positionName(p: any): string {
  return String(p?.position?.displayName || p?.position?.name || p?.position?.abbreviation || "").toLowerCase();
}

// depthRank: how far forward a player plays: keeper 0, defender 1, defensive mid 2, midfield 3,
// attacking mid/winger 4, forward 5; unknown -> 3.
/** Rank by depth from own goal: keeper 0 → forward 5. */
function depthRank(p: any): number {
  const n = positionName(p);
  if (n.includes("keeper")) return 0;
  if (n.includes("forward") || n.includes("striker")) return 5;
  if (n.includes("attacking mid") || n.includes("winger") || n.includes("wing")) return 4;
  if (n.includes("defensive mid")) return 2;
  if (n.includes("midfield")) return 3;
  if (n.includes("defender") || n.includes("back")) return 1;
  // Unknown position -> treat as central midfield.
  return 3; // unknown -> treat as central midfield
}

// horizRank: left (-2) to right (+2); 'center left' = -1, 'center right' = +1, unknown 0.
/** Rank left(−2)→right(+2) from the position name. */
function horizRank(p: any): number {
  const n = positionName(p);
  const center = n.includes("center") || n.includes("centre");
  if (n.includes("left")) return center ? -1 : -2;
  if (n.includes("right")) return center ? 1 : 2;
  return 0;
}

// buildLineup(roster): turn ESPN's roster array into LineupPlayer[] with gridX/gridY.
function buildLineup(roster: any[]): LineupPlayer[] {
  // Starters only.
  const starters = (roster ?? []).filter((p) => p.starter);
  // No starters -> empty lineup.
  if (!starters.length) return [];

  // The goalkeeper(s) = depth rank 0.
  const gk = starters.filter((p) => depthRank(p) === 0);
  // Outfield players sorted by depth, ties by ESPN's formationPlace.
  const outfield = starters
    .filter((p) => depthRank(p) !== 0)
    .sort((a, b) => depthRank(a) - depthRank(b) || Number(a.formationPlace ?? 0) - Number(b.formationPlace ?? 0));

  // toPlayer: map an ESPN player to our LineupPlayer shape, with a grid position.
  const toPlayer = (p: any, gridX: number, gridY: number): LineupPlayer => ({
    // Shirt number.
    number: Number(p.jersey ?? 0),
    positionId: 0,
    starter: true,
    // Name; photo = first jersey image URL; pos = abbreviation (e.g. 'CB').
    name: p?.athlete?.displayName || p?.athlete?.shortName,
    photo: p?.jerseyImages?.find((j: any) => j?.href)?.href,
    pos: p?.position?.abbreviation,
    gridX,
    gridY,
  });

  // Start with the keeper at grid (1,1).
  const out: LineupPlayer[] = gk.map((p) => toPlayer(p, 1, 1));

  // Band sizes come from the formation text ('4-2-3-1' -> [4,2,3,1]); `__formation` was attached to
  // roster[0] by playersOf().
  // Band sizes from the formation string; fall back to one band per depth tier.
  // The attached formation string (or undefined).
  const teamFormation = roster?.[0]?.__formation as string | undefined;
  // Split on non-digits, drop empties, convert to numbers, keep positives.
  let bands = String(teamFormation ?? "")
    .split(/[^0-9]+/)
    .filter(Boolean)
    .map(Number)
    .filter((n) => n > 0);
  // If the bands don't add up to the number of outfield players...
  if (bands.reduce((s, n) => s + n, 0) !== outfield.length) {
    // ...the formation is missing/inconsistent: group by depth tier instead.
    // Formation missing/inconsistent — group by depth tier instead.
    bands = [];
    let prev = -1;
    for (const p of outfield) {
      const d = depthRank(p);
      if (d !== prev) bands.push(0);
      bands[bands.length - 1]++;
      prev = d;
    }
  }

  // i = how many outfield players are already placed.
  let i = 0;
  // For each band: take the next `size` players from the depth-sorted list...
  bands.forEach((size, bandIdx) => {
    // ...order them left to right by horizRank...
    const rowPlayers = outfield.slice(i, i + size).sort((a, b) => horizRank(a) - horizRank(b));
    // ...and give them gridX = column (1..N) and gridY = band index + 2 (row 1 is the keeper).
    rowPlayers.forEach((p, col) => out.push(toPlayer(p, col + 1, bandIdx + 2)));
    // Advance the cursor.
    i += size;
  });
  // Return keeper + outfield.
  return out;
}

// SHAPING: build our own types from ESPN's response.
/* ------------------------------ shaping ------------------------------ */

// EspnDetail: what getEspnDetail returns (game id, timeline events, LiveDetail, corners [home,
// away], yellow cards [home, away]).
export interface EspnDetail {
  gameId: string;
  events: MatchEvent[];
  live: LiveDetail;
  corners: [number, number];
  yellowCards: [number, number];
}

// getEspnDetail: fetch + shape everything for one TxLINE fixture; null if the game can't be
// resolved or ESPN is unreachable.
/**
 * Fetch + shape the full real match detail for a TxLINE fixture from ESPN.
 * Returns null when the game can't be resolved (unknown date/teams) or ESPN is
 * unreachable — the caller then falls back to TxLINE-only / synthesized detail.
 */
// Parameters: kickoff date, team names, and options (is it live? status, proofDepth, base live
// detail to inherit meta from).
export async function getEspnDetail(
  dateIso: string,
  homeName: string,
  awayName: string,
  opts: { live: boolean; status: MatchStatus; proofDepth?: number; baseLive?: LiveDetail },
): Promise<EspnDetail | null> {
  // Step 1: find the ESPN game id.
  const gameId = await resolveGameId(dateIso, homeName, awayName);
  // No game -> give up (caller falls back).
  if (!gameId) return null;

  // Step 2: fetch the match summary; live matches use the short TTL, finished the long one.
  const summary = await fetchJson(`${BASE}/summary?event=${gameId}`, opts.live ? TTL_LIVE : TTL_FINISHED);
  // No summary -> give up.
  if (!summary) return null;

  // Step 3: map ESPN team ids to OUR home/away by NAME (TxLINE decides who is 'home', not ESPN).
  // Resolve each ESPN team id -> MatchPulse home/away by NAME (TxLINE decides
  // which side is "home", not ESPN's own designation).
  const competitors = summary?.header?.competitions?.[0]?.competitors ?? [];
  const sideById = new Map<string, "home" | "away">();
  for (const c of competitors) {
    const name = c?.team?.displayName ?? "";
    if (namesMatch(name, homeName)) sideById.set(String(c?.team?.id), "home");
    else if (namesMatch(name, awayName)) sideById.set(String(c?.team?.id), "away");
  }
  // sideOf(teamId): 'home' | 'away' | undefined.
  const sideOf = (teamId: unknown): "home" | "away" | undefined => sideById.get(String(teamId));

  // TIMELINE + FEED from keyEvents.
  // ---- timeline + play-by-play feed from keyEvents ----
  // timeline = goals/cards for the score timeline; feed = richer play-by-play rows.
  const timeline: MatchEvent[] = [];
  const feed: FeedEvent[] = [];
  // Copy and sort the events by minute (clock text parsed with parseClock).
  const evs = [...(summary?.keyEvents ?? [])].sort((a, b) => parseClock(a?.clock?.displayValue) - parseClock(b?.clock?.displayValue));

  // Walk the events in order.
  for (const e of evs) {
    // Minute, side, lower-cased type text, free text, and participants (players involved).
    const min = parseClock(e?.clock?.displayValue);
    const side = sideOf(e?.team?.id);
    const typeText = String(e?.type?.text ?? "").toLowerCase();
    const text = String(e?.text ?? "");
    const parts = e?.participants ?? [];

    // GOAL: a scoring play, or type text containing 'goal' unless the text says disallowed / no
    // goal / cancelled.
    if (e?.scoringPlay || (/goal/.test(typeText) && !/disallowed|no goal|cancel/i.test(text))) {
      // Own goal if the type or the text says so.
      const own = /own goal/i.test(typeText) || /own goal/i.test(text);
      // Penalty goal?
      const pen = /penalty/i.test(typeText);
      // Scorer is participant 0...
      const scorer = athlete(parts[0]);
      // ...assist is participant 1 (none for own goals).
      const assist = own ? undefined : athlete(parts[1]);
      // Add to the timeline.
      timeline.push({ minute: min, type: "goal", team: side, player: scorer });
      // Add to the feed: kind 'penalty' or 'goal'; detail = 'Scorer · OG · assist X' (joined with '
      // · ').
      feed.push({
        minute: min,
        kind: pen ? "penalty" : "goal",
        team: side,
        detail: [scorer, own ? "OG" : "", assist ? `assist ${assist}` : ""].filter(Boolean).join(" · ") || undefined,
      });
    } else if (/red card|second yellow/.test(typeText)) {
      // RED CARD (or a second yellow): timeline + feed rows.
      timeline.push({ minute: min, type: "red", team: side, player: athlete(parts[0]) });
      feed.push({ minute: min, kind: "red", team: side, detail: athlete(parts[0]) });
    } else if (/yellow card/.test(typeText)) {
      // YELLOW CARD.
      timeline.push({ minute: min, type: "yellow", team: side, player: athlete(parts[0]) });
      feed.push({ minute: min, kind: "yellow", team: side, detail: athlete(parts[0]) });
    } else if (/substitution/.test(typeText)) {
      // SUBSTITUTION: participants[0] comes on, participants[1] goes off.
      // participants[0] comes on, participants[1] goes off.
      feed.push({ minute: min, kind: "sub", team: side, detail: [athlete(parts[0]), athlete(parts[1])].filter(Boolean).join(" ⇄ ") || undefined });
    } else if (/\bvar\b|video review/.test(typeText)) {
      // VAR / video review event.
      feed.push({ minute: min, kind: "var", team: side, detail: e?.text || undefined });
    }
  }

  // Add broadcast-style markers: kick-off at 0'...
  // Broadcast-style markers.
  const markers: FeedEvent[] = [{ minute: 0, kind: "kickoff" }];
  // ...half-time at 45' once a second-half event exists or the match is finished...
  const hadSecondHalf = opts.status === "finished" || evs.some((e) => parseClock(e?.clock?.displayValue) > 45);
  if (hadSecondHalf) markers.push({ minute: 45, kind: "halftime" });
  // ...and full-time at 90' for finished matches.
  if (opts.status === "finished") markers.push({ minute: 90, kind: "fulltime" });
  // Merge markers and events, sorted by minute.
  const feedAll = [...markers, ...feed].sort((a, b) => a.minute - b.minute);

  // PER-TEAM STATISTICS from the boxscore.
  // ---- per-team statistics from boxscore ----
  const boxTeams = summary?.boxscore?.teams ?? [];
  // statFor(side): returns a lookup function name -> number for that team.
  const statFor = (side: "home" | "away") => {
    // Find that team's block.
    const entry = boxTeams.find((t: any) => sideOf(t?.team?.id) === side);
    // Map of stat name -> value.
    const map = new Map<string, number>();
    for (const s of entry?.statistics ?? []) {
      // Parse displayValue/value as a number (strip a '%' sign).
      const v = parseFloat(String(s?.displayValue ?? s?.value ?? "").replace("%", ""));
      // Store the number (0 if it isn't finite).
      map.set(String(s?.name), Number.isFinite(v) ? v : 0);
    }
    // Return the lookup (missing stats -> 0).
    return (name: string) => map.get(name) ?? 0;
  };
  // sh = home stats lookup; sa = away stats lookup.
  const sh = statFor("home");
  const sa = statFor("away");

  // LINEUPS: attach the formation onto roster[0] so buildLineup() can read it (a small trick to
  // pass it through).
  // ---- lineups (attach formation onto roster[0] for the band parser) ----
  // Rosters for both teams.
  const rosters = summary?.rosters ?? [];
  // rosterFor(side): find that side's roster.
  const rosterFor = (side: "home" | "away") => rosters.find((r: any) => sideOf(r?.team?.id) === side);
  // playersOf: copy the roster and tag its first player with the formation text.
  const playersOf = (ro: any): any[] => {
    if (!ro?.roster?.length) return [];
    const players = ro.roster.slice();
    if (players[0]) players[0] = { ...players[0], __formation: ro.formation };
    return players;
  };
  const homeRoster = rosterFor("home");
  const awayRoster = rosterFor("away");
  // Build both starting XIs.
  const homeXI = buildLineup(playersOf(homeRoster));
  const awayXI = buildLineup(playersOf(awayRoster));
  // Only produce a lineup if BOTH teams have players.
  const lineup =
    homeXI.length && awayXI.length
      ? { home: homeXI, away: awayXI, formationHome: homeRoster?.formation, formationAway: awayRoster?.formation }
      : undefined;

  // Possession: ESPN's possessionPct for both sides.
  const pH = sh("possessionPct");
  const pA = sa("possessionPct");
  // Home possession % = share of the two values (50 fallback / base value if ESPN gave none).
  const possHome = pH || pA ? Math.round((pH / ((pH + pA) || 100)) * 100) : opts.baseLive?.possession.home ?? 50;
  // Shots on target...
  const onTH = sh("shotsOnTarget");
  const onTA = sa("shotsOnTarget");
  // 'Danger' share = share of shots on target (falls back to possession).
  const dangerHome = onTH + onTA > 0 ? Math.round((onTH / (onTH + onTA)) * 100) : possHome;

  // Assemble the LiveDetail the UI understands, marked source: 'espn'.
  const live: LiveDetail = {
    // Feed rows incl. markers.
    events: feedAll,
    possession: { home: possHome, away: 100 - possHome },
    danger: { home: dangerHome, away: 100 - dangerHome },
    shots: { home: sh("totalShots"), away: sa("totalShots"), onTargetHome: onTH, onTargetAway: onTA },
    // ESPN's 'fouls committed' are stored in the freeKicks field (the UI relabels it 'Fouls' for
    // ESPN).
    freeKicks: { home: sh("foulsCommitted"), away: sa("foulsCommitted") },
    // No substitution list is built here (subs appear in the feed).
    subs: [],
    redCards: { home: sh("redCards"), away: sa("redCards") },
    lineup,
    // Meta (weather/pitch/venue) inherited from the base live detail if available.
    meta: opts.baseLive?.meta ?? {},
    proofDepth: opts.proofDepth,
    source: "espn",
  };

  // Return the shaped result (timeline sorted by minute).
  return {
    gameId,
    events: timeline.sort((a, b) => a.minute - b.minute),
    live,
    // Corners [home, away] and yellow cards [home, away] feed the UI's real totals.
    corners: [sh("wonCorners"), sa("wonCorners")],
    yellowCards: [sh("yellowCards"), sa("yellowCards")],
  };
}
