// FILE: src/lib/leaderboard.ts - THE LEADERBOARD DATA
// HONEST NOTE (say this first if asked): the 20 'competitors' are a DETERMINISTIC FAKE FIELD
// generated from handles with a seeded random; only YOUR row is real
// (your local bankroll). A real leaderboard needs a backend that aggregates everyone's anchored
// predictions.
// KEYWORDS: seeded pseudo-random (FNV-1a + sin), deterministic mock data, sorting with tie-break,
// merging the user into the field.
// 'use client'.
// CROSS-Q (brief): WHY a seeded fake field?  A: there is no backend to aggregate real players, and
// a board of one looks empty; seeding from the handle gives the SAME 20 rivals on every load (no
// flicker, no hydration mismatch). WHY sort by points then accuracy?  A: a deterministic tie-break
// so equal scores don't reshuffle between renders. WHY merge the user into the same array?  A: one
// sort gives a consistent rank for everybody, including you.
"use client";

// Deterministic helpers: fnv1a (string -> number) and seededRandom (number -> [0,1)).
import { fnv1a, seededRandom } from "@/lib/utils";

// One row of the table.
export interface LeaderRow {
  rank: number;
  name: string;
  points: number;
  accuracy: number; // 0..1
  streak: number;
  isUser?: boolean;
}

// The comment above explains it: a seeded demo field merged with the user's real score.
/**
 * Demo competitive field. In a full build these come from the settlement
 * backend aggregating every anchored prediction; for the hackathon demo we seed
 * a believable field deterministically and merge the user's real score in.
 */
// Fake player handles.
const HANDLES = [
  "goalmachine", "xg_wizard", "midfieldmaestro", "onthevolley", "tikitaka",
  "cleansheet", "stoppage_time", "golazo", "false9", "counterpress",
  "poacher", "libero", "catenaccio", "totalfootball", "nutmeg_king",
  "hattrick_hero", "setpiece_sam", "var_check", "extra_time", "penalty_box",
];

// seededField: builds a score / accuracy / streak for each handle from a hash of its name - same
// name -> same numbers on every load.
function seededField(): Omit<LeaderRow, "rank">[] {
  return HANDLES.map((name) => {
    // Seed from the handle.
    const seed = fnv1a(name);
    // Bankroll balances — a believable field around/above the 10k starting stack.
    // Points 6,000-32,000 (a field around the 10k starting bankroll).
    // Points range 6,000-32,000 (around the 10,000 starting bankroll); accuracy 40-85%; streak 0-5
    // - all derived from the handle's hash.
    const points = 6_000 + Math.floor(seededRandom(seed) * 26_000);
    // Accuracy 40-85%.
    const accuracy = 0.4 + seededRandom(seed + 11) * 0.45;
    // Streak 0-5.
    const streak = Math.floor(seededRandom(seed + 23) * 6);
    return { name, points, accuracy, streak };
  });
}

// buildLeaderboard: add the real user to the field, sort and number the rows.
export function buildLeaderboard(user: {
  name: string;
  points: number;
  accuracy: number;
  streak: number;
}): LeaderRow[] {
  const field = seededField();
  // Append the user's row (isUser: true).
  // Concatenate the field and the real user row, then sort with a tie-break.
  const rows = [...field, { ...user, isUser: true }];
  // Sort by points descending; tie-break on accuracy.
  rows.sort((a, b) => b.points - a.points || b.accuracy - a.accuracy);
  // Rank = position + 1.
  return rows.map((r, i) => ({ ...r, rank: i + 1 }));
}
