// =====================================================================================
// FILE: src/components/predict/PredictPanel.tsx  -  THE "PREDICT & PROVE" BETTING PANEL ON THE
// MATCH PAGE
// =====================================================================================
// KEYWORDS: Client Component with LOTS of local state (useState), derived values (selectedOdds,
// potential, insufficient), useEffect + window CustomEvent for
//           cross-component sync, async handler with try/catch + status machine
// ('idle'|'signing'|'done'|'error'), Solana wallet-adapter (useWallet,
//           WalletMultiButton), conditional rendering, odds 'flash' animation with useRef (previous
// value) + setTimeout cleanup.
// FLOW: user picks a market + outcome -> sets a stake -> click -> handleCommit ->
// commitPrediction() (sign + POST /api/commit + save locally) -> receipt.
// THREE COMPONENTS IN THIS FILE: PredictPanel (main), OptionButton (one odds tile), BetRow (one
// saved bet), CommittedReceipt (success screen).
// HONEST NOTES: (1) in this panel the Commit button only appears AFTER a wallet is connected (the
// `!publicKey` branch shows 'Connect Wallet to Predict'); the
// no-wallet in-browser-identity path exists in commitPrediction() but is not reachable from here.
// (2) Betting is allowed while the match is LIVE (odds locked at
// click time) - only a FINISHED match closes it. (3) The over/under line is fixed at 2.5 with fixed
// odds 1.9; balances are local points, not money.
// 'use client': state, effects and browser wallet APIs.
"use client";

// useRef keeps the previous odds across renders without causing a re-render.
import { useEffect, useRef, useState } from "react";
// Fixture type (teams, score, status, odds).
import type { Fixture } from "@/lib/txline";
// Pick type + pickLabel (readable pick text).
import { type Pick, pickLabel } from "@/lib/solana/commitment";
// The full commit flow (sign -> API -> save).
import { commitPrediction } from "@/lib/commitPrediction";
// useWallet exposes the connected wallet's publicKey and signMessage.
import { useWallet } from "@solana/wallet-adapter-react";
// Ready-made 'Connect wallet' button from the wallet-adapter UI package.
import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";
// Local game economy helpers (balance, top-up, stake limits, payout formula).
import {
  canTopUp,
  getBalance,
  loadPredictions,
  MIN_STAKE,
  pointsFor,
  START_BALANCE,
  topUp,
  TOPUP_AMOUNT,
  type Prediction,
} from "@/lib/predictions";
// cn() merges Tailwind classes; shortAddress shortens long keys/hashes.
import { cn, shortAddress } from "@/lib/utils";

// This panel offers two markets: match result and total goals.
type Market = "1x2" | "over_under";
// The over/under line, fixed at 2.5 goals.
const OU_LINE = 2.5;
// Quick stake buttons.
const PRESETS = [100, 250, 500, 1000];

// oddsForPick duplicates the helper in commitPrediction.ts (same fixed 1.9 / 2.5 placeholders for
// non-1X2 markets).
function oddsForPick(fixture: Fixture, pick: Pick): number {
  if (pick.market === "1x2") return fixture.odds[pick.value];
  if (pick.market === "over_under") return 1.9;
  return 2.5;
}

// The panel receives the current fixture (it re-renders as SWR polling delivers fresh odds and
// score).
export function PredictPanel({ fixture }: { fixture: Fixture }) {
  // Connected wallet info (publicKey is null when not connected).
  const { publicKey, signMessage } = useWallet();
  // State: which market tab is open...
  const [market, setMarket] = useState<Market>("1x2");
  // ...the selected pick (null until chosen)...
  const [pick, setPick] = useState<Pick | null>(null);
  // ...the stake (default 250)...
  const [stake, setStake] = useState(250);
  // ...a small status machine for the commit request...
  const [status, setStatus] = useState<"idle" | "signing" | "done" | "error">("idle");
  // ...the committed Prediction (for the receipt)...
  const [committed, setCommitted] = useState<Prediction | null>(null);
  // ...an error message to show...
  const [error, setError] = useState<string | null>(null);
  // ...the local bankroll and this match's saved bets, and a 'show more' toggle.
  const [balance, setBalance] = useState(START_BALANCE);
  const [bets, setBets] = useState<Prediction[]>([]);
  const [showAllBets, setShowAllBets] = useState(false);

  // SYNC EFFECT: read balance + this match's bets from localStorage now, and again whenever ANY
  // component fires the 'matchpulse:predictions' event.
  useEffect(() => {
    const refresh = () => {
      setBalance(getBalance());
      setBets(loadPredictions().filter((p) => p.fixtureId === fixture.id));
    };
    refresh();
    window.addEventListener("matchpulse:predictions", refresh);
    // Cleanup removes the listener; it re-subscribes if the fixture id changes.
    return () => window.removeEventListener("matchpulse:predictions", refresh);
  }, [fixture.id]);

  // Keep the stake inside [MIN_STAKE, balance] whenever the balance changes (functional setState
  // reads the latest stake).
  // keep the stake within the available bankroll
  useEffect(() => {
    setStake((s) => Math.min(Math.max(MIN_STAKE, s), Math.max(MIN_STAKE, balance)));
  }, [balance]);

  // Derived flags from the fixture status: finished = betting closed, live/halftime = odds are
  // moving.
  const closed = fixture.status === "finished";
  const isLive = fixture.status === "live" || fixture.status === "halftime";

  // For a FINISHED match the market stays on screen as read-only: the winning outcome shows odds 0
  // (nothing left to win) and the others 1000, and clicking does nothing.
  // Settled result for a finished match: the market stays on-screen but goes
  // read-only — the winning outcome shows 0 (nothing left to win), the losing
  // ones 1000, and the stake button is inert (clicking just says "Match ended").
  // Winner from the final score (nested ternary).
  const winner: "home" | "draw" | "away" | null = closed
    ? fixture.homeScore > fixture.awayScore
      ? "home"
      : fixture.awayScore > fixture.homeScore
        ? "away"
        : "draw"
    : null;
  // Did 'over 2.5' win? (only meaningful when closed)
  const overWon = closed ? fixture.homeScore + fixture.awayScore > OU_LINE : false;
  // Display odds for a settled market tile.
  const settledOdds = (won: boolean) => (won ? 0 : 1000);

  // handleCommit: called by the main button.
  async function handleCommit() {
    // Guard clauses: need a pick, a valid stake, and enough balance.
    if (!pick || stake < MIN_STAKE || stake > balance) return;
    // Status machine: 'signing' disables the button and shows 'Anchoring on Solana...'.
    setStatus("signing");
    setError(null);
    try {
      // Pass the wallet to commitPrediction only when it is connected AND supports signMessage;
      // undefined otherwise.
      const wallet = publicKey && signMessage ? { publicKey: publicKey.toBase58(), signMessage } : undefined;
      // THE WORK: sign, POST /api/commit, store the prediction (throws on failure).
      const result = await commitPrediction(fixture, pick, stake, wallet);
      setCommitted(result);
      setStatus("done");
    // Any error -> show its message, status 'error'.
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
      setStatus("error");
    }
  }

  // DERIVED VALUES (computed each render, not stored in state): receipt visible?, the odds of the
  // chosen pick, the potential winnings (stake x odds), and whether the stake exceeds the balance.
  const done = status === "done" && committed;
  const selectedOdds = pick ? oddsForPick(fixture, pick) : 0;
  const potential = pick ? pointsFor(selectedOdds, stake) : 0;
  const insufficient = stake > balance;

  // The odds tiles to render for the current market. `as const` keeps literal types. When the match
  // is closed they show the settled values; otherwise live odds.
  const options =
    market === "1x2"
      ? ([
          { key: "home", label: fixture.home.code, odds: closed ? settledOdds(winner === "home") : fixture.odds.home, result: closed ? (winner === "home" ? "won" : "lost") : undefined, pick: { market: "1x2", value: "home" } },
          { key: "draw", label: "Draw", odds: closed ? settledOdds(winner === "draw") : fixture.odds.draw, result: closed ? (winner === "draw" ? "won" : "lost") : undefined, pick: { market: "1x2", value: "draw" } },
          { key: "away", label: fixture.away.code, odds: closed ? settledOdds(winner === "away") : fixture.odds.away, result: closed ? (winner === "away" ? "won" : "lost") : undefined, pick: { market: "1x2", value: "away" } },
        ] as const)
      : ([
          { key: "over", label: `Over ${OU_LINE}`, odds: closed ? settledOdds(overWon) : 1.9, result: closed ? (overWon ? "won" : "lost") : undefined, pick: { market: "over_under", value: "over", line: OU_LINE } },
          { key: "under", label: `Under ${OU_LINE}`, odds: closed ? settledOdds(!overWon) : 1.9, result: closed ? (overWon ? "lost" : "won") : undefined, pick: { market: "over_under", value: "under", line: OU_LINE } },
        ] as const);

  // RENDER OVERVIEW (JSX):
  //   - Header: 'Predict & Prove' title, the balance (red if low) and a top-up button when allowed.
  //   - If `done`: <CommittedReceipt/> (hash, tx, explorer link, 'Place another bet'). Otherwise:
  //       * 'Match ended' notice when closed; the market tabs (Match result / Total goals 2.5); an
  // 'odds moving live' dot when live;
  //       * a grid of <OptionButton/> tiles (3 columns for 1X2, 2 for over/under) - clicking sets
  // `pick` (ignored when closed);
  //       * the stake row: preset buttons (disabled above the balance), a number input clamped to
  // [MIN_STAKE, balance], and Max;
  //       * the main action: 'Match ended' (closed) | <WalletMultiButton/> (no wallet) | the Stake
  // -> win button (calls handleCommit);
  //       * helper text and any error.
  //   - 'Your bets on this match': the last 3 (or all) <BetRow/>s with an explorer link per bet.
  //   KEYWORDS: conditional rendering with && and ternaries, .map with key, className composition
  // via cn().
  return (
    <section>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xs font-semibold uppercase tracking-[0.3em] text-muted">Predict &amp; Prove</h2>
        <div className="flex items-center gap-3">
          <span className="font-mono text-sm">
            <span className="text-muted">Balance </span>
            <span className={cn("font-semibold", balance < 500 ? "text-danger" : "text-pitch")}>
              {balance.toLocaleString()}
            </span>
          </span>
          {canTopUp() && balance < 2000 && (
            <button
              onClick={() => topUp()}
              className="rounded-full border border-pitch/40 bg-pitch/10 px-2.5 py-0.5 text-[11px] font-semibold text-pitch hover:bg-pitch/20"
            >
              + Top up {TOPUP_AMOUNT.toLocaleString()}
            </button>
          )}
        </div>
      </div>

      {done ? (
        <CommittedReceipt
          prediction={committed!}
          onReset={() => { setStatus("idle"); setPick(null); setCommitted(null); }}
        />
      ) : (
        <>
          {closed && (
            <div className="mb-3 rounded-lg border border-border/50 bg-surface-2/60 px-3 py-2 text-center text-xs text-muted">
              Match ended · final odds settled — betting is closed
            </div>
          )}
          <div className="mb-3 flex items-center justify-between gap-2">
            <div className="flex gap-1 rounded-full bg-surface-2 p-1 text-sm">
              {(["1x2", "over_under"] as Market[]).map((m) => (
                <button
                  key={m}
                  onClick={() => { setMarket(m); setPick(null); }}
                  className={cn(
                    "rounded-full px-4 py-1.5 transition-colors",
                    market === m ? "bg-pitch text-background font-semibold" : "text-muted hover:text-foreground",
                  )}
                >
                  {m === "1x2" ? "Match result" : `Total goals ${OU_LINE}`}
                </button>
              ))}
            </div>
            {isLive && (
              <span className="flex items-center gap-1.5 text-[11px] text-muted">
                <span className="live-dot h-1.5 w-1.5 rounded-full bg-pitch" /> odds moving live
              </span>
            )}
          </div>

          <div className={cn("grid gap-2", market === "1x2" ? "grid-cols-3" : "grid-cols-2")}>
            {options.map((o) => (
              <OptionButton
                key={o.key}
                label={o.label}
                odds={o.odds}
                points={pointsFor(o.odds, stake)}
                live={isLive}
                result={o.result}
                selected={!closed && !!pick && pick.market === o.pick.market && pick.value === o.pick.value}
                onClick={() => !closed && setPick(o.pick as Pick)}
              />
            ))}
          </div>

          {/* stake — presets + manual entry + max */}
          <div className={cn("mt-4", closed && "pointer-events-none opacity-50")}>
            <div className="mb-1.5 flex items-center justify-between text-[11px] uppercase tracking-wider text-muted">
              <span>Stake</span>
              {insufficient && !closed && <span className="text-danger">Over balance</span>}
            </div>
            <div className="flex gap-2">
              <div className="flex flex-1 gap-2">
                {PRESETS.map((s) => (
                  <button
                    key={s}
                    disabled={s > balance}
                    onClick={() => setStake(s)}
                    className={cn(
                      "flex-1 rounded-lg border py-1.5 font-mono text-sm transition-colors disabled:opacity-30",
                      stake === s ? "border-pitch bg-pitch/10 text-pitch" : "border-border text-muted hover:border-pitch/40",
                    )}
                  >
                    {s}
                  </button>
                ))}
              </div>
              <input
                type="number"
                min={MIN_STAKE}
                max={balance}
                value={stake}
                onChange={(e) => setStake(Math.max(MIN_STAKE, Math.min(balance, Math.floor(Number(e.target.value) || 0))))}
                className={cn(
                  "w-24 rounded-lg border bg-surface-2 px-2 py-1.5 text-center font-mono text-sm outline-none focus:ring-1 focus:ring-pitch",
                  insufficient ? "border-danger" : "border-border",
                )}
              />
              <button
                onClick={() => setStake(balance)}
                className="rounded-lg border border-border px-3 py-1.5 text-xs font-semibold text-muted hover:border-pitch/40 hover:text-pitch"
              >
                Max
              </button>
            </div>
          </div>

          {closed ? (
            <button
              onClick={() => setError("Match ended — betting is closed.")}
              className="mt-4 w-full cursor-not-allowed rounded-xl bg-surface-2 py-2.5 text-sm font-semibold text-muted"
            >
              Match ended
            </button>
          ) : !publicKey ? (
            <div className="mt-4 w-full [&_.wallet-adapter-button]:w-full [&_.wallet-adapter-button]:justify-center [&_.wallet-adapter-button]:rounded-xl [&_.wallet-adapter-button]:py-2.5 [&_.wallet-adapter-button]:text-sm [&_.wallet-adapter-button]:font-semibold [&_.wallet-adapter-button]:bg-surface-2 [&_.wallet-adapter-button]:text-foreground hover:[&_.wallet-adapter-button]:bg-surface-3">
              <WalletMultiButton>Connect Wallet to Predict</WalletMultiButton>
            </div>
          ) : (
            <button
              disabled={!pick || status === "signing" || insufficient || stake < MIN_STAKE}
              onClick={handleCommit}
              className={cn(
                "mt-4 w-full rounded-xl py-2.5 text-sm font-semibold transition-all",
                !pick || insufficient
                  ? "cursor-not-allowed bg-surface-2 text-muted"
                  : "bg-gradient-to-r from-sol-purple to-sol-teal text-background hover:opacity-90",
              )}
            >
              {status === "signing"
                ? "Anchoring on Solana…"
                : insufficient
                  ? "Insufficient balance"
                  : pick
                    ? `Stake ${stake.toLocaleString()} → win ${potential.toLocaleString()}`
                    : "Choose your call"}
            </button>
          )}
          <p className="mt-2 text-center text-xs text-muted">
            {closed
              ? "This match is over — the market is settled and shown for reference only."
              : isLive
                ? "Live odds locked at this instant & anchored on-chain. Bet as many times as you like."
                : "Each pick is hashed & timestamped on-chain. You can place multiple bets as odds move."}
          </p>
          {error && <p className="mt-2 text-center text-xs text-danger">{error}</p>}
        </>
      )}

      {/* your bets on this match */}
      {bets.length > 0 && (
        <div className="mt-6">
          <div className="mb-2 text-[11px] uppercase tracking-wider text-muted flex justify-between items-center">
            <span>Your bets on this match ({bets.length})</span>
            {bets.length > 3 && (
              <button 
                onClick={() => setShowAllBets(!showAllBets)}
                className="text-pitch hover:underline focus:outline-none"
              >
                {showAllBets ? "Show less" : "Show more"}
              </button>
            )}
          </div>
          <div className="divide-y divide-border/40">
            {(showAllBets ? bets : bets.slice(0, 3)).map((b) => (
              <BetRow key={b.id} bet={b} fixture={fixture} />
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

// OptionButton: one odds tile. It flashes green / red when the TxLINE odds change between polls.
/** Odds tile with a live green-up / red-down flash when the TxLINE price moves. */
function OptionButton({
  label,
  odds,
  points,
  live,
  selected,
  onClick,
  result,
}: {
  label: string;
  odds: number;
  points: number;
  live: boolean;
  selected: boolean;
  onClick: () => void;
  result?: "won" | "lost";
}) {
  // prev remembers the previous odds value across renders (a ref does not trigger re-renders).
  const prev = useRef(odds);
  // flash = 'up' | 'down' | null: which direction to highlight.
  const [flash, setFlash] = useState<"up" | "down" | null>(null);
  // Derived: settled tile? did it win? implied probability = 1 / odds as a percent.
  const settled = result != null;
  const won = result === "won";
  const implied = settled ? 0 : Math.round((1 / odds) * 100);

  // EFFECT 1: compare new odds with the previous ones and set the flash direction, then store the
  // new value.
  useEffect(() => {
    if (settled) return;
    if (odds > prev.current) setFlash("up");
    else if (odds < prev.current) setFlash("down");
    prev.current = odds;
  }, [odds, settled]);
  // EFFECT 2: clear the flash after 1 s; the cleanup cancels the timer if it re-runs or unmounts.
  useEffect(() => {
    if (!flash) return;
    const t = setTimeout(() => setFlash(null), 1000);
    return () => clearTimeout(t);
  }, [flash]);

  // RENDER: a button whose border / ring colour depends on settled / selected / flash state; a thin
  // bar at the bottom whose WIDTH is the implied probability; the label, the odds with ▲/▼ while
  // live, and 'win N' points.
  return (
    <button
      onClick={onClick}
      className={cn(
        "group/opt relative flex flex-col items-center overflow-hidden rounded-xl border py-3 transition-all",
        settled
          ? won
            ? "border-pitch/60 bg-pitch/10"
            : "border-border bg-surface-2 opacity-60"
          : selected
            ? "border-pitch bg-pitch/10"
            : "border-border bg-surface-2 hover:border-pitch/40",
        !settled && flash === "up" && "ring-1 ring-pitch/60",
        !settled && flash === "down" && "ring-1 ring-danger/60",
      )}
    >
      <div
        className={cn(
          "absolute bottom-0 left-0 h-0.5 transition-all duration-700",
          settled ? (won ? "bg-pitch" : "bg-transparent") : selected ? "bg-pitch" : "bg-pitch/30",
        )}
        style={{ width: settled ? (won ? "100%" : "0%") : `${implied}%` }}
      />
      <span className="text-sm font-semibold">{label}</span>
      <span
        className={cn(
          "mt-0.5 flex items-center gap-1 font-mono text-xs transition-colors duration-300",
          flash === "up" ? "text-pitch" : flash === "down" ? "text-danger" : "text-muted",
        )}
      >
        {live && flash === "up" && <span aria-hidden>▲</span>}
        {live && flash === "down" && <span aria-hidden>▼</span>}
        {odds.toFixed(2)}{!settled && ` · ${implied}%`}
      </span>
      {settled ? (
        <span className={cn("mt-1 text-[11px] font-semibold uppercase tracking-wider", won ? "text-pitch" : "text-muted")}>
          {won ? "Won" : "Lost"}
        </span>
      ) : (
        <span className="mt-1 text-[11px] text-pitch">win {points.toLocaleString()}</span>
      )}
    </button>
  );
}

// BetRow: one saved bet on this match (pick, stake @ odds, status, explorer link).
function BetRow({ bet, fixture }: { bet: Prediction; fixture: Fixture }) {
  // Colour by status.
  const tone =
    bet.status === "won"
      ? "text-pitch"
      : bet.status === "lost"
        ? "text-danger"
        : bet.status === "void"
          ? "text-muted"
          : "text-accent";
  // Potential payout for a pending bet.
  const toWin = Math.round((bet.stake ?? 100) * bet.oddsAtCommit);
  // RENDER: pick label, 'stake @ odds', status text ('to win N' / '+points' / status) and a
  // shortened tx signature linking to the explorer.
  return (
    <div className="flex items-center justify-between py-2.5 text-sm">
      <div className="min-w-0">
        <span className="font-medium">{pickLabel(bet.pick, fixture.home.code, fixture.away.code)}</span>
        <span className="ml-2 font-mono text-xs text-muted">
          {(bet.stake ?? 100).toLocaleString()} @ {bet.oddsAtCommit.toFixed(2)}
        </span>
      </div>
      <div className="flex items-center gap-3">
        <span className={cn("font-mono text-xs font-semibold uppercase tracking-wider", tone)}>
          {bet.status === "pending"
            ? `to win ${toWin.toLocaleString()}`
            : bet.status === "won"
              ? `+${bet.points.toLocaleString()}`
              : bet.status}
        </span>
        <a href={bet.explorer} target="_blank" rel="noreferrer" className="font-mono text-[11px] text-sol-purple hover:underline">
          {shortAddress(bet.signature, 4)} ↗
        </a>
      </div>
    </div>
  );
}

// CommittedReceipt: success screen after a commit.
function CommittedReceipt({ prediction, onReset }: { prediction: Prediction; onReset: () => void }) {
  // Stake (falls back to 100 for older saved bets without one).
  const stake = prediction.stake ?? 100;
  // RENDER: tick icon, 'Bet placed & anchored on-chain', stake / odds / to-win, the SHA-256 hash
  // and tx signature (shortened), an explorer link (labelled 'devnet demo' when the anchor was
  // simulated), and a reset button.
  return (
    <div className="text-center">
      <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-pitch/15">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" className="text-pitch">
          <path d="m5 13 4 4L19 7" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
      <p className="font-semibold">Bet placed &amp; anchored on-chain</p>
      <p className="mt-1 text-xs text-muted">
        {stake.toLocaleString()} staked at {prediction.oddsAtCommit.toFixed(2)} · to win{" "}
        <span className="text-pitch">{Math.round(stake * prediction.oddsAtCommit).toLocaleString()}</span>
      </p>
      <div className="mt-3 rounded-xl bg-surface-2 p-3 text-left font-mono text-xs">
        <div className="flex justify-between gap-2">
          <span className="text-muted">hash</span>
          <span>{shortAddress(prediction.hash, 6)}</span>
        </div>
        <div className="mt-1 flex justify-between gap-2">
          <span className="text-muted">tx</span>
          <span>{shortAddress(prediction.signature, 6)}</span>
        </div>
      </div>
      <a
        href={prediction.explorer}
        target="_blank"
        rel="noreferrer"
        className="mt-3 block rounded-lg bg-sol-purple/15 px-2 py-2 text-sm text-sol-purple hover:bg-sol-purple/25"
      >
        {prediction.simulated ? "View anchor (devnet demo) ↗" : "Verify on Solana Explorer ↗"}
      </a>
      <button onClick={onReset} className="mt-3 rounded-full bg-pitch px-5 py-1.5 text-xs font-semibold text-background">
        Place another bet
      </button>
    </div>
  );
}
