// =====================================================================================
// FILE: src/lib/lineups.ts  -  SIMULATED LINEUPS (formation, 11 players with fake surnames and
// ratings) + SIMULATED HEAD-TO-HEAD HISTORY
// =====================================================================================
// KEYWORDS: deterministic mock data (fnv1a seed + seededRandom), formation string '4-3-3' -> rows
// of players, x = share across the pitch width, row = depth (0 GK -> attack), rating derived from
// team form, 'star' = best-rated player, H2H = seeded fake past meetings.
// HONEST NOTE: player NAMES come from a fixed pool of 40 generic surnames; ratings and H2H meetings
// are generated numbers. Nothing here comes from a real lineup/history source - LineupPitch can
// overlay real players when the live feed provides them.
// CROSS-Q: WHY deterministic?  A: the same match must show the same XI on every reload (no flicker)
// and the ratings must agree with the scoreline (a team that is winning rates higher).
// fnv1a (string -> number) and seededRandom (number -> repeatable [0,1)).
import { fnv1a, seededRandom } from "@/lib/utils";
// Fixture type.
import type { Fixture } from "@/lib/txline";

/**
 * Deterministic lineups, player ratings and head-to-head history — the
 * SofaScore feature set, generated from the fixture seed so it's stable across
 * reloads and coherent with the match state. Swaps for the real TxLINE
 * lineups feed when available.
 */

// PlayerSlot: one player on the pitch.
export interface PlayerSlot {
  number: number;
  name: string;
  // role: GK / DF / MF / FW.
  role: string; // GK / DF / MF / FW
  // rating: 0 before the match starts, else about 5.6-9.4.
  rating: number; // 5.8 .. 9.4
  // star: true for the best-rated player.
  star: boolean; // best on pitch
  // x: horizontal position 0-100 across the pitch width (left to right).
  x: number; // 0..100 across pitch width
  // row: depth line - 0 = goalkeeper, increasing toward attack.
  row: number; // 0 = GK, increasing toward attack
}

// Lineup: formation text, the 11 players, and the total number of rows (incl. the keeper).
export interface Lineup {
  formation: string;
  players: PlayerSlot[];
  rows: number; // total rows incl. GK
}

// FORMATIONS: the four formations the simulator picks from (`as const` makes it a readonly tuple of
// literals).
const FORMATIONS = ["4-3-3", "4-2-3-1", "4-4-2", "3-5-2"] as const;

// SURNAMES: pool of generic names for the simulated players.
const SURNAMES = [
  "Silva", "García", "Müller", "Rossi", "Kovač", "Sato", "Diallo", "Haddad",
  "Novak", "Peeters", "Jensen", "Costa", "Nkosi", "Ivanov", "Ramos", "Dubois",
  "Okafor", "Yamada", "Fernández", "Schmidt", "Moreau", "Bianchi", "Petrov",
  "Kim", "Traoré", "Vargas", "Berg", "Santos", "Ali", "Mensah", "Castro",
  "Weber", "Tanaka", "Osei", "Lopez", "Nagy", "Amrani", "Vidal", "Klein", "Fofana",
] as const;

// pickName: choose a name not used yet in this team (the `used` set holds taken indexes).
function pickName(seed: number, used: Set<number>): string {
  // Try up to 40 seeded picks...
  for (let i = 0; i < 40; i++) {
    // ...each a repeatable index into the pool.
    const idx = Math.floor(seededRandom(seed + i * 31) * SURNAMES.length);
    // Free slot -> mark used and return it.
    if (!used.has(idx)) {
      used.add(idx);
      return SURNAMES[idx];
    }
  }
  // All 40 picks collided (very unlikely): fall back to a seed-based index (a duplicate name is
  // possible).
  return SURNAMES[seed % SURNAMES.length];
}

// computeLineup(fixture, side): the full XI for one team.
export function computeLineup(fixture: Fixture, side: "home" | "away"): Lineup {
  // The team object (home or away).
  const team = fixture[side];
  // Seed from fixture id + team code: stable per match and team, different between teams.
  const seed = fnv1a(`lineup-${fixture.id}-${team.code}`);
  // Pick a formation from the list with the seed.
  const formation = FORMATIONS[Math.floor(seededRandom(seed) * FORMATIONS.length)];
  // '4-3-3' -> [4, 3, 3] players per line (defence, midfield, attack).
  const rows = formation.split("-").map(Number); // e.g. [4,3,3]

  // Names used so far.
  const used = new Set<number>();
  // Output array.
  const players: PlayerSlot[] = [];

  // Ratings only mean something once the match is underway.
  // Ratings only meaningful once the match is underway.
  const rated = fixture.status !== "scheduled";
  // Goals this team scored...
  const scored = side === "home" ? fixture.homeScore : fixture.awayScore;
  // ...and conceded.
  const conceded = side === "home" ? fixture.awayScore : fixture.homeScore;
  // Team performance nudges every rating: base 6.7 + 0.25 per goal of difference.
  // Team performance nudges the whole XI's ratings.
  const teamForm = 6.7 + (scored - conceded) * 0.25;

  // mkRating(i): 0 if pre-match, else form +/- random (about +-0.8), rounded to 1 decimal and
  // clamped to 5.6-9.4.
  const mkRating = (i: number) => {
    if (!rated) return 0;
    const r = teamForm + (seededRandom(seed + 100 + i) - 0.5) * 1.6;
    return Math.min(9.4, Math.max(5.6, +r.toFixed(1)));
  };

  // Goalkeeper first: shirt 1, centred (x = 50), row 0.
  // GK
  players.push({
    number: 1,
    name: pickName(seed + 1, used),
    role: "GK",
    rating: mkRating(0),
    star: false,
    x: 50,
    row: 0,
  });

  // Outfield players are numbered from 2.
  let num = 2;
  // For each line of the formation...
  rows.forEach((count, rowIdx) => {
    // ...place `count` players...
    for (let i = 0; i < count; i++) {
      // ...evenly spaced across the width: (i+1)/(count+1) * 100 leaves margins on both sides.
      const x = ((i + 1) / (count + 1)) * 100;
      players.push({
        number: num,
        name: pickName(seed + num * 7, used),
        // Role by line: first line = defenders, last line = forwards, the middle ones midfielders.
        role: rowIdx === 0 ? "DF" : rowIdx === rows.length - 1 ? "FW" : "MF",
        rating: mkRating(num),
        star: false,
        x,
        // row index = line number + 1 (the keeper is row 0).
        row: rowIdx + 1,
      });
      num++;
    }
  });

  // Once rated, mark the best-rated player as the star (reduce keeps the higher rating).
  if (rated) {
    const best = players.reduce((a, b) => (b.rating > a.rating ? b : a), players[0]);
    best.star = true;
  }

  // Return the lineup; rows = outfield lines + the keeper line.
  return { formation, players, rows: rows.length + 1 };
}

// HEAD-TO-HEAD (SIMULATED).
/* ---------------- Head-to-head ---------------- */

// H2HMeeting: one past game (label, codes, score).
export interface H2HMeeting {
  label: string; // e.g. "WC 2022 · Group stage"
  homeCode: string;
  awayCode: string;
  homeScore: number;
  awayScore: number;
}

// H2HSummary: meetings list plus win/draw tallies from the CURRENT home team's perspective.
export interface H2HSummary {
  meetings: H2HMeeting[];
  homeWins: number;
  draws: number;
  awayWins: number;
}

// Fake competition names cycled through the meetings.
const COMPETITIONS = [
  "World Cup 2022",
  "Continental Cup 2024",
  "WC Qualifier 2025",
  "Friendly 2025",
  "Nations League 2024",
] as const;

// computeH2H: generate 4-5 fake past meetings between the two teams.
export function computeH2H(fixture: Fixture): H2HSummary {
  // Seed from the two team codes sorted alphabetically, so Team A vs B and B vs A give the same
  // history.
  const seed = fnv1a(`h2h-${[fixture.home.code, fixture.away.code].sort().join("-")}`);
  // Number of meetings: 4 or 5.
  const n = 4 + Math.floor(seededRandom(seed) * 2); // 4-5 meetings
  const meetings: H2HMeeting[] = [];
  // Tallies.
  let homeWins = 0;
  let draws = 0;
  let awayWins = 0;

  // For each meeting...
  for (let i = 0; i < n; i++) {
    // Who hosted that old match? (seeded coin flip).
    const flip = seededRandom(seed + i * 13) > 0.5; // who hosted
    // Goals of the 'home' side that day (0-3).
    const a = Math.floor(seededRandom(seed + i * 17) * 4);
    // Goals of the 'away' side that day (0-2) - slightly fewer, so hosts win more often.
    const b = Math.floor(seededRandom(seed + i * 23) * 3);
    // Team codes for that old match depending on who hosted.
    const homeCode = flip ? fixture.home.code : fixture.away.code;
    const awayCode = flip ? fixture.away.code : fixture.home.code;
    // Store the meeting.
    meetings.push({
      label: COMPETITIONS[i % COMPETITIONS.length],
      homeCode,
      awayCode,
      homeScore: a,
      awayScore: b,
    });
    // Tally from the current fixture's home team's perspective (flip the goals if they were the
    // away side that day).
    // Tally from the perspective of the current fixture's home team.
    const currHomeGoals = homeCode === fixture.home.code ? a : b;
    const currAwayGoals = homeCode === fixture.home.code ? b : a;
    if (currHomeGoals > currAwayGoals) homeWins++;
    else if (currHomeGoals < currAwayGoals) awayWins++;
    else draws++;
  }

  // Return meetings + tallies.
  return { meetings, homeWins, draws, awayWins };
}
