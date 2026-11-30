// =====================================================================================
// FILE: src/app/predict/page.tsx  -  THE "/predict" ROUTE: player dashboard + prediction history +
// open markets + settled markets
// =====================================================================================
// KEYWORDS: Next.js App Router page (the file name page.tsx = the route), 'use client' (hooks +
// state), usePredictions (localStorage-backed hook), useFixtures (SWR polling), derived lists via
// .filter, two-column split with Math.ceil, collapsible panel animated with CSS grid-rows, full-
// bleed <video> hero.
// WHAT IT DOES: shows the player's stats (IdentityBar), a collapsible list of past predictions
// (PredictionsList), then two lanes of OPEN matches and two lanes of FINISHED matches; clicking a
// row opens the match page where the prediction is actually made (PredictPanel).
// CROSS-Q: WHY a Client Component?  A: it uses useState/hooks and browser-only storage; there is no
// server data fetching here. WHY no backend for predictions?  A: they are saved in the browser
// (localStorage) and anchored on-chain via /api/commit - no accounts or database.
// 'use client' = this module and its imports run in the browser (needed for useState and the custom
// hooks below).
"use client";

// useState: a tiny piece of local UI state (whether the history panel is open).
import { useState } from "react";
// usePredictions: reads the saved predictions + computed stats (win rate, streak...) from
// localStorage.
import { usePredictions } from "@/lib/usePredictions";
// useFixtures: SWR hook that polls /api/fixtures every few seconds and returns { data: { fixtures,
// live } }.
import { useFixtures } from "@/lib/hooks";
// IdentityBar = the stats strip; PredictionsList = the list of past calls; FixtureRow = one match
// row (link to /match/[id]).
import { IdentityBar } from "@/components/predict/IdentityBar";
import { PredictionsList } from "@/components/predict/PredictionsList";
import { FixtureRow } from "@/components/match/FixtureRow";
// Rule = a thin decorative divider line.
import { Rule } from "@/components/ui/Rule";
// cn = className merger (clsx + tailwind-merge) so conditional classes don't conflict.
import { cn } from "@/lib/utils";
// Type-only import (erased at build time) - Fixture is the shared domain type.
import type { Fixture } from "@/lib/txline";

// OpenLane = one reusable column of match rows, used 4 times below (2 for open matches, 2 for
// finished ones).
/** One column of the two-lane open-matches grid (live-page pattern). */
function OpenLane({ fixtures }: { fixtures: Fixture[] }) {
  // Render nothing for an empty column (avoids an empty bordered box).
  if (fixtures.length === 0) return null;
  return (
    // min-w-0 stops long content from stretching the CSS grid column; divide-y draws a hairline
    // between rows; rounded border = the lane card.
    <div className="min-w-0 divide-y divide-border rounded-2xl border border-border/40 p-3 sm:p-4">
      {/* One <FixtureRow> per match; key={f.id} gives React a stable identity for */}
      {/* reconciliation. */}
      {/* compact = the smaller row variant used in lanes. */}
      {fixtures.map((f) => (
        <FixtureRow key={f.id} fixture={f} compact />
      ))}
    </div>
  );
}

// The page component (default export is what Next.js renders for the route).
export default function PredictPage() {
  // predictions = array of saved predictions; stats = derived summary (total, wins, streak...) for
  // the dashboard.
  const { predictions, stats } = usePredictions();
  // data is undefined until the first fetch returns, hence the `data?.` optional chaining below.
  const { data } = useFixtures();
  // histOpen: is the prediction-history panel expanded? Starts collapsed.
  const [histOpen, setHistOpen] = useState(false);

  // OPEN markets = playable ones. WHY filter out 'postponed'/'finished' (cross-Q): a postponed
  // match has no clock or odds, so it would render a dead card.
  // Open = playable markets only (postponed no-shows would render a dead card).
  // `data?.fixtures ?? []` = safe default while loading, so .filter never runs on undefined.
  const open = (data?.fixtures ?? []).filter(
    // Keep scheduled, live and halftime matches.
    (f) => f.status === "scheduled" || f.status === "live" || f.status === "halftime",
  );
  // Math.ceil(n/2): size of the first column (so with an odd count the left lane gets the extra
  // row).
  const half = Math.ceil(open.length / 2);
  // First half goes to the left lane...
  const colA = open.slice(0, half);
  // ...the rest to the right lane (a simple two-column split, no masonry/virtualisation needed for
  // a few matches).
  const colB = open.slice(half);

  // SETTLED markets: finished matches stay visible (read-only) so the page isn't empty between live
  // fixtures.
  // Settled markets: finished matches keep a read-only, on-chain-settled market
  // so the surface stays populated between live fixtures — tap through to review
  // the final odds, the winning side, and the verification proof.
  // Only status === 'finished'.
  const finished = (data?.fixtures ?? []).filter((f) => f.status === "finished");
  // Same two-column split for the finished list.
  const fHalf = Math.ceil(finished.length / 2);
  const finA = finished.slice(0, fHalf);
  const finB = finished.slice(fHalf);

  // Return the JSX tree. Everything below is layout; the data logic is already above.
  return (
    // pb-28 leaves space at the bottom so fixed UI (e.g. the header/cursor) never covers the last
    // row.
    <div className="pb-28">
      {/* ================= FULL-BLEED VIDEO DASHBOARD HERO ================= */}
      {/* HERO section: relative + overflow-hidden so the absolutely-positioned video and */}
      {/* veils are clipped to it; height 46% of the small viewport (svh = mobile-browser */}
      {/* safe). */}
      <section className="relative flex h-[46svh] min-h-[340px] w-full items-center overflow-hidden">
        <video
          // absolute inset-0 + object-cover = the video fills the hero like a background;
          // opacity-45 keeps text readable.
          className="absolute inset-0 h-full w-full object-cover opacity-45"
          // Video file served from /public/videos.
          src="/videos/ball-kick.mp4"
          // autoPlay + muted + playsInline: browsers only allow autoplay when MUTED, and iOS needs
          // playsInline to avoid fullscreen.
          autoPlay
          muted
          loop
          // loop = replays endlessly (decorative).
          playsInline
        />
        {/* readability veils */}
        {/* Two gradient 'veils' (absolute overlays) fade the video toward the page */}
        {/* background so the heading stays legible. */}
        <div className="absolute inset-0 bg-gradient-to-r from-background/85 via-background/30 to-background/60" />
        <div className="absolute inset-0 bg-gradient-to-b from-background/50 via-transparent to-background" />

        {/* Heading block sits above the video (z-10) and is centred with a max width. */}
        <div className="relative z-10 mx-auto w-full max-w-6xl px-5 pt-10">
          {/* Pill badge: small status line explaining the product promise. */}
          <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-white/10 bg-black/30 px-4 py-1.5 text-xs text-sol-teal backdrop-blur">
            {/* Tiny teal dot (decorative). */}
            <span className="h-1.5 w-1.5 rounded-full bg-sol-teal" />
            Timestamped on Solana · settled by TxLINE
          </div>
          {/* H1 with a gradient-clipped word (.gradient-text is a custom CSS class in */}
          {/* globals.css). */}
          <h1 className="text-display text-5xl font-extrabold sm:text-7xl">
            Predict &amp; <span className="gradient-text">Prove</span>
          </h1>
          {/* Sub-heading explaining 'hash + timestamp on Solana before kickoff, auto-settled */}
          {/* against verified TxLINE results'. */}
          <p className="mt-4 max-w-xl text-sm text-foreground/80 sm:text-base">
            Every call is hashed and timestamped on Solana before kickoff — provably fair,
            auto-settled against verified TxLINE results.
          </p>
        </div>
      </section>

      {/* Main content container. */}
      <div className="mx-auto w-full max-w-6xl px-5">
        {/* ================= PLAYER DASHBOARD ================= */}
        {/* PLAYER DASHBOARD: passes the derived stats to IdentityBar (pure presentational). */}
        <div className="mt-12">
          <IdentityBar stats={stats} />
        </div>

        {/* Collapsible history card. */}
        {/* prediction history — collapsible, right in the dashboard */}
        <div className="mt-10 overflow-hidden rounded-2xl border border-border/40">
          {/* Toggle button: the whole header row is clickable. Using a real <button> keeps */}
          {/* it keyboard-accessible. */}
          <button
            // Functional update setHistOpen(v => !v): flips the boolean based on the previous value
            // (safe even if batched).
            onClick={() => setHistOpen((v) => !v)}
            className="flex w-full items-center justify-between px-5 py-4 text-left transition-colors hover:bg-surface/60"
          >
            {/* Label with a live count of saved predictions. */}
            <span className="text-xs font-semibold uppercase tracking-[0.25em] text-muted">
              Prediction history
              <span className="ml-3 font-mono normal-case tracking-normal text-pitch">
                {predictions.length} on-chain
              </span>
            </span>
            {/* Chevron: rotates 180deg and turns green when open (CSS transition). */}
            <span
              // cn(base, condition && extra): adds the rotate class only while histOpen is true.
              className={cn(
                "text-muted transition-transform duration-300",
                histOpen && "rotate-180 text-pitch",
              )}
              // aria-hidden: purely decorative glyph, hidden from screen readers.
              aria-hidden
            >
              ▾
            </span>
          </button>
          {/* Collapse trick: a CSS grid whose row goes grid-rows-[0fr] -> [1fr]; animating */}
          {/* the grid track size animates the HEIGHT from 0 to auto with only CSS (no */}
          {/* measuring in JS, no max-height hack). */}
          <div
            className={cn(
              "grid transition-all duration-500 ease-out",
              // Open: 1fr row + visible; closed: 0fr row + transparent.
              histOpen ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0",
            )}
          >
            {/* overflow-hidden on the inner wrapper is REQUIRED so content is clipped while */}
            {/* the row is 0fr. */}
            <div className="overflow-hidden">
              <div className="border-t border-border/40 px-4 pb-3">
                {/* The list renders the saved predictions (each shows its on-chain status */}
                {/* and result). */}
                <PredictionsList predictions={predictions} />
              </div>
            </div>
          </div>
        </div>

        {/* Decorative divider between dashboard and markets. */}
        <Rule />

        {/* ================= OPEN MATCHES — two lanes ================= */}
        {/* OPEN MATCHES section. */}
        <section>
          <div className="mb-6 flex items-baseline justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-[0.3em] text-muted">
              Open matches
            </h2>
            {/* Count of playable markets. */}
            <span className="font-mono text-xs text-muted">{open.length} available</span>
          </div>
          {/* Empty-state ternary: lanes if there are open matches... */}
          {/* Two-column grid on large screens (lg:grid-cols-2); items-start stops short */}
          {/* columns stretching. */}
          {/* ...otherwise a friendly empty message (points the user to the settled results */}
          {/* below). */}
          {open.length ? (
            <div className="grid items-start gap-4 lg:grid-cols-2">
              <OpenLane fixtures={colA} />
              <OpenLane fixtures={colB} />
            </div>
          ) : (
            <p className="py-10 text-center text-sm text-muted">
              No live or upcoming markets right now — review settled results below.
            </p>
          )}
        </section>

        {/* ================= RECENT RESULTS — settled markets ================= */}
        {/* Only render the 'Recent results' section when there is at least one finished */}
        {/* match. */}
        {/* Section header row with title on the left and a count on the right. */}
        {/* Same two-lane layout as above, fed with the finished lists. */}
        {finished.length > 0 && (
          <section className="mt-12">
            <div className="mb-6 flex items-baseline justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-[0.3em] text-muted">
                Recent results
                {/* 'settled on-chain' hint: finished matches have a verification anchor */}
                {/* (simulated in mock mode). */}
                <span className="ml-3 normal-case tracking-normal text-pitch">· settled on-chain</span>
              </h2>
              <span className="font-mono text-xs text-muted">{finished.length} matches</span>
            </div>
            <div className="grid items-start gap-4 lg:grid-cols-2">
              <OpenLane fixtures={finA} />
              <OpenLane fixtures={finB} />
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
