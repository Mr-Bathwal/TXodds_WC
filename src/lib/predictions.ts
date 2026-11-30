// =====================================================================================
// FILE: src/lib/predictions.ts  -  THE LOCAL "GAME ENGINE": BANKROLL, STAKES, SETTLEMENT, STATS
// =====================================================================================
// KEYWORDS: localStorage persistence, free-to-play points (not money), bankroll / stake / odds
// payout = stake x odds, auto-settlement of finished matches,
//           CustomEvent pub-sub ('matchpulse:predictions'), derived stats (accuracy, streaks),
// discriminated union switch.
// HONEST NOTES: everything here lives in the user's BROWSER (localStorage) - no server balance, so
// a user can edit it in DevTools; the top-up is effectively unlimited
// (cooldown 0 and BUST_THRESHOLD = Infinity are demo settings); settlement runs on the client when
// a fixture shows 'finished'; 'next_goal' bets are VOIDED (refunded),
// not graded.
// 'use client': localStorage and window events.
// CROSS-Q (brief): WHY localStorage?  A: no backend or accounts in this app; the file keeps a play-
// money bankroll plus the list of picks in the browser. HONEST NOTE: that makes balances/results
// editable by the user - the on-chain anchor only proves WHEN a pick was committed, not that the
// bankroll is honest. WHY versioned keys (.v1)?  A: a future shape change can use .v2 without
// crashing on old data. WHY a window event after every write?  A: lets every usePredictions()
// instance refresh without a Context provider. WHY payout = stake x odds?  A: standard decimal-odds
// maths; the stake is deducted at placement, so a win nets (odds - 1) x stake, a loss needs no
// further change. WHY push -> void?  A: over/under exactly on the line is a push in betting: stake
// refunded.
"use client";

// Types only (no runtime import): the Pick union and the Fixture / MatchResult shapes.
import type { Pick } from "@/lib/solana/commitment";
import type { Fixture, MatchResult } from "@/lib/txline";

// A saved prediction: the pick, the anchor info (hash, tx signature, explorer, simulated flag), the
// odds locked at commit, the stake, and its settlement state.
/** A committed prediction with its on-chain anchor and settlement state. */
export interface Prediction {
  id: string;
  fixtureId: string;
  matchLabel: string; // e.g. "ARG vs JPN"
  pick: Pick;
  createdAt: number;
  kickoff: string;
  /** SHA-256 of the commitment (what's anchored). */
  hash: string;
  /** On-chain anchor tx signature. */
  signature: string;
  explorer: string;
  cluster: string;
  simulated: boolean;
  /** Decimal odds captured at commit time — drives the payout. */
  oddsAtCommit: number;
  /** Points wagered (deducted from the bankroll). Return if correct = stake × odds. */
  stake: number;
  status: "pending" | "won" | "lost" | "void";
  points: number;
}

// localStorage keys (versioned).
// Storage keys (suffix v1 = schema version).
const KEY = "matchpulse.predictions.v1";
const BAL_KEY = "matchpulse.bankroll.v1";

// Free-to-play economy knobs: start with 10,000 points, minimum stake 10, top-up of 100,000.
/** Free-to-play economy knobs. */
export const START_BALANCE = 10_000;
export const MIN_STAKE = 10;
export const TOPUP_AMOUNT = 100_000; // Increased for demo
// Demo settings: cooldown removed and the 'bust' threshold set to Infinity so top-up is always
// allowed.
// Demo knobs: with cooldown 0 and BUST_THRESHOLD = Infinity, `canTopUp()` is ALWAYS true - the
// bankroll can be refilled at any time (HONEST NOTE: not a real economy).
const TOPUP_COOLDOWN = 0; // Removed cooldown for demo
const BUST_THRESHOLD = Infinity; // Always allow top up

interface Bankroll {
  balance: number;
  lastTopUp: number;
}

// emit(): broadcast a window event so every component using usePredictions refreshes (a simple pub-
// sub).
function emit() {
  window.dispatchEvent(new Event("matchpulse:predictions"));
}

// ---- bankroll ----
/* ------------------------------ bankroll ------------------------------ */

// loadBankroll: read { balance, lastTopUp } safely - SSR (no window), missing or corrupt JSON all
// fall back to the starting balance.
// SSR guard: `window` doesn't exist on the server, so return the default.
function loadBankroll(): Bankroll {
  if (typeof window === "undefined") return { balance: START_BALANCE, lastTopUp: 0 };
  // try/catch: corrupt JSON in storage must not crash the UI.
  try {
    const raw = localStorage.getItem(BAL_KEY);
    if (!raw) return { balance: START_BALANCE, lastTopUp: 0 };
    return JSON.parse(raw) as Bankroll;
  } catch {
    return { balance: START_BALANCE, lastTopUp: 0 };
  }
}

// Save and notify listeners.
// Every write is followed by emit() so open components refresh.
function saveBankroll(b: Bankroll): void {
  localStorage.setItem(BAL_KEY, JSON.stringify(b));
  emit();
}

// getBalance: never negative, rounded.
export function getBalance(): number {
  return Math.max(0, Math.round(loadBankroll().balance));
}

// adjustBalance: add a delta (negative = stake deducted) with a floor of 0.
export function adjustBalance(delta: number): void {
  const b = loadBankroll();
  // Math.max(0, ...) = the balance can never go negative.
  b.balance = Math.max(0, b.balance + delta);
  saveBankroll(b);
}

// canTopUp: always true with the demo constants above.
/** True if a top-up is allowed (daily, or any time when nearly bust). */
export function canTopUp(): boolean {
  const b = loadBankroll();
  return b.balance < BUST_THRESHOLD || Date.now() - b.lastTopUp >= TOPUP_COOLDOWN;
}

/** Millis until the next daily top-up (0 if available now). */
// Time left until the next top-up (0 in this demo).
export function topUpCooldownLeft(): number {
  const b = loadBankroll();
  if (b.balance < BUST_THRESHOLD) return 0;
  return Math.max(0, TOPUP_COOLDOWN - (Date.now() - b.lastTopUp));
}

// topUp: add TOPUP_AMOUNT to the balance.
export function topUp(): boolean {
  if (!canTopUp()) return false;
  const b = loadBankroll();
  b.balance += TOPUP_AMOUNT;
  b.lastTopUp = Date.now();
  saveBankroll(b);
  return true;
}

// ---- predictions ----
/* ------------------------------ predictions ------------------------------ */

// loadPredictions: parse the saved array (empty list on SSR or bad JSON).
export function loadPredictions(): Prediction[] {
  if (typeof window === "undefined") return [];
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "[]") as Prediction[];
  } catch {
    return [];
  }
}

// save: write the array and notify listeners.
function save(predictions: Prediction[]): void {
  localStorage.setItem(KEY, JSON.stringify(predictions));
  emit();
}

// addPrediction (PLACING A BET): deduct the stake now, then prepend the prediction to the list.
/** Place a bet: the stake is deducted from the bankroll and locked. */
// Order matters: deduct the stake first, then prepend the new prediction (newest first).
export function addPrediction(p: Prediction): void {
  adjustBalance(-p.stake);
  save([p, ...loadPredictions()]);
}

// pointsFor: payout for a correct call = stake x the odds locked in at commit time, rounded.
/** Payout for a correct call: stake × odds (odds captured at commit time). */
export function pointsFor(oddsAtCommit: number, stake = 100): number {
  return Math.round(stake * oddsAtCommit);
}

// isCorrect: grade ONE pick against the final result.
// Switch on the market type; TypeScript checks the switch is exhaustive (no default needed).
function isCorrect(pick: Pick, result: MatchResult): "won" | "lost" | "void" {
  switch (pick.market) {
    // 1X2: the pick must equal the final outcome.
    case "1x2":
      return pick.value === result.outcome ? "won" : "lost";
    // Over/under: exactly equal to the line is a PUSH -> void (stake refunded); otherwise compare
    // totalGoals to the line.
    case "over_under": {
      if (result.totalGoals === pick.line) return "void"; // push
      const over = result.totalGoals > pick.line;
      return (pick.value === "over") === over ? "won" : "lost";
    }
    // next_goal is not graded after the fact -> void (refund).
    // HONEST NOTE: next_goal picks are never graded after the fact; they always settle as 'void'
    // (refund) in this client code.
    case "next_goal":
      return "void"; // settled live elsewhere; not graded post-hoc
  }
}

// settlePending: grade every pending prediction whose fixture is FINISHED, credit the bankroll
// once, and persist.
/**
 * Settles any pending predictions whose match is now final, crediting the
 * bankroll for wins (stake × odds) and refunding voids. The stake was already
 * deducted when the bet was placed, so a loss needs no further adjustment.
 */
export function settlePending(fixtures: Fixture[]): { updated: Prediction[]; changed: boolean } {
  // Index fixtures by id for O(1) lookup.
  // Map for O(1) lookup instead of searching the array for every prediction.
  const byId = new Map(fixtures.map((f) => [f.id, f]));
  let changed = false;
  let credit = 0;
  // Map over saved predictions; leave anything not pending or not finished unchanged.
  const updated = loadPredictions().map((p) => {
    // Only pending predictions are graded; a settled prediction is never credited twice.
    if (p.status !== "pending") return p;
    const f = byId.get(p.fixtureId);
    // Wait until the fixture is 'finished' (live data keeps changing).
    if (!f || f.status !== "finished") return p;
    // Build the final result from the fixture's score (outcome, total goals).
    const result: MatchResult = {
      fixtureId: f.id,
      homeScore: f.homeScore,
      awayScore: f.awayScore,
      outcome: f.homeScore > f.awayScore ? "home" : f.homeScore < f.awayScore ? "away" : "draw",
      totalGoals: f.homeScore + f.awayScore,
      finishedAt: f.kickoff,
    };
    // Grade it; 'won' pays stake x odds, 'void' refunds the stake, 'lost' pays 0 (the stake was
    // already deducted when the bet was placed).
    const outcome = isCorrect(p.pick, result);
    changed = true;
    // `p.stake ?? 100`: old records saved before stakes existed default to 100.
    const stake = p.stake ?? 100;
    const payout = outcome === "won" ? pointsFor(p.oddsAtCommit, stake) : outcome === "void" ? stake : 0;
    credit += payout;
    // Return a NEW object (immutable update) with the final status and points.
    return { ...p, status: outcome, points: outcome === "won" ? payout : 0 };
  });
  // Only touch storage / balance when something changed.
  // Only write storage / balance when something changed (avoids needless events).
  if (changed) {
    if (credit > 0) adjustBalance(credit);
    save(updated);
  }
  return { updated, changed };
}

// Shape of the stats shown in the UI.
export interface UserStats {
  balance: number; // spendable bankroll
  staked: number; // locked in open bets
  points: number; // = balance, kept for leaderboard sorting
  settled: number;
  won: number;
  pending: number;
  accuracy: number; // 0..1
  streak: number;
  bestStreak: number;
  netProfit: number; // balance + staked - START_BALANCE
}

// computeStats: derive everything from the prediction list + current balance.
export function computeStats(predictions: Prediction[]): UserStats {
  // Settled = won or lost (voids are excluded from accuracy).
  // Accuracy = won / (won + lost); voids and pending are excluded.
  const settled = predictions.filter((p) => p.status === "won" || p.status === "lost");
  const won = settled.filter((p) => p.status === "won").length;
  // Staked = total stake locked in pending bets.
  const staked = predictions
    .filter((p) => p.status === "pending")
    .reduce((s, p) => s + (p.stake ?? 0), 0);
  const balance = getBalance();

  // Longest and current WIN STREAK over settled bets in chronological order.
  // Longest + current win streak over settled bets (chronological).
  const chron = [...settled].sort((a, b) => a.createdAt - b.createdAt);
  let best = 0;
  let run = 0;
  // Best streak = longest run of consecutive wins in time order (a loss resets `run`).
  for (const p of chron) {
    if (p.status === "won") { run++; best = Math.max(best, run); } else run = 0;
  }
  let current = 0;
  // Current streak = wins counted back from the most recent settled bet until the first loss.
  for (let i = chron.length - 1; i >= 0; i--) {
    if (chron[i].status === "won") current++;
    else break;
  }

  // Return the stats object (netProfit = balance + staked - starting balance).
  return {
    balance,
    staked,
    points: balance,
    settled: settled.length,
    won,
    pending: predictions.filter((p) => p.status === "pending").length,
    accuracy: settled.length ? won / settled.length : 0,
    streak: current,
    bestStreak: best,
    netProfit: balance + staked - START_BALANCE,
  };
}
