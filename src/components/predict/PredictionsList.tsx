// =====================================================================================
// FILE: src/components/predict/PredictionsList.tsx  -  THE LEDGER OF YOUR PAST PREDICTIONS (inside
// the collapsible 'Prediction history' on /predict)
// =====================================================================================
// KEYWORDS: props-driven list (predictions: Prediction[]), status colour map (Record<status,
// class>), pickLabel (human text for a pick), explorer link to the Solana anchor, spotlight hover
// via CSS variables, empty state.
// EACH ROW: match label + pick + odds + date (left), shortened on-chain signature linking to the
// explorer (middle, hidden on mobile), status (right: pending / won +points / lost / void).
// 'use client': uses a mouse handler.
"use client";

import Link from "next/link";
// pickLabel(pick, homeName, awayName): turns a pick object into text ('ARG', 'Draw', 'Over
// 2.5'...).
import { pickLabel } from "@/lib/solana/commitment";
// Prediction type: id, matchLabel, pick, oddsAtCommit, createdAt, signature, explorer, simulated,
// status, points.
import type { Prediction } from "@/lib/predictions";
import { cn, shortAddress } from "@/lib/utils";

// STATUS_TONE: colour class per settlement status. Record<Prediction['status'], string> makes the
// compiler demand an entry for every status.
const STATUS_TONE: Record<Prediction["status"], string> = {
  pending: "text-accent",
  won: "text-pitch",
  lost: "text-danger",
  void: "text-muted",
};

/**
 * Predictions ledger — open rows split by hairlines (no card chrome).
 * Each row: match + pick on the left, on-chain proof in the middle,
 * settlement status set big on the right.
 */
// Component: receives the saved predictions.
export function PredictionsList({ predictions }: { predictions: Prediction[] }) {
  // Empty state when there are none.
  if (predictions.length === 0) {
    return (
      <div className="py-10 text-center text-sm text-muted">
        No predictions yet.{" "}
        {/* Link to the matches page so the player can make a first pick. */}
        <Link href="/matches" className="text-pitch hover:underline">
          Pick a match →
        </Link>{" "}
        Your call is anchored on Solana the moment you lock it in.
      </div>
    );
  }

  // Return the list.
  return (
    // divide-y = hairline between rows.
    <div className="divide-y divide-border/40">
      {/* One row per prediction. */}
      {predictions.map((p) => {
        // matchLabel looks like 'ARG vs FRA': split on spaces and keep [home, (skipped 'vs'), away]
        // using array destructuring with an empty slot.
        const [homeCode, , awayCode] = p.matchLabel.split(" ");
        return (
          // Row element.
          <div
            // key = prediction id (stable).
            key={p.id}
            // Spotlight: on mouse move write the pointer position into CSS variables --mx/--my (see
            // `.spot-row` in globals.css); no React state so no re-render.
            onMouseMove={(e) => {
              const el = e.currentTarget;
              const r = el.getBoundingClientRect();
              el.style.setProperty("--mx", `${e.clientX - r.left}px`);
              el.style.setProperty("--my", `${e.clientY - r.top}px`);
            }}
            // Two-column grid on mobile, three from sm: (match | proof | status).
            className="spot-row grid grid-cols-[1fr_auto] items-center gap-4 px-2 py-4 sm:grid-cols-[1.4fr_1fr_auto]"
          >
            {/* match + pick */}
            {/* Column 1: match and pick. */}
            <div className="min-w-0">
              {/* Match label row. */}
              <div className="flex items-center gap-2">
                {/* e.g. 'ARG vs FRA' in monospace. */}
                <span className="font-mono text-sm font-semibold">{p.matchLabel}</span>
                {/* 'devnet' tag when p.simulated is true - i.e. the anchor came from the */}
                {/* simulated fallback or devnet rather than a mainnet transaction (the */}
                {/* signature may not exist on-chain). */}
                {p.simulated && (
                  <span className="text-[10px] uppercase tracking-wider text-muted/70">devnet</span>
                )}
              </div>
              {/* Second line: pick label, odds at the moment of commit, and the date. */}
              <div className="mt-0.5 text-xs text-muted">
                {pickLabel(p.pick, homeCode, awayCode)} · odds {p.oddsAtCommit.toFixed(2)} ·{" "}
                {new Date(p.createdAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
              </div>
            </div>

            {/* on-chain proof */}
            {/* Column 2: link to the Solana explorer for the anchor transaction (hidden on */}
            {/* small screens). */}
            <a
              href={p.explorer}
              // Open in a new tab.
              target="_blank"
              // noreferrer: don't leak the referrer and stop window.opener access.
              rel="noreferrer"
              className="hidden items-center gap-1.5 font-mono text-xs text-sol-purple transition-colors hover:text-sol-teal sm:flex"
              title="View on-chain anchor"
            >
              {/* Small shield icon (decorative). */}
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" aria-hidden>
                {/* Shield outline path. */}
                <path d="M12 2 4 5v6c0 5 3.5 8.5 8 11 4.5-2.5 8-6 8-11V5l-8-3Z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
              </svg>
              {shortAddress(p.signature, 5)} ↗
            </a>

            {/* status */}
            {/* Column 3: status text; colour from STATUS_TONE; 'won +N' shows the points */}
            {/* gained. */}
            <div className={cn("text-right font-mono text-sm font-semibold uppercase tracking-wider", STATUS_TONE[p.status])}>
              {p.status === "won" ? `won +${p.points}` : p.status}
            </div>
          </div>
        );
      })}
    </div>
  );
}
