// =====================================================================================
// FILE: src/lib/format.ts  -  PURE DISPLAY HELPERS (kickoff time text, implied probability, odds
// formatting)
// =====================================================================================
// KEYWORDS: pure functions (no side effects), Date + toLocaleString (user's locale), decimal odds
// -> implied probability = 1/odds.
/** Display helpers for dates, odds and on-chain values. */

// formatKickoff(iso): turn an ISO date string into human text depending on how far away it is.
export function formatKickoff(iso: string): string {
  // Parse the ISO string into a Date.
  const d = new Date(iso);
  // Current time in ms.
  const now = Date.now();
  // Minutes from now until kickoff (negative = already started); 60_000 ms = 1 minute.
  const diffMin = Math.round((d.getTime() - now) / 60_000);
  // Less than an hour away -> 'in 25m'.
  if (diffMin > 0 && diffMin < 60) return `in ${diffMin}m`;
  // Within 24 hours (1440 min) -> just the clock time, e.g. '8:30 PM'.
  if (diffMin >= 60 && diffMin < 1440) {
    // toLocaleTimeString(undefined, ...) uses the viewer's locale/timezone.
    return d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  }
  // Within about a week (6 days) -> weekday + time; beyond that a full date. Reason: a bare weekday
  // for a match months away would be mistaken for this week.
  // Within the week a weekday is unambiguous; beyond that show the date —
  // "Wed 8:30 PM" for a match two months out reads as *this* Wednesday.
  // Math.abs also covers recently-started matches (negative diff).
  if (Math.abs(diffMin) < 6 * 1440) {
    return d.toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" });
  }
  // Otherwise 'Jun 14, 8:30 PM' style.
  return d.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

// impliedProb: probability implied by decimal odds = 1 / odds, as a rounded percentage (odds 2.00
// -> 50%). NOTE: includes the bookmaker margin, so the three outcomes add up to a bit over 100%.
/** Decimal odds -> implied probability %. */
export function impliedProb(odds: number): number {
  // Round to a whole percent.
  return Math.round((1 / odds) * 100);
}

// formatOdds: always two decimals (2 -> '2.00').
export function formatOdds(odds: number): string {
  return odds.toFixed(2);
}
