// =====================================================================================
// FILE: src/components/match/StatsPanel.tsx  -  "MATCH STATS" DUEL BOARD: two team headers + rows
// (possession, shots, on target, corners, cards, fouls/free kicks, xG) with mirrored bars
// =====================================================================================
// KEYWORDS: data-source priority chain (pre-match zeros > live per-side detail > TxLINE real totals
// > simulated stats), hover side detection (left 40% / right 40%), controlled hover state, mirrored
// proportional bars (home share %), inline SVG icon switch, useMemo.
// WHICH NUMBERS ARE REAL?  Row source in order: (1) status 'scheduled' -> zero board; (2)
// fixture.live (ESPN / API-Football / TxLINE-decoded / synthetic estimate, shown in the badge); (3)
// fixture.liveStats (TxLINE's REAL cumulative corners + yellow cards only); (4)
// computeStats(fixture) = SIMULATED numbers (matchStats.ts).
// CROSS-Q: WHY a priority chain?  A: different providers return different fields; the UI shows the
// most real data available and labels its provenance.
// 'use client': hover state and mouse events.
"use client";

import { useMemo, useRef, useState } from "react";
// Fixture type.
import type { Fixture } from "@/lib/txline";
// computeStats: simulated fallback stats (lib/matchStats.ts).
import { computeStats } from "@/lib/matchStats";
// Flag component for the team headers.
import { Flag } from "./Flag";
import { cn } from "@/lib/utils";

/**
 * Match stats — a two-sided duel board. Big flag/name headers anchor each
 * side; hovering a half pulls that whole column forward (the other side dims
 * and blurs), hovering a row lifts it with a spotlight strip. Center icons sit
 * in emblems so the stack reads like a broadcast graphic, not a table.
 */

// Side: which half the mouse is over.
type Side = "home" | "away" | null;

// Icon: tiny inline SVG per stat kind (kind string -> picture).
function Icon({ kind }: { kind: string }) {
  // Shared SVG props (size, viewBox, no fill); `as const` keeps the literal types.
  const common = { width: 15, height: 15, viewBox: "0 0 24 24", fill: "none" } as const;
  // switch on the icon kind.
  switch (kind) {
    // Possession: a circle with a filled half.
    case "possession":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2" />
          <path d="M12 3a9 9 0 0 1 0 18Z" fill="currentColor" />
        </svg>
      );
    // xG: a four-point star/spark.
    case "xg":
      return (
        <svg {...common}>
          <path d="M12 3l2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2Z" fill="currentColor" />
        </svg>
      );
    // Shots: a lightning-bolt shape.
    case "shots":
      return (
        <svg {...common}>
          <path d="M13 2 4 14h6l-1 8 9-12h-6l1-8Z" fill="currentColor" />
        </svg>
      );
    // On target: concentric circles (a target).
    case "target":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2" />
          <circle cx="12" cy="12" r="4.5" stroke="currentColor" strokeWidth="2" />
          <circle cx="12" cy="12" r="1.4" fill="currentColor" />
        </svg>
      );
    // Corner: a flag on a pole.
    case "corner":
      return (
        <svg {...common}>
          <path d="M6 21V4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          <path d="M6 4c4-2 7 2 12 0v7c-5 2-8-2-12 0" fill="currentColor" opacity="0.9" />
        </svg>
      );
    // Card: a tilted rounded rectangle.
    case "card":
      return (
        <svg {...common}>
          <rect x="7" y="4" width="11" height="16" rx="2" fill="currentColor" transform="rotate(8 12 12)" />
        </svg>
      );
    // Unknown kind -> no icon.
    default:
      return null;
  }
}

// RowDef: one stat row (icon key, label, home value, away value, optional formatter such as 'n%').
interface RowDef {
  icon: string;
  label: string;
  home: number;
  away: number;
  format?: (n: number) => string;
}

// StatRow: draws one row; the parent decides which side/row is hovered.
function StatRow({
  def,
  side,
  active,
  onEnter,
}: {
  def: RowDef;
  side: Side;
  active: boolean;
  onEnter: () => void;
}) {
  // Formatter: custom if provided, otherwise plain number as text.
  const fmt = def.format ?? ((n: number) => String(n));
  // Sum of both sides (denominator for the bar).
  const total = def.home + def.away;
  // Home share of the bar in %; both 0 -> 50/50 (avoids dividing by zero which would paint one side
  // full).
  // 0-0 rows split the bar evenly — `home/total` would paint away full-width.
  const homePct = total === 0 ? 50 : (def.home / total) * 100;
  // Who leads this stat? (the leader is bolded and coloured).
  const homeLeads = def.home > def.away;
  const awayLeads = def.away > def.home;

  return (
    // Row wrapper: hover on the row marks it active.
    <div
      onMouseEnter={onEnter}
      // Active row gets a soft gradient background.
      className={cn(
        "relative px-4 py-4 transition-colors duration-300 sm:px-8",
        active && "bg-gradient-to-r from-pitch/[0.06] via-surface/60 to-sol-purple/[0.06]",
      )}
    >
      {/* Top line: home value | icon + label | away value. */}
      <div className="flex items-center justify-between">
        {/* home value */}
        {/* Home value: bigger when the row is active, green when leading, scales/glows when */}
        {/* the home side is hovered, blurs when the away side is hovered. */}
        <span
          className={cn(
            "min-w-16 font-mono tabular-nums transition-all duration-300",
            active ? "text-3xl" : "text-xl",
            homeLeads ? "font-bold text-pitch" : "text-foreground/80",
            side === "home" && "scale-110 text-pitch drop-shadow-[0_0_16px_rgba(26,209,122,0.5)]",
            side === "away" && "opacity-30 blur-[1px]",
          )}
        >
          {fmt(def.home)}
        </span>

        {/* centre emblem + label */}
        {/* Centre: round icon emblem + label. */}
        <span className="flex items-center gap-2.5">
          {/* Emblem circle (green when the row is active). */}
          <span
            className={cn(
              "flex h-8 w-8 items-center justify-center rounded-full border transition-all duration-300",
              active
                ? "border-pitch/50 bg-pitch/10 text-pitch shadow-[0_0_16px_rgba(26,209,122,0.3)]"
                : "border-border bg-surface-2/70 text-muted",
            )}
          >
            {/* The icon for this stat. */}
            <Icon kind={def.icon} />
          </span>
          {/* Stat label (e.g. 'Possession'). */}
          <span
            className={cn(
              "text-[11px] uppercase tracking-[0.2em] transition-colors duration-300",
              active ? "text-foreground" : "text-muted",
            )}
          >
            {def.label}
          </span>
        </span>

        {/* away value */}
        {/* Away value (mirror of the home value). */}
        <span
          className={cn(
            "min-w-16 text-right font-mono tabular-nums transition-all duration-300",
            active ? "text-3xl" : "text-xl",
            awayLeads ? "font-bold text-sol-purple" : "text-foreground/80",
            side === "away" && "scale-110 text-sol-purple drop-shadow-[0_0_16px_rgba(153,69,255,0.55)]",
            side === "home" && "opacity-30 blur-[1px]",
          )}
        >
          {fmt(def.away)}
        </span>
      </div>

      {/* mirrored bars from centre */}
      {/* Mirrored bars: home bar grows from the centre to the left, away bar from the centre */}
      {/* to the right. */}
      <div className="mt-2.5 flex items-center gap-2">
        {/* Left half container, justify-end = bar anchored to the centre. */}
        <div className="flex h-1.5 flex-1 justify-end">
          {/* Home bar: width = home share; thicker with a glow when the home side is */}
          {/* hovered. */}
          <div
            className={cn(
              "rounded-full bg-gradient-to-l from-pitch to-pitch-dim transition-all duration-500",
              side === "home" ? "h-2.5 -my-0.5 shadow-[0_0_14px_rgba(26,209,122,0.6)]" : "",
              side === "away" && "opacity-25",
            )}
            style={{ width: `${homePct}%` }}
          />
        </div>
        {/* Centre dot between the two bars. */}
        <span className={cn("h-1.5 w-1.5 rounded-full transition-colors", active ? "bg-foreground/60" : "bg-border")} />
        {/* Right half container. */}
        <div className="flex h-1.5 flex-1">
          {/* Away bar: width = the remaining share. */}
          <div
            className={cn(
              "rounded-full bg-gradient-to-r from-sol-purple to-sol-purple/50 transition-all duration-500",
              side === "away" ? "h-2.5 -my-0.5 shadow-[0_0_14px_rgba(153,69,255,0.65)]" : "",
              side === "home" && "opacity-25",
            )}
            style={{ width: `${100 - homePct}%` }}
          />
        </div>
      </div>
    </div>
  );
}

// StatsPanel: receives the fixture.
export function StatsPanel({ fixture }: { fixture: Fixture }) {
  // Simulated stats computed once per fixture change (only used in the last fallback branch).
  const stats = useMemo(() => computeStats(fixture), [fixture]);
  // Ref used to measure the panel for hover detection.
  const ref = useRef<HTMLDivElement>(null);
  // Which half is hovered (home / away / none).
  const [side, setSide] = useState<Side>(null);
  // Which row is hovered (-1 = none).
  const [row, setRow] = useState<number>(-1);
  // Pre-match: show the labelled board at zero instead of an empty box.
  // Pre-match: show the full labelled board at zero rather than an empty box —
  // the page reads as "ready to go" instead of broken.
  // True while the match hasn't started.
  const preMatch = fixture.status === "scheduled";

  // PRIORITY: full per-side detail (ESPN/API-Football/live) first; otherwise TxLINE's real totals
  // (corners and cards).
  // Full per-side detail (ESPN/API-Football/live) takes precedence; fall back to
  // TxLINE's real cumulative totals (corners/cards) when that's all we have.
  // live = per-side detail (undefined pre-match).
  const live = preMatch ? undefined : fixture.live;
  // real = TxLINE cumulative corners / yellow cards (undefined pre-match).
  const real = preMatch ? undefined : fixture.liveStats;
  // rows: nested ternary choosing the row set, see the four branches below.
  const rows: RowDef[] = preMatch
    // Branch 1 - pre-match: zero rows (possession shows '—' because the formatter returns a dash).
    ? [
        { icon: "possession", label: "Possession", home: 50, away: 50, format: () => "—" },
        { icon: "shots", label: "Shots", home: 0, away: 0 },
        { icon: "target", label: "On target", home: 0, away: 0 },
        { icon: "corner", label: "Corners", home: 0, away: 0 },
        { icon: "card", label: "Yellow cards", home: 0, away: 0 },
        { icon: "shots", label: "Fouls", home: 0, away: 0 },
      ]
    // Branch 2 - live detail available.
    : live
    ? [
        // Possession in % from the live feed.
        { icon: "possession", label: "Possession", home: live.possession.home, away: live.possession.away, format: (n) => `${n}%` },
        { icon: "shots", label: "Shots", home: live.shots.home, away: live.shots.away },
        { icon: "target", label: "On target", home: live.shots.onTargetHome, away: live.shots.onTargetAway },
        // Corners and yellow cards come from TxLINE's cumulative `liveStats` when present (else 0).
        { icon: "corner", label: "Corners", home: real?.corners[0] ?? 0, away: real?.corners[1] ?? 0 },
        { icon: "card", label: "Yellow cards", home: real?.yellowCards[0] ?? 0, away: real?.yellowCards[1] ?? 0 },
        // Red cards row only if at least one red card was shown (spread of an array or an empty
        // array).
        ...(live.redCards.home + live.redCards.away > 0
          ? [{ icon: "card", label: "Red cards", home: live.redCards.home, away: live.redCards.away }]
          : []),
        // Fourth row label depends on the provider: ESPN/API-Football report FOULS, other sources
        // report FREE KICKS.
        { icon: "shots", label: live.source === "api-football" || live.source === "espn" ? "Fouls" : "Free kicks", home: live.freeKicks.home, away: live.freeKicks.away },
      ]
    // Branch 3 - only TxLINE's real totals: corners and yellow cards.
    : real
    ? [
        { icon: "corner", label: "Corners", home: real.corners[0], away: real.corners[1] },
        { icon: "card", label: "Yellow cards", home: real.yellowCards[0], away: real.yellowCards[1] },
      ]
    // Branch 4 - nothing real available: SIMULATED stats (possession, xG, shots, on target,
    // corners, fouls).
    : [
        { icon: "possession", label: "Possession", home: stats.possessionHome, away: 100 - stats.possessionHome, format: (n) => `${n}%` },
        { icon: "xg", label: "Expected goals", home: stats.xg[0], away: stats.xg[1], format: (n) => n.toFixed(2) },
        { icon: "shots", label: "Shots", home: stats.shots[0], away: stats.shots[1] },
        { icon: "target", label: "On target", home: stats.onTarget[0], away: stats.onTarget[1] },
        { icon: "corner", label: "Corners", home: stats.corners[0], away: stats.corners[1] },
        { icon: "card", label: "Fouls", home: stats.fouls[0], away: stats.fouls[1] },
      ];

  // onMove: which half is the mouse over?
  function onMove(e: React.MouseEvent) {
    // Panel rectangle on screen.
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    // Horizontal position as a fraction 0..1.
    const x = (e.clientX - r.left) / r.width;
    // Left 40% = home, right 40% = away, middle = none.
    setSide(x < 0.4 ? "home" : x > 0.6 ? "away" : null);
  }

  // Return the board.
  return (
    <section
      // Attach the ref.
      ref={ref}
      // Track the mouse.
      onMouseMove={onMove}
      // Leaving the panel clears both highlights.
      onMouseLeave={() => {
        setSide(null);
        setRow(-1);
      }}
    >
      {/* Title row with a status pill. */}
      <h2 className="mb-8 flex items-center justify-center gap-2 text-center text-xs font-semibold uppercase tracking-[0.3em] text-muted">
        Match stats
        {/* Pill: 'awaiting kick-off' pre-match; otherwise (when there is live or real data) */}
        {/* a source badge - 'real · ESPN', 'real · API-Football', 'estimated' (synthetic) or */}
        {/* 'live · TxLINE'. */}
        {preMatch ? (
          <span className="flex items-center gap-1 rounded-full border border-border px-2 py-0.5 text-[10px] normal-case tracking-normal text-muted">
            awaiting kick-off
          </span>
        ) : (live || real) && (
          <span className="flex items-center gap-1 rounded-full border border-pitch/30 bg-pitch/5 px-2 py-0.5 text-[10px] normal-case tracking-normal text-pitch">
            <span className="live-dot h-1 w-1 rounded-full bg-pitch" />
            {live?.source === "espn" ? "real · ESPN" : live?.source === "api-football" ? "real · API-Football" : live?.source === "synth" ? "estimated" : "live · TxLINE"}
          </span>
        )}
      </h2>

      {/* Duel header: home flag + name on the left, 'vs' in the centre, away name + flag on */}
      {/* the right. */}
      {/* duel header */}
      {/* Header row. */}
      <div className="mb-6 flex items-center justify-between px-4 sm:px-8">
        {/* Home block (grows when hovered, fades when the other side is hovered). */}
        <div
          className={cn(
            "flex items-center gap-4 transition-all duration-300",
            side === "home" && "scale-105",
            side === "away" && "opacity-35",
          )}
        >
          {/* Home flag with a green ring while hovered. */}
          <Flag
            iso={fixture.home.iso}
            code={fixture.home.code}
            className={cn(
              "h-9 w-[52px] transition-all duration-300",
              side === "home" && "ring-2 ring-pitch/60 shadow-[0_0_24px_rgba(26,209,122,0.45)]",
            )}
          />
          {/* Home team name. */}
          <span className={cn("text-display text-xl font-bold sm:text-2xl", side === "home" && "text-pitch")}>
            {fixture.home.name}
          </span>
        </div>
        {/* 'vs' separator. */}
        <span className="font-mono text-xs text-muted">vs</span>
        {/* Away block (mirror). */}
        <div
          className={cn(
            "flex items-center gap-4 transition-all duration-300",
            side === "away" && "scale-105",
            side === "home" && "opacity-35",
          )}
        >
          {/* Away team name. */}
          <span className={cn("text-display text-xl font-bold sm:text-2xl", side === "away" && "text-sol-purple")}>
            {fixture.away.name}
          </span>
          {/* Away flag with a purple ring while hovered. */}
          <Flag
            iso={fixture.away.iso}
            code={fixture.away.code}
            className={cn(
              "h-9 w-[52px] transition-all duration-300",
              side === "away" && "ring-2 ring-sol-purple/60 shadow-[0_0_24px_rgba(153,69,255,0.5)]",
            )}
          />
        </div>
      </div>

      {/* The stat rows in a bordered card with dividers. */}
      <div className="overflow-hidden rounded-2xl border border-border/40 bg-surface/20 divide-y divide-border/25">
        {/* One StatRow per row; key = label; active = this row is hovered; onEnter sets the */}
        {/* hovered row. */}
        {rows.map((def, i) => (
          <StatRow key={def.label} def={def} side={side} active={row === i} onEnter={() => setRow(i)} />
        ))}
      </div>
    </section>
  );
}
