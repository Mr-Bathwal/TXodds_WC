// FILE: src/lib/leaderboard.ts - THE LEADERBOARD DATA
// HONEST NOTE (say this first if asked): the 20 'competitors' are a DETERMINISTIC FAKE FIELD
// generated from handles with a seeded random; only YOUR row is real
// (your local bankroll). A real leaderboard needs a backend that aggregates everyone's anchored
// predictions.
// KEYWORDS: seeded pseudo-random (FNV-1a + sin), deterministic mock data, sorting with tie-break,
// merging the user into the field.
// 'use client'.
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

// The doc comment below explains it: a seeded demo field merged with the user's real score.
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
  const rows = [...field, { ...user, isUser: true }];
  // Sort by points descending; tie-break on accuracy.
  rows.sort((a, b) => b.points - a.points || b.accuracy - a.accuracy);
  // Rank = position + 1.
  return rows.map((r, i) => ({ ...r, rank: i + 1 }));
}
