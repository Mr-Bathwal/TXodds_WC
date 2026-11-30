// =====================================================================================
// FILE: src/app/leaderboard/page.tsx  -  THE "/leaderboard" ROUTE: podium (top 3) + your rank band
// + "Claim Winnings" box + ledger table (top 20)
// =====================================================================================
// KEYWORDS: usePredictions (your stats from localStorage), buildLeaderboard (seeded fake field +
// your real row), podium order [2nd, 1st, 3rd], confetti burst (seeded, CSS custom properties),
// spotlight hover (CSS vars --mx/--my set on mousemove), useWallet().signMessage (wallet
// signature), fetch POST /api/claim, localStorage bankroll (adjustBalance).
// HONEST NOTES: the 20 competitors are a DETERMINISTIC FAKE FIELD (lib/leaderboard.ts) - only your
// row is real. Your points are your local bankroll (browser localStorage), so 'Claim Winnings'
// trades a number the browser itself holds for DEVNET play-money SOL (see the security notes in
// api/claim/route.ts).
// CROSS-Q: WHY 'use client'?  A: hooks, wallet adapter, localStorage and mouse events. WHY no
// backend ranking?  A: no accounts/database; a real board needs a server aggregating everyone's on-
// chain predictions.
// 'use client': this page uses hooks, browser storage and the wallet adapter.
"use client";

// useMemo caches the confetti geometry; useEffect/useState for the identity name and UI state.
import { useEffect, useMemo, useState } from "react";
// usePredictions: your saved predictions + derived stats (points, accuracy, streak).
import { usePredictions } from "@/lib/usePredictions";
// buildLeaderboard: returns the ranked rows (20 seeded 'players' + you); LeaderRow = row type.
import { buildLeaderboard, type LeaderRow } from "@/lib/leaderboard";
// getIdentity/getDisplayName: the local ed25519 identity (a keypair in localStorage) and optional
// display name.
import { getDisplayName, getIdentity } from "@/lib/solana/identity";
import { Rule } from "@/components/ui/Rule";
// cn = class merger; fnv1a/seededRandom = deterministic hash/random helpers (same input -> same
// confetti pattern).
import { cn, fnv1a, seededRandom } from "@/lib/utils";
// useWallet: Solana wallet-adapter hook (publicKey, signMessage...).
import { useWallet } from "@solana/wallet-adapter-react";
// WalletMultiButton: prebuilt connect/disconnect UI.
import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";
// adjustBalance changes the local bankroll; START_BALANCE (10,000) is the starting stack, used to
// compute 'surplus'.
import { adjustBalance, START_BALANCE } from "@/lib/predictions";
// bs58: base58 encoder used to turn signature bytes into a string (Solana's usual text format).
import bs58 from "bs58";

/* ---------------- Celebration confetti ---------------- */

// Colour palettes for the confetti per podium rank (gold / silver / bronze + accents).
const RANK_COLORS: Record<number, string[]> = {
  1: ["#ffcf5c", "#ffe9b0", "#1ad17a", "#ffffff"],
  2: ["#cbd5e1", "#f1f5f9", "#8fd8ff", "#ffffff"],
  3: ["#d97706", "#fbbf24", "#ff8a4c", "#ffffff"],
};

/** One-shot confetti burst; remounts (new key) to celebrate again. */
// ConfettiBurst: a one-shot animation of 26 small pieces flying out of the podium column.
function ConfettiBurst({ rank, burst }: { rank: number; burst: number }) {
  // useMemo: compute the 26 pieces only when rank/burst changes (otherwise they'd be re-randomised
  // on every render).
  const pieces = useMemo(() => {
    // Seed from rank + burst count, so each hover produces a different but reproducible pattern.
    const seed = fnv1a(`confetti-${rank}-${burst}`);
    // Array.from({length: 26}): create 26 slots, map each to a piece description.
    return Array.from({ length: 26 }).map((_, i) => {
      // Random direction (0..2*PI radians).
      const angle = seededRandom(seed + i) * Math.PI * 2;
      // Random distance 60-190px.
      const dist = 60 + seededRandom(seed + i * 7) * 130;
      return {
        // Final x offset = cos(angle)*dist (px) ...
        cx: `${Math.cos(angle) * dist}px`,
        // ... y offset = sin(angle)*dist, minus 70 so the burst goes upward.
        cy: `${Math.sin(angle) * dist - 70}px`,
        // Random spin between -360 and +360 degrees.
        rot: `${Math.round(seededRandom(seed + i * 13) * 720 - 360)}deg`,
        // Colour cycles through the rank's palette.
        color: RANK_COLORS[rank][i % RANK_COLORS[rank].length],
        // Tiny random start delay (0-0.12 s) so pieces don't move in lock-step.
        delay: `${seededRandom(seed + i * 17) * 0.12}s`,
      };
    });
  // Dependencies: recompute when rank or burst changes.
  }, [rank, burst]);

  // burst === 0 -> nothing has been triggered yet, render nothing.
  if (burst === 0) return null;
  return (
    // key={burst}: a NEW key remounts the container, which restarts the CSS animation each hover.
    // pointer-events-none = never blocks the mouse.
    <div key={burst} className="pointer-events-none absolute inset-x-0 top-8 z-10 flex justify-center">
      {/* One <span> per piece. */}
      {pieces.map((p, i) => (
        <span
          // Index key is fine: the list is fixed-length and never reorders.
          key={i}
          // `.confetti-piece` = CSS keyframe animation in globals.css that reads var(--cx),
          // var(--cy), var(--rot).
          className="confetti-piece"
          // Per-piece values are passed as CSS custom properties through the style prop ...
          style={{
            background: p.color,
            animationDelay: p.delay,
            // ... `['--cx' as string]` is a TypeScript cast: React's style type doesn't allow
            // arbitrary --vars otherwise.
            ["--cx" as string]: p.cx,
            ["--cy" as string]: p.cy,
            ["--rot" as string]: p.rot,
          }}
        />
      ))}
    </div>
  );
}

/* ---------------- Podium column ---------------- */

// PodiumColumn: one of the top-3 columns (medal, name, points, and a bar whose height shows rank).
function PodiumColumn({ r }: { r: LeaderRow }) {
  // burst counts hovers; each increment retriggers the confetti.
  const [burst, setBurst] = useState(0);
  // first = is this the winner? (bigger text and a taller bar).
  const first = r.rank === 1;
  // Medal emoji by rank (nested ternary: 1 gold, 2 silver, else bronze).
  const medal = r.rank === 1 ? "🥇" : r.rank === 2 ? "🥈" : "🥉";
  // Glow colour per rank (gold / silver / bronze), used for the hover radial gradient.
  const glow =
    r.rank === 1
      ? "rgba(255,207,92,0.22)"
      : r.rank === 2
        ? "rgba(203,213,225,0.14)"
        : "rgba(217,119,6,0.16)";

  // Return the column.
  return (
    <div
      // `.sheen` + group: custom CSS shine effect and Tailwind group-hover hook for children.
      className="sheen group relative flex w-32 cursor-pointer flex-col items-center overflow-visible sm:w-44"
      // Hover -> increment burst (functional update uses the previous value).
      onMouseEnter={() => setBurst((b) => b + 1)}
    >
      {/* celebration */}
      {/* The confetti overlay (hidden until the first hover). */}
      <ConfettiBurst rank={r.rank} burst={burst} />
      {/* rank glow floods in on hover */}
      {/* Radial glow that fades in on hover (opacity-0 -> group-hover:opacity-100). */}
      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 h-44 opacity-0 transition-opacity duration-500 group-hover:opacity-100"
        style={{ background: `radial-gradient(60% 70% at 50% 100%, ${glow}, transparent)` }}
      />
      {/* Medal emoji; pops on hover via a custom keyframe (medalPop). */}
      <span className={cn("text-3xl transition-transform", first && "text-4xl", "group-hover:animate-[medalPop_0.6s_ease-out]")}>
        {medal}
      </span>
      {/* Player name; truncated with an ellipsis; highlighted green when it is YOU */}
      {/* (r.isUser). */}
      <span
        className={cn(
          "text-display mt-2 w-full truncate text-center font-bold",
          first ? "text-xl" : "text-base",
          r.isUser && "text-pitch",
        )}
      >
        {r.name}
      </span>
      {/* Points in mono tabular numerals. */}
      <span className="mt-0.5 font-mono text-sm text-muted tabular-nums">{r.points} pts</span>
      {/* Podium step: the winner's bar is taller (h-28) than 2nd/3rd (h-16); gradient colour */}
      {/* by rank. */}
      <div
        className={cn(
          "mt-3 w-full rounded-t-2xl transition-all duration-300 group-hover:scale-x-105",
          first
            ? "h-28 bg-gradient-to-b from-gold/30 via-gold/10 to-transparent group-hover:from-gold/50"
            : r.rank === 2
              ? "h-16 bg-gradient-to-b from-slate-300/20 to-transparent group-hover:from-slate-300/35"
              : "h-16 bg-gradient-to-b from-amber-600/20 to-transparent group-hover:from-amber-600/35",
        )}
      />
    </div>
  );
}

/* ---------------- Page ---------------- */

// LeaderboardPage: the route component.
export default function LeaderboardPage() {
  // Only the stats are needed here (points, accuracy, streak).
  const { stats } = usePredictions();
  // Default display name until the effect below reads the real one.
  const [name, setName] = useState("You");

  // Runs once after mount: reads the local identity. WHY an effect?  A: it uses localStorage, which
  // doesn't exist during server rendering.
  useEffect(() => {
    // Identity = persisted ed25519 keypair (public key as base58).
    const id = getIdentity();
    // Name = chosen display name, else 'Player ' + first 4 chars of the public key.
    setName(getDisplayName() ?? `Player ${id.publicKey.slice(0, 4)}`);
  }, []);

  // Rank everyone: the fake field + your real numbers.
  const rows = buildLeaderboard({
    name,
    points: stats.points,
    accuracy: stats.accuracy,
    streak: stats.streak,
  });
  // Find your own row (isUser) for the 'your rank' band; undefined if not found.
  const you = rows.find((r) => r.isUser);

  return (
    // Page container: narrow, centred, with top padding to clear the fixed header.
    <div className="mx-auto w-full max-w-4xl px-5 pb-28 pt-24">
      {/* ---------- header — stadium footage backdrop ---------- */}
      {/* Header section with a looping silent video backdrop. */}
      <section className="relative">
        {/* Decorative video: -z-10 puts it behind the text; the attributes are the autoplay */}
        {/* recipe (muted, loop, playsInline). */}
        <video
          className="pointer-events-none absolute -inset-x-10 -top-16 -z-10 h-64 w-[calc(100%+5rem)] object-cover opacity-25 [mask-image:linear-gradient(to_bottom,black,transparent)]"
          src="/videos/stadium-night.mp4"
          autoPlay
          muted
          loop
          playsInline
        />
        {/* Soft radial gradient over the video for text contrast. */}
        <div className="pointer-events-none absolute -inset-x-20 -top-24 h-64 -z-10 bg-[radial-gradient(55%_80%_at_50%_0%,rgba(255,207,92,0.10),transparent_70%)]" />
        {/* Page title with a gradient word. */}
        <h1 className="text-display text-4xl font-extrabold sm:text-5xl">
          The <span className="gradient-text">table</span>
        </h1>
        {/* Explanation: odds-weighted points; claims are backed by on-chain proof. */}
        <p className="mt-3 max-w-xl text-sm text-muted sm:text-base">
          Odds-weighted points — bold calls earn more. Every score is backed by on-chain proof,
          so no one inflates their rank.
        </p>
      </section>

      {/* Divider. */}
      <Rule />

      {/* ---------- podium (hover to celebrate) ---------- */}
      {/* PODIUM: items-end aligns the columns on the bottom so the bar heights differ */}
      {/* upward. */}
      <section className="flex items-end justify-center gap-4 sm:gap-8">
        {/* Order [2nd, 1st, 3rd] puts the winner in the MIDDLE (podium look). */}
        {/* `.filter(Boolean)` drops undefined if there are fewer than 3 rows. */}
        {[rows[1], rows[0], rows[2]].filter(Boolean).map((r) => (
          <PodiumColumn key={r.rank} r={r} />
        ))}
      </section>

      {/* ---------- your rank — open band ---------- */}
      {/* Only show 'your rank' when your row exists (it always does here, but this guards */}
      {/* undefined). */}
      {you && (
        <>
          {/* Divider with extra margin. */}
          <Rule className="my-10" />
          {/* Three equal columns: rank, balance, streak (divide-x = vertical separators). */}
          <section className="grid grid-cols-3 items-end divide-x divide-border/40 text-center">
            {/* Column 1: your rank. */}
            <div>
              <div className="text-display text-5xl font-extrabold tabular-nums">#{you.rank}</div>
              <div className="mt-1 text-[11px] uppercase tracking-[0.25em] text-muted">your rank</div>
            </div>
            {/* Column 2: your balance (= points). */}
            <div>
              <div className="text-display text-5xl font-extrabold text-pitch tabular-nums">
                {you.points}
              </div>
              <div className="mt-1 text-[11px] uppercase tracking-[0.25em] text-muted">balance</div>
            </div>
            {/* Column 3: current streak; a fire emoji + count, or an em-dash when 0. */}
            <div>
              <div className="text-display text-5xl font-extrabold tabular-nums">
                {stats.streak > 0 ? `🔥${stats.streak}` : "—"}
              </div>
              <div className="mt-1 text-[11px] uppercase tracking-[0.25em] text-muted">streak</div>
            </div>
          </section>
          
          {/* The 'Claim Winnings' card (component defined at the bottom of this file). */}
          <ClaimRewards points={you.points} />

          {/* Divider. */}
          <Rule className="my-10" />
        </>
      )}

      {/* ---------- ledger ---------- */}
      {/* LEDGER: header row then the top 20 rows. */}
      <section>
        {/* Fixed 4-column grid (rank | player | accuracy | points). */}
        <div className="grid grid-cols-[3rem_1fr_5rem_6rem] gap-2 pb-3 text-[11px] uppercase tracking-[0.2em] text-muted">
          <span>#</span>
          <span>Player</span>
          <span className="text-right">Acc</span>
          <span className="text-right">Points</span>
        </div>
        {/* Row list with hairline dividers. */}
        <div className="divide-y divide-border/40">
          {/* slice(0, 20): at most 20 rows. key = name + rank (name alone could in theory */}
          {/* collide). */}
          {rows.slice(0, 20).map((r) => (
            <Row key={`${r.name}-${r.rank}`} row={r} />
          ))}
        </div>
      </section>
    </div>
  );
}

// Row: one ledger line; the first three ranks show a medal instead of a number.
function Row({ row }: { row: LeaderRow }) {
  // Medal for ranks 1-3, null otherwise.
  const medal = row.rank === 1 ? "🥇" : row.rank === 2 ? "🥈" : row.rank === 3 ? "🥉" : null;
  return (
    // Row wrapper: spotlight effect (see onMouseMove).
    <div
      // Spotlight: on mouse move set CSS variables --mx/--my to the pointer position INSIDE the
      // row; the `.spot-row` CSS draws a radial gradient at that point. WHY CSS variables
      // (cross-Q)?  A: no React state => no re-render per mouse move.
      onMouseMove={(e) => {
        // currentTarget = the element the handler is attached to (the row), not a child.
        const el = e.currentTarget;
        // Row's position/size on screen.
        const r = el.getBoundingClientRect();
        // Pointer x relative to the row's left edge...
        el.style.setProperty("--mx", `${e.clientX - r.left}px`);
        // ... and y relative to the top edge.
        el.style.setProperty("--my", `${e.clientY - r.top}px`);
      }}
      // Highlight your own row with a green gradient.
      className={cn(
        "spot-row group grid grid-cols-[3rem_1fr_5rem_6rem] items-center gap-2 px-2 py-3 text-sm",
        row.isUser && "bg-gradient-to-r from-pitch/10 to-transparent",
      )}
    >
      {/* Column 1: medal or numeric rank. */}
      <span className="font-mono text-muted tabular-nums">
        {/* Medal if there is one, otherwise the rank number. */}
        {medal ? (
          <span className="inline-block transition-transform duration-300 group-hover:scale-125">
            {medal}
          </span>
        ) : (
          row.rank
        )}
      </span>
      {/* Column 2: player name + badges. */}
      <span className="flex items-center gap-2 truncate">
        {/* ball rolls in on hover */}
        {/* A football that slides in on row hover (starts at width 0 and opacity 0). */}
        <span
          aria-hidden
          className="-ml-1 w-0 -translate-x-2 text-[11px] opacity-0 transition-all duration-300 group-hover:w-4 group-hover:translate-x-0 group-hover:rotate-[360deg] group-hover:opacity-100"
        >
          ⚽
        </span>
        {/* Player name; turns green on hover; your own row is bold green. */}
        <span
          className={cn(
            "truncate transition-colors group-hover:text-pitch",
            row.isUser && "font-semibold text-pitch",
          )}
        >
          {row.name}
        </span>
        {/* Streak badge only when the streak is greater than 0. */}
        {row.streak > 0 && <span className="text-xs text-accent">🔥{row.streak}</span>}
        {/* 'you' tag on your own row. */}
        {row.isUser && (
          <span className="text-[10px] uppercase tracking-wider text-pitch/80">you</span>
        )}
      </span>
      {/* Column 3: accuracy as a percentage (0..1 -> 0..100). */}
      <span className="text-right font-mono text-muted tabular-nums">
        {Math.round(row.accuracy * 100)}%
      </span>
      {/* Column 4: points. */}
      <span className="text-right font-mono text-base font-semibold tabular-nums transition-colors group-hover:text-pitch">
        {row.points}
      </span>
    </div>
  );
}

// ClaimRewards: lets the player trade surplus points for DEVNET SOL. Flow: connect wallet -> sign a
// message -> POST /api/claim -> server transfers SOL -> deduct points locally.
function ClaimRewards({ points }: { points: number }) {
  // publicKey = connected wallet address (null if not connected); signMessage = ask the wallet to
  // sign arbitrary bytes (no transaction, no fee).
  const { publicKey, signMessage } = useWallet();
  // State machine for the button: idle -> claiming -> success | error | no_offers.
  const [status, setStatus] = useState<"idle" | "claiming" | "success" | "error" | "no_offers">("idle");
  // Transaction signature returned by the server (for the explorer link).
  const [tx, setTx] = useState("");

  // surplus = points above the 10,000 starting bankroll.
  const surplus = points - START_BALANCE;
  // Conversion rate: 1000 surplus points = 0.01 SOL (0.00001 per point).
  const claimAmount = Math.max(0, surplus) * 0.00001; // 1000 surplus = 0.01 SOL

  // Click handler (async because it awaits the wallet and the network).
  async function handleClaim() {
    // Guard: need a connected wallet that supports signMessage.
    if (!publicKey || !signMessage) return;
    
    // Nothing to claim -> show the 'no offers' message and stop.
    if (surplus <= 0) {
      setStatus("no_offers");
      return;
    }

    // Show 'Claiming...' and disable the button.
    setStatus("claiming");
    // try/catch: any wallet rejection or server error ends in the error state.
    try {
      // The message that gets signed (includes the surplus so the signature is for THIS claim).
      // HONEST NOTE: no nonce/expiry, so a signed message could be replayed (see /api/claim notes).
      const message = `Claim MatchPulse rewards for ${surplus} points`;
      // Wallet pops up a sign request; returns the signature as bytes. TextEncoder turns the string
      // into bytes.
      const sigBytes = await signMessage(new TextEncoder().encode(message));
      // Encode the signature bytes as base58 text for JSON.
      const signature = bs58.encode(sigBytes);

      // POST to our own API route; the server verifies the ed25519 signature with tweetnacl, then
      // pays out from the relayer wallet.
      const res = await fetch("/api/claim", {
        // JSON body.
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          publicKey: publicKey.toBase58(),
          amountSOL: claimAmount,
          signature,
          message,
        }),
      });
      // Parse the JSON reply.
      const data = await res.json();
      // Non-2xx -> throw so the catch block shows the error state.
      if (!res.ok) throw new Error(data.error || "Claim failed");

      // Success: deduct the claimed points from the local bankroll (localStorage).
      adjustBalance(-surplus); // Deduct points locally
      // Remember the on-chain tx signature (or the simulated one) for the explorer link.
      setTx(data.signature);
      setStatus("success");
    // Any failure: log and show the error message.
    } catch (e) {
      console.error(e);
      setStatus("error");
    }
  }

  // Render the claim card.
  return (
    <div className="my-8 rounded-2xl border border-pitch/30 bg-pitch/5 p-6 text-center">
      {/* Card title. */}
      <h3 className="mb-2 text-xl font-bold text-pitch">Claim Winnings</h3>
      <p className="mb-4 text-sm text-muted">
        {/* Text depends on whether there is a surplus. */}
        {surplus > 0 ? (
          <>
            You have a surplus of <strong className="text-foreground">{surplus.toLocaleString()} Pulse Points</strong> above the starting balance.
            <br />
            Claim them to your connected wallet as <strong className="text-sol-teal">{claimAmount.toFixed(4)} Devnet SOL</strong>!
          </>
        ) : (
          <>
            You need a balance greater than <strong className="text-foreground">{START_BALANCE.toLocaleString()}</strong> to claim.
            <br />
            Keep predicting matches to increase your stack!
          </>
        )}
      </p>
      
      {/* Three-way UI switch: no wallet -> connect button; claim succeeded -> explorer link; */}
      {/* otherwise the Sign & Claim button. The explorer link points at the DEVNET cluster. */}
      {!publicKey ? (
        <div className="flex justify-center">
          <WalletMultiButton style={{ background: "rgba(26,209,122,0.15)", color: "#1ad17a", border: "1px solid rgba(26,209,122,0.3)" }} />
        </div>
      ) : status === "success" ? (
        <div className="text-sm">
          <span className="text-pitch font-semibold">Claim Successful!</span>
          <br />
          <a href={`https://explorer.solana.com/tx/${tx}?cluster=devnet`} target="_blank" rel="noreferrer" className="mt-2 inline-block text-sol-purple hover:underline">
            View on Explorer ↗
          </a>
        </div>
      ) : (
        <div>
          {/* Claim button: disabled while the request is in flight; label switches to */}
          {/* 'Claiming...'. */}
          <button
            // onClick = handleClaim (the async function above).
            onClick={handleClaim}
            disabled={status === "claiming"}
            className="rounded-full bg-pitch px-8 py-3 text-sm font-bold text-background transition-transform hover:scale-105 disabled:opacity-50 disabled:hover:scale-100"
          >
            {status === "claiming" ? "Claiming..." : "Sign & Claim"}
          </button>
          {/* Error message (only in the error state). */}
          {status === "error" && <p className="mt-2 text-xs text-danger">Failed to claim. Please try again.</p>}
          {/* 'No offers' message when surplus <= 0. */}
          {status === "no_offers" && <p className="mt-2 text-xs text-muted">No offers claimable. Increase your balance first!</p>}
        </div>
      )}
    </div>
  );
}
