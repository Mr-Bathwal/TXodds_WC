// =====================================================================================
// FILE: src/lib/matchStats.ts  -  SIMULATED MATCH STATISTICS + MOMENTUM SERIES (deterministic,
// seeded by fixture id)
// =====================================================================================
// KEYWORDS: deterministic mock data (fnv1a seed + seededRandom), values scale with match progress t
// = minute/90 so they 'grow' live, coherence rules (shots >= goals + 1, on-target >= goals),
// possession 'chasing' adjustment, random walk with mean reversion + goal spikes (momentum).
// HONEST NOTE: EVERYTHING in this file is synthetic. It makes the stats and the demo momentum view
// look plausible; it is not read from any feed. (When a live provider supplies real stats, the UI
// prefers those - see StatsPanel / LiveDetail.)
// CROSS-Q: WHY seeded?  A: same match -> same numbers on reload, and they don't flicker between
// renders. WHY gate by minute?  A: the numbers must grow as the match progresses and be 0-ish at
// kickoff.
// fnv1a (string -> number hash) and seededRandom (number -> repeatable [0,1)).
import { fnv1a, seededRandom } from "@/lib/utils";
// Fixture type (type-only import).
import type { Fixture } from "@/lib/txline";

/**
 * Deterministic match statistics + momentum series derived from a fixture.
 * Everything is seeded by fixture id and gated by the current minute, so the
 * numbers evolve live during a match, stay consistent across reloads, and are
 * always coherent with the scoreline (goals spike momentum, shots >= goals).
 * When the live TxLINE stats feed is wired in, this module is the only thing
 * that changes.
 */
// MatchStats: possession (home %), shots, on target, corners, fouls and xG - pairs are [home,
// away].

export interface MatchStats {
  possessionHome: number; // 0..100
  shots: [number, number];
  onTarget: [number, number];
  corners: [number, number];
  fouls: [number, number];
  xg: [number, number];
// MomentumPoint: dominance for one minute: -1 (away) .. +1 (home); `goal` marks the side that
// scored that minute.
}

/** Momentum sample per minute: -1 (away dominance) .. +1 (home dominance). */
export interface MomentumPoint {
  minute: number;
  value: number;
  // goalMinutes: minutes of the goals of one side (from the fixture's event list).
  goal?: "home" | "away";
// Keep goal events for that side...
}

// ...and return just the minutes.
function goalMinutes(fixture: Fixture, team: "home" | "away"): number[] {
  return fixture.events
    .filter((e) => e.type === "goal" && e.team === team)
    // computeStats: build the stats object for a fixture.
    .map((e) => e.minute);
// Seed from the fixture id so the same match always yields the same numbers.
}
// Current minute (0 if not started).

// Match progress between 0 and 1 (at least 1 minute so early values aren't all 0).
export function computeStats(fixture: Fixture): MatchStats {
  const seed = fnv1a(`stats-${fixture.id}`);
  // Goals so far.
  const minute = fixture.minute ?? 0;
  const t = Math.max(minute, 1) / 90; // match progress 0..1

  // Possession: base 44-56%, nudged toward the team that is behind (chasing the game: 2.5 points
  // per goal of difference), clamped to 32-68%.
  const homeGoals = fixture.homeScore;
  const awayGoals = fixture.awayScore;

  // Possession tilts slightly toward whoever is behind (chasing the game).
  const basePoss = 44 + seededRandom(seed) * 12;
  // scale(base, i): grows with progress t; the seeded term adds small variation.
  const chase = (awayGoals - homeGoals) * 2.5;
  const possessionHome = Math.round(Math.min(68, Math.max(32, basePoss + chase)));

  // Shots: at least goals + 1 (a scoring team must have shot), otherwise scaled by progress.
  const scale = (base: number, i: number) =>
    Math.round(base * t + seededRandom(seed + i) * 3 * t);
// On target: at least the number of goals, else 30-50% of the shots.

  const shotsHome = Math.max(homeGoals + 1, scale(11, 1)) ;
  const shotsAway = Math.max(awayGoals + 1, scale(9, 2));
  // Return the pairs [home, away].
  const onTargetHome = Math.max(homeGoals, Math.round(shotsHome * (0.3 + seededRandom(seed + 3) * 0.2)));
  const onTargetAway = Math.max(awayGoals, Math.round(shotsAway * (0.3 + seededRandom(seed + 4) * 0.2)));

  return {
    possessionHome,
    // xG (expected goals): roughly 0.7 per goal + 0.12 per shot on target + small noise, to two
    // decimals (the leading + converts the toFixed string back to a number).
    shots: [shotsHome, shotsAway],
    onTarget: [onTargetHome, onTargetAway],
    corners: [scale(6, 5), scale(5, 6)],
    fouls: [scale(9, 7), scale(10, 8)],
    xg: [
      +(homeGoals * 0.7 + onTargetHome * 0.12 + seededRandom(seed + 9) * 0.3).toFixed(2),
      +(awayGoals * 0.7 + onTargetAway * 0.12 + seededRandom(seed + 10) * 0.3).toFixed(2),
    // computeMomentum: a per-minute dominance series for minutes 1..current.
    ],
  // Seed from the fixture id.
  };
}
// Not started -> empty series.

export function computeMomentum(fixture: Fixture): MomentumPoint[] {
  // Minutes of the home goals...
  const seed = fnv1a(`momentum-${fixture.id}`);
  // ...and of the away goals.
  const minute = fixture.minute ?? 0;
  if (minute < 1) return [];
// Output series.

  // drift = current random-walk value.
  const homeG = goalMinutes(fixture, "home");
  // Every minute up to the current one (max 90).
  const awayG = goalMinutes(fixture, "away");
// Random walk with mean reversion: add a small random step and shrink by 8% each minute so it
// doesn't wander off.

  const points: MomentumPoint[] = [];
  let drift = 0;
  for (let m = 1; m <= Math.min(minute, 90); m++) {
    // Pressure around goals: build-up 3 minutes before and surge 4 minutes after, strongest at the
    // goal minute (triangle shape).
    // Random walk with mild mean reversion...
    drift += (seededRandom(seed + m) - 0.5) * 0.35;
    // Home goals push the value up...
    drift *= 0.92;
    let v = drift;
    // ...plus pressure spikes around goals (build-up before, surge after).
    for (const g of homeG) {
      // ...away goals push it down.
      const d = m - g;
      if (d >= -3 && d <= 4) v += (1 - Math.abs(d) / 5) * 0.9;
    }
    for (const g of awayG) {
      // Clamp the value to [-1, 1].
      const d = m - g;
      // Mark the goal minute with the scoring side.
      if (d >= -3 && d <= 4) v -= (1 - Math.abs(d) / 5) * 0.9;
    }
    const p: MomentumPoint = { minute: m, value: Math.max(-1, Math.min(1, v)) };
    if (homeG.includes(m)) p.goal = "home";
    // Return the series.
    if (awayG.includes(m)) p.goal = "away";
    points.push(p);
  }
  return points;
}
