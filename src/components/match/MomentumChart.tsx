// =====================================================================================
// FILE: src/components/match/MomentumChart.tsx  -  THE "MOMENTUM" CHART on the match page (inline
// SVG, no chart library)
// =====================================================================================
// KEYWORDS: hand-written SVG (viewBox, <path d="M...L...">, <line>, <circle>), coordinate mapping
// functions x(i) / y(pct), hover scrubbing (onMouseMove -> getBoundingClientRect -> state), three
// variants chosen by match state, useMemo, area fill with <linearGradient>.
// THREE MODES (the MomentumChart wrapper picks): scheduled -> PreMatchMomentum (flat 50% line +
// 'Match not started'); fixture.oddsHistory has >= 3 points -> MarketMomentum (REAL win-probability
// line from TxLINE odds history); otherwise -> SimulatedMomentum (per-minute bars from
// computeMomentum - a SEEDED RANDOM WALK that spikes around goals, NOT real data).
// CROSS-Q: WHY SVG by hand instead of Recharts/Chart.js?  A: tiny and fully styled with CSS
// variables, no extra dependency or bundle weight. WHY viewBox + w-full?  A: the drawing scales to
// any width while coordinates stay in a fixed 900x230 space.
// 'use client': mouse handlers and state.
"use client";

// useMemo caches the momentum series; useRef gets the <svg> element; useState holds the hovered
// position.
import { useMemo, useRef, useState } from "react";
import type { Fixture } from "@/lib/txline";
// computeMomentum: simulated per-minute dominance values (-1..+1) from lib/matchStats.ts.
import { computeMomentum } from "@/lib/matchStats";
import { cn } from "@/lib/utils";

/**
 * Momentum. When the fixture carries a real TxLINE odds time-series
 * (`oddsHistory`), we render **market momentum** — how the de-margined win
 * probability actually moved over the match. Otherwise we fall back to the
 * simulated per-minute pressure view (demo feed).
 */
// Wrapper: choose the right variant for the match state.
export function MomentumChart({ fixture }: { fixture: Fixture }) {
  // Not started -> flat frame.
  if (fixture.status === "scheduled") {
    return <PreMatchMomentum fixture={fixture} />;
  }
  // Real odds series with at least 3 points -> market momentum (the line needs at least 3 points to
  // be meaningful).
  if (fixture.oddsHistory && fixture.oddsHistory.length >= 3) {
    return <MarketMomentum fixture={fixture} />;
  }
  // Fallback -> simulated pressure bars.
  return <SimulatedMomentum fixture={fixture} />;
}

/**
 * Pre-match: the fully-labelled chart frame with a flat 50% line — the market
 * hasn't moved because the match hasn't started. Keeps the page dressed
 * instead of showing an empty box.
 */
// PreMatchMomentum: the framed chart with a flat 50/50 line.
function PreMatchMomentum({ fixture }: { fixture: Fixture }) {
  // SVG coordinate space: 900 x 230 units.
  const W = 900;
  const H = 230;
  // Inner padding of 8 units.
  const pad = 8;
  // y of the 50% line: pad + half of the drawable height.
  const y50 = pad + 0.5 * (H - 2 * pad);

  // Return the frame.
  return (
    <section className="relative">
      {/* Title row. */}
      <div className="mb-6 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-xs font-semibold uppercase tracking-[0.3em] text-muted">
          Market momentum
          <span className="ml-2 normal-case tracking-normal text-muted">· win probability · from TxLINE odds</span>
        </h2>
      </div>

      {/* Top-right readout: both teams at 50%. */}
      <div className="pointer-events-none absolute right-0 top-0 font-mono text-sm">
        <span className="text-pitch">{fixture.home.code} 50%</span>
        <span className="px-2 text-muted">·</span>
        <span className="text-sol-purple">{fixture.away.code} 50%</span>
      </div>

      {/* Chart container (relative so the overlay can sit on top). */}
      <div className="relative">
        {/* SVG with viewBox so it scales; role='img' + aria-label make it accessible. */}
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Win probability (match not started)">
          {/* Dashed horizontal 50% reference line (strokeDasharray '3 5'). */}
          <line x1={pad} y1={y50} x2={W - pad} y2={y50} stroke="var(--border)" strokeWidth="1" strokeDasharray="3 5" />
          {/* '50%' label. */}
          <text x={pad + 2} y={y50 - 4} fontSize="9" fill="var(--muted)">50%</text>
          {/* Flat green line across the chart at 50%. */}
          <path d={`M${pad} ${y50} L${W - pad} ${y50}`} fill="none" stroke="var(--pitch)" strokeWidth="2.5" opacity="0.5" />
        </svg>

        {/* Overlay pill centred on the chart: 'Match not started'. */}
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <span className="rounded-full border border-border/60 bg-surface/85 px-4 py-1.5 text-[11px] font-medium uppercase tracking-[0.2em] text-muted backdrop-blur-sm">
            Match not started
          </span>
        </div>
      </div>

      {/* X-axis captions: kickoff and full time. */}
      <div className="mt-2 flex justify-between font-mono text-[10px] text-muted">
        <span>kickoff</span>
        <span>full time</span>
      </div>
    </section>
  );
}

// MarketMomentum: REAL home-win-probability history (from TxLINE odds) as a line + area chart with
// a hover readout.
/** Real market momentum: home win probability over time, from TxLINE odds. */
function MarketMomentum({ fixture }: { fixture: Fixture }) {
  // Odds history: [{ home, draw?, away }] percentages over time (non-null asserted because the
  // wrapper checked).
  const hist = fixture.oddsHistory!;
  // Ref to the SVG for mouse maths.
  const svgRef = useRef<SVGSVGElement>(null);
  // Hover x position in SVG units (null when not hovering).
  const [hoverX, setHoverX] = useState<number | null>(null);

  // Same 900x230 coordinate space and padding.
  const W = 900;
  const H = 230;
  const pad = 8;
  // x(i): index -> horizontal position (first point at the left padding, last at the right).
  const x = (i: number) => pad + (i / (hist.length - 1)) * (W - 2 * pad);
  // y(pct): percentage 0-100 -> vertical position (100% at the top; SVG y grows downward, hence 1 -
  // pct/100).
  const y = (pct: number) => pad + (1 - pct / 100) * (H - 2 * pad);

  // homePath: SVG path string 'M x y L x y ...' (M = move to the first point, L = line to the
  // next).
  const homePath = hist.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(p.home).toFixed(1)}`).join(" ");
  // areaPath: the same line closed down to the bottom corners (Z) so it can be filled as an area.
  const areaPath = `${homePath} L${x(hist.length - 1).toFixed(1)} ${H - pad} L${x(0).toFixed(1)} ${H - pad} Z`;

  // hi = index of the hovered data point: no hover -> the latest point; else the nearest index,
  // clamped to 0..length-1.
  const hi =
    hoverX == null
      ? hist.length - 1
      : Math.max(0, Math.min(hist.length - 1, Math.round(((hoverX - pad) / (W - 2 * pad)) * (hist.length - 1))));
  // cur = the data point shown in the readout.
  const cur = hist[hi];

  // Return the chart.
  return (
    <section className="relative">
      <div className="mb-6 flex flex-wrap items-baseline justify-between gap-2">
        {/* right side of this row belongs to the absolute probability readout */}
        {/* Title row. */}
        <h2 className="text-xs font-semibold uppercase tracking-[0.3em] text-muted">
          Market momentum
          <span className="ml-2 normal-case tracking-normal text-pitch">· live win probability · from TxLINE odds</span>
        </h2>
      </div>

      {/* Top-right readout: current (or hovered) home/away percentages. */}
      <div className="pointer-events-none absolute right-0 top-0 font-mono text-sm">
        <span className="text-pitch">{fixture.home.code} {cur.home}%</span>
        <span className="px-2 text-muted">·</span>
        <span className="text-sol-purple">{fixture.away.code} {cur.away}%</span>
      </div>

      {/* The SVG: crosshair cursor; moving the mouse converts the pointer x to SVG units */}
      {/* (screen px / width * 900) and stores it. */}
      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        className="w-full cursor-crosshair"
        // onMouseMove: compute the pointer position relative to the SVG...
        onMouseMove={(e) => {
          const r = svgRef.current?.getBoundingClientRect();
          // ...and convert to SVG units.
          if (r) setHoverX(((e.clientX - r.left) / r.width) * W);
        }}
        // Mouse leaves -> clear the hover.
        onMouseLeave={() => setHoverX(null)}
        role="img"
        aria-label="Win probability over time"
      >
        {/* <defs> holds reusable definitions. */}
        <defs>
          {/* Vertical gradient (green at the top fading to transparent) used to fill the */}
          {/* area under the line. */}
          <linearGradient id="mmFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--pitch)" stopOpacity="0.35" />
            <stop offset="100%" stopColor="var(--pitch)" stopOpacity="0" />
          </linearGradient>
        </defs>
        {/* Dashed 50% reference line. */}
        <line x1={pad} y1={y(50)} x2={W - pad} y2={y(50)} stroke="var(--border)" strokeWidth="1" strokeDasharray="3 5" />
        {/* 50% label. */}
        <text x={pad + 2} y={y(50) - 4} fontSize="9" fill="var(--muted)">50%</text>

        {/* Area under the line, filled with the gradient (url(#mmFill)). */}
        <path d={areaPath} fill="url(#mmFill)" />
        {/* The line itself (stroke only). */}
        <path d={homePath} fill="none" stroke="var(--pitch)" strokeWidth="2.5" strokeLinejoin="round" />

        {/* Goal markers: for each goal event draw a faint vertical line plus a circle with a */}
        {/* ball. */}
        {fixture.events
          .filter((e) => e.type === "goal")
          .map((e, i) => {
            // x position of the goal = minute/90 (capped at 90).
            const gx = pad + (Math.min(e.minute, 90) / 90) * (W - 2 * pad);
            return (
              <g key={i}>
                {/* Faint vertical guide. */}
                <line x1={gx} y1={pad} x2={gx} y2={H - pad} stroke="var(--accent)" strokeWidth="1" opacity="0.3" />
                {/* Circle badge near the top. */}
                <circle cx={gx} cy={pad + 8} r="8" fill="var(--background)" stroke="var(--accent)" strokeWidth="1.5" />
                {/* Ball emoji inside the circle. */}
                <text x={gx} y={pad + 11} textAnchor="middle" fontSize="9">⚽</text>
              </g>
            );
          })}

        {/* Hover scrubber: a vertical line and a dot on the hovered data point. */}
        {hoverX != null && (
          <g>
            <line x1={x(hi)} y1={pad} x2={x(hi)} y2={H - pad} stroke="var(--foreground)" strokeWidth="1" opacity="0.35" />
            <circle cx={x(hi)} cy={y(cur.home)} r="4" fill="var(--pitch)" />
          </g>
        )}
      </svg>

      {/* X-axis captions: 'kickoff' and 'now' (or 'full time' when finished). */}
      <div className="mt-2 flex justify-between font-mono text-[10px] text-muted">
        <span>kickoff</span>
        <span>{fixture.status === "finished" ? "full time" : "now"}</span>
      </div>
    </section>
  );
}

// SimulatedMomentum: SIMULATED per-minute bars (used when there is no odds history). Bars up = home
// pressure, down = away.
/** Simulated per-minute pressure view (demo feed only). */
function SimulatedMomentum({ fixture }: { fixture: Fixture }) {
  // Compute the series once per fixture change.
  const points = useMemo(() => computeMomentum(fixture), [fixture]);
  // SVG ref for the hover maths.
  const svgRef = useRef<SVGSVGElement>(null);
  // Hovered minute (null = none).
  const [hoverMin, setHoverMin] = useState<number | null>(null);
  // Not enough data (fewer than 3 minutes played) -> render nothing.
  if (points.length < 3) return null;

  // Coordinate space 900x230.
  const W = 900;
  const H = 230;
  // mid = vertical centre line.
  const mid = H / 2;
  // barW = width of one minute (900/90).
  const barW = W / 90;

  // The hovered point (if any).
  const hovered = hoverMin ? points.find((p) => p.minute === hoverMin) : undefined;
  // Convert dominance (-1..1) into a two-sided percentage share of the minute: 0 -> 50/50, +1 ->
  // 100% home.
  // Signed dominance (-1..1, + = home) shown as a two-sided share of the minute.
  const homeShare = hovered ? Math.round(50 * (1 + hovered.value)) : 50;

  // onMove: map the pointer x to a minute 1-90.
  function onMove(e: React.MouseEvent<SVGSVGElement>) {
    // SVG rect on screen.
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return;
    // Pointer position as a fraction of the width, times 90 minutes.
    const m = Math.round(((e.clientX - rect.left) / rect.width) * 90);
    // Clamp to 1..90.
    setHoverMin(Math.max(1, Math.min(90, m)));
  }

  // Return the chart.
  return (
    <section className="relative">
      <div className="mb-6 flex flex-wrap items-baseline justify-between gap-2">
        {/* Title. */}
        <h2 className="text-xs font-semibold uppercase tracking-[0.3em] text-muted">Momentum</h2>
        {/* Legend (team colours) that fades out while the hover readout is shown. */}
        {/* legend yields its spot to the hover readout — both live top-right */}
        <div
          className={cn(
            "flex items-center gap-5 text-xs text-muted transition-opacity duration-200",
            hovered && "opacity-0",
          )}
        >
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-sm bg-pitch" /> {fixture.home.name}
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-sm bg-sol-purple" /> {fixture.away.name}
          </span>
        </div>
      </div>

      {/* Hover readout (appears top-right while hovering). */}
      {/* hover readout */}
      <div
        className={cn(
          "pointer-events-none absolute right-0 top-0 font-mono text-sm transition-opacity",
          hovered ? "opacity-100" : "opacity-0",
        )}
      >
        {/* Only render the readout content while hovering. */}
        {hovered && (
          <span>
            <span className="text-muted">{hovered.minute}&rsquo;</span>
            <span className="px-2 text-muted">·</span>
            <span className="text-pitch">{fixture.home.code} {homeShare}%</span>
            <span className="px-2 text-muted">·</span>
            <span className="text-sol-purple">{fixture.away.code} {100 - homeShare}%</span>
          </span>
        )}
      </div>

      {/* The SVG with mouse handlers. */}
      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        className="w-full cursor-crosshair"
        onMouseMove={onMove}
        onMouseLeave={() => setHoverMin(null)}
        role="img"
        aria-label="Match momentum by minute"
      >
        {/* Centre line. */}
        <line x1="0" y1={mid} x2={W} y2={mid} stroke="var(--border)" strokeWidth="1" />
        {/* Dashed half-time line at minute 45. */}
        <line x1={barW * 45} y1="8" x2={barW * 45} y2={H - 8} stroke="var(--border)" strokeWidth="1" strokeDasharray="3 5" />

        {/* One bar per minute. */}
        {points.map((p) => {
          // Left edge of this minute's bar.
          const x = (p.minute - 1) * barW;
          // Bar height proportional to |value| (up to the chart half-height minus padding).
          const h = Math.abs(p.value) * (mid - 14);
          // Positive value = home pressure (bar goes up), negative = away (bar goes down).
          const isHome = p.value >= 0;
          // Is this the hovered minute?
          const isHover = p.minute === hoverMin;
          // Return the <rect> bar.
          return (
            // Bar: y depends on direction (up from the centre line or down from it).
            <rect
              key={p.minute}
              x={x + 0.6}
              y={isHome ? mid - h : mid}
              // Width minus a gap (minimum 2.5 units).
              width={Math.max(barW - 1.6, 2.5)}
              // Height at least 1.5 so zero values still show a sliver.
              height={Math.max(h, 1.5)}
              rx="2"
              // Home = green, away = purple.
              fill={isHome ? "var(--pitch)" : "var(--sol-purple)"}
              // Hovered bar fully opaque; others fade with strength (0.28 + |value| * 0.6).
              opacity={isHover ? 1 : 0.28 + Math.abs(p.value) * 0.6}
            />
          );
        })}

        {/* hover scrubber */}
        {/* Hover scrubber line. */}
        {hoverMin && (
          <line
            x1={(hoverMin - 0.5) * barW}
            y1="4"
            x2={(hoverMin - 0.5) * barW}
            y2={H - 4}
            stroke="var(--foreground)"
            strokeWidth="1"
            opacity="0.35"
          />
        )}

        {/* goal markers */}
        {/* Goal markers: group goals in the same minute (so overlapping ones are offset). */}
        {points
          // Only points flagged as goals.
          .filter((p) => p.goal)
          // reduce: merge duplicates into { p, count }.
          .reduce((acc, p) => {
            // Group goals by minute to detect overlaps
            // Existing group for the same minute and side?
            const existing = acc.find((g) => g.p.minute === p.minute && g.p.goal === p.goal);
            if (existing) {
              existing.count++;
            } else {
              acc.push({ p, count: 1 });
            }
            return acc;
          // Initial accumulator, typed with TypeScript.
          }, [] as Array<{ p: typeof points[0]; count: number }>)
          // Render each group.
          .map((g) => {
            // x centre of the bar.
            const x = (g.p.minute - 1) * barW + barW / 2;
            // Home goals near the top (y=16), away near the bottom.
            const baseY = g.p.goal === "home" ? 16 : H - 16;
            // Offset overlapping goals horizontally (±8px per duplicate)
            // Offset overlapping goals horizontally (+-8px).
            const offset = g.count > 1 ? ((g.count - 1) * 8) % 16 - 8 : 0;
            return (
              <g key={`g${g.p.minute}${g.p.goal}`}>
                {/* Circle badge. */}
                <circle cx={x + offset} cy={baseY} r="10" fill="var(--background)" stroke="var(--accent)" strokeWidth="1.5" />
                {/* Ball emoji. */}
                <text x={x + offset} y={baseY + 4} textAnchor="middle" fontSize="11">⚽</text>
              </g>
            );
          })}
      </svg>

      {/* Axis captions: 1', HT, 90'. */}
      <div className="mt-2 flex justify-between font-mono text-[10px] text-muted">
        <span>1&rsquo;</span>
        <span>HT</span>
        <span>90&rsquo;</span>
      </div>
    </section>
  );
}
