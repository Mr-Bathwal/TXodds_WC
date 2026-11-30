// =====================================================================================
// FILE: src/components/match/FixtureRow.tsx  -  ONE MATCH ROW in the lists (/matches lanes,
// /predict lanes): teams + score/countdown + odds chips + live progress line
// =====================================================================================
// KEYWORDS: Next <Link> as the whole row (clickable card -> /match/[id]), spotlight hover via CSS
// variables (--mx/--my), CSS grid [1fr_auto_1fr] (teams left/right, score centre), conditional
// rendering by status (live / finished / scheduled), live Countdown with setInterval, implied-
// probability odds chips, `compact` variant for narrow columns.
// CROSS-Q: WHY the whole row is a <Link>?  A: big tap target + native keyboard/middle-click
// behaviour. WHY CSS variables for the hover spotlight?  A: updating a DOM style property avoids a
// React re-render per mouse move. WHY a per-row Countdown component?  A: only scheduled rows need
// the 1-second timer; the row itself stays static.
// 'use client': uses state/effects and mouse events.
"use client";

// next/link: client-side navigation; Link forwards its ref to the underlying <a>.
import Link from "next/link";
// useRef: the row element for the spotlight; useState/useEffect: the countdown clock.
import { useEffect, useRef, useState } from "react";
// Fixture type (type-only import).
import type { Fixture } from "@/lib/txline";
import { cn } from "@/lib/utils";
// Flag: SVG flag or code chip.
import { Flag } from "./Flag";
// impliedProb: decimal odds -> % probability.
import { impliedProb } from "@/lib/format";
// formatKickoff: friendly kickoff text (second import from the same module - harmless duplicate).
import { formatKickoff } from "@/lib/format";

/**
 * Open fixture row — the match list rebuilt as a wide editorial ledger row.
 * A theme-colored spotlight tracks the cursor, flags flare on hover, odds are
 * bookmaker-style chips filled by implied probability, and live matches carry
 * a glowing progress thread along the bottom edge.
 */

// OddsChip: one bookmaker-style chip, e.g. '1 2.10', whose background fill width = the implied
// probability.
function OddsChip({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: "home" | "draw" | "away";
}) {
  // Implied probability % (1/odds).
  const implied = impliedProb(value);
  // Fill colour by outcome: home = pitch green, away = purple, draw = muted (CSS variables from
  // globals.css).
  const color =
    tone === "home" ? "var(--pitch)" : tone === "away" ? "var(--sol-purple)" : "var(--muted)";
  return (
    // Chip wrapper: relative + overflow-hidden so the absolute fill is clipped to the rounded chip.
    <span
      className="relative inline-flex items-center gap-1.5 overflow-hidden rounded-lg px-2.5 py-1.5 font-mono text-xs tabular-nums ring-1 ring-inset ring-white/8 transition-transform duration-150 hover:scale-105"
      // Tooltip text with the implied probability.
      title={`${label} · implied ${implied}%`}
    >
      {/* implied-probability fill */}
      {/* The fill bar: width = implied % (inline style because it is a runtime value), low */}
      {/* opacity. */}
      <span
        className="absolute inset-y-0 left-0 opacity-25 transition-all duration-500"
        style={{ width: `${implied}%`, background: color }}
      />
      {/* Chip label (1 / X / 2). */}
      <span className="relative text-muted">{label}</span>
      {/* Decimal odds with 2 decimals. */}
      <span className="relative font-semibold text-foreground">{value.toFixed(2)}</span>
    </span>
  );
}

// Countdown: live ticking timer for matches about to start.
function Countdown({ kickoff }: { kickoff: string }) {
  // now in ms; the function form of useState runs Date.now() only once (lazy initial value).
  const [now, setNow] = useState(() => Date.now());
  // Effect: start a 1-second timer on mount...
  useEffect(() => {
    // ... that refreshes `now` each second (this re-renders only this tiny component).
    const t = setInterval(() => setNow(Date.now()), 1000);
    // Cleanup: stop the timer on unmount so intervals don't pile up.
    return () => clearInterval(t);
  }, []);
  // Milliseconds until kickoff.
  const ms = new Date(kickoff).getTime() - now;
  // Already started, or more than 3 hours away -> fall back to the static kickoff text instead of a
  // countdown.
  if (ms <= 0 || ms > 3 * 60 * 60_000)
    return <span className="font-mono text-sm text-muted">{formatKickoff(kickoff)}</span>;
  // Hours...
  const h = Math.floor(ms / 3_600_000);
  // ...minutes (remainder after whole hours)...
  const m = Math.floor((ms % 3_600_000) / 60_000);
  // ...seconds.
  const s = Math.floor((ms % 60_000) / 1000);
  return (
    // Format as H:MM:SS (hours omitted when 0); padStart(2, '0') = zero padding ('05').
    <span className="font-mono text-sm font-semibold text-accent tabular-nums">
      {h > 0 && `${h}:`}
      {String(m).padStart(2, "0")}:{String(s).padStart(2, "0")}
    </span>
  );
}

// FixtureRow: props = the fixture and the compact flag (smaller type/spacing).
export function FixtureRow({
  fixture,
  compact = false,
}: {
  fixture: Fixture;
  /** Tighter type + spacing for narrow column layouts. */
  compact?: boolean;
}) {
  // ref to the anchor for the spotlight.
  const rowRef = useRef<HTMLAnchorElement>(null);
  // Live = in play or at half-time.
  const isLive = fixture.status === "live" || fixture.status === "halftime";
  // Show a score for anything that has started (not 'scheduled').
  const showScore = fixture.status !== "scheduled";
  // Who is ahead? (bold the leading team / dim the trailing score).
  const homeLeads = fixture.homeScore > fixture.awayScore;
  const awayLeads = fixture.awayScore > fixture.homeScore;

  // onMove: the spotlight handler.
  function onMove(e: React.MouseEvent) {
    // The row element (null-check).
    const el = rowRef.current;
    if (!el) return;
    // Position/size of the row on screen.
    const r = el.getBoundingClientRect();
    // Set --mx/--my to the pointer position inside the row; `.spot-row` CSS paints a radial
    // highlight there.
    el.style.setProperty("--mx", `${e.clientX - r.left}px`);
    el.style.setProperty("--my", `${e.clientY - r.top}px`);
  }

  // Return the row.
  return (
    // Whole row = a link to the match page.
    <Link
      // Attach the ref.
      ref={rowRef}
      // Dynamic route: /match/<fixture id>.
      href={`/match/${fixture.id}`}
      // Mouse tracking for the spotlight.
      onMouseMove={onMove}
      // `group` lets children react to hovering the row (group-hover:...); compact switches
      // padding.
      className={cn("spot-row group block transition-colors", compact ? "px-1 py-4" : "px-2 py-5 sm:px-4")}
    >
      {/* line 1 — teams + score */}
      {/* LINE 1: three columns - home team | score | away team. */}
      <div className={cn("grid grid-cols-[1fr_auto_1fr] items-center", compact ? "gap-2" : "gap-4 sm:gap-8")}>
        {/* Home side (right-aligned so it hugs the score). */}
        <div className="flex items-center justify-end gap-3 min-w-0">
          {/* Home team name; bold if the home side leads; turns green on row hover. */}
          <span
            className={cn(
              "truncate transition-colors",
              compact ? "text-sm" : "text-base sm:text-lg",
              homeLeads ? "font-bold" : "font-medium",
              "group-hover:text-pitch",
            )}
          >
            {/* Compact view uses the 3-letter code to save space, full view the full name. */}
            {compact ? fixture.home.code : fixture.home.name}
          </span>
          {/* Home flag; scales up and glows on hover. */}
          <Flag
            iso={fixture.home.iso}
            code={fixture.home.code}
            className={cn(
              "shrink-0 transition-all duration-200 group-hover:scale-110 group-hover:ring-pitch/60 group-hover:shadow-[0_0_18px_rgba(26,209,122,0.35)]",
              compact ? "h-5 w-7" : "h-6 w-9",
            )}
          />
        </div>

        {/* Centre column: score, or the countdown if the match hasn't started. */}
        <div className={cn("text-center", compact ? "min-w-16" : "min-w-24")}>
          {/* Started? -> score; else -> Countdown. */}
          {showScore ? (
            <div className={cn("font-mono font-bold tabular-nums", compact ? "text-2xl" : "text-3xl sm:text-4xl")}>
              {/* Home score (dimmed if the away team leads). */}
              <span className={homeLeads ? "" : awayLeads ? "text-muted/60" : ""}>
                {fixture.homeScore}
              </span>
              {/* En-dash separator. */}
              <span className="px-1.5 text-muted/40">–</span>
              {/* Away score (dimmed if the home team leads). */}
              <span className={awayLeads ? "" : homeLeads ? "text-muted/60" : ""}>
                {fixture.awayScore}
              </span>
            </div>
          ) : (
            <Countdown kickoff={fixture.kickoff} />
          )}
          {/* Under the score: status text - live minute with pulsing dot (or HT), 'Full */}
          {/* time', or 'kick-off'. */}
          <div className="mt-0.5 text-[11px] uppercase tracking-wider">
            {/* Nested ternary on status: live -> minute, finished -> 'Full time', else */}
            {/* 'kick-off'. */}
            {isLive ? (
              <span className="inline-flex items-center gap-1.5 font-semibold text-pitch">
                <span className="live-dot h-1.5 w-1.5 rounded-full bg-pitch" />
                {fixture.status === "halftime" ? "HT" : `${fixture.minute}'`}
              </span>
            ) : fixture.status === "finished" ? (
              <span className="text-muted">Full time</span>
            ) : (
              <span className="text-muted">kick-off</span>
            )}
          </div>
        </div>

        {/* Away side (mirror of the home side: flag first, then the name, left-aligned). */}
        <div className="flex items-center gap-3 min-w-0">
          {/* Away flag. */}
          <Flag
            iso={fixture.away.iso}
            code={fixture.away.code}
            className={cn(
              "shrink-0 transition-all duration-200 group-hover:scale-110 group-hover:ring-sol-purple/60 group-hover:shadow-[0_0_18px_rgba(153,69,255,0.4)]",
              compact ? "h-5 w-7" : "h-6 w-9",
            )}
          />
          {/* Away team name; bold if the away side leads. */}
          <span
            className={cn(
              "truncate transition-colors",
              compact ? "text-sm" : "text-base sm:text-lg",
              awayLeads ? "font-bold" : "font-medium",
              "group-hover:text-sol-purple",
            )}
          >
            {compact ? fixture.away.code : fixture.away.name}
          </span>
        </div>
      </div>

      {/* LINE 2: meta (stage/venue) on the left, odds chips on the right. */}
      {/* line 2 — meta + odds */}
      {/* Wrap on small screens (flex-wrap). */}
      <div className={cn("flex flex-wrap items-center justify-between gap-3", compact ? "mt-2" : "mt-3")}>
        {/* Meta text. */}
        <span className={cn("flex items-center gap-2 text-muted", compact ? "text-[10px]" : "text-xs")}>
          {/* Decorative ball. */}
          <span aria-hidden>⚽</span>
          {/* Compact: stadium name only; full: 'stage · stadium' (venue.split(',')[0] = text */}
          {/* before the first comma, i.e. without the city). */}
          {compact ? fixture.venue.split(",")[0] : `${fixture.stage} · ${fixture.venue.split(",")[0]}`}
          {/* Shield-check icon (inline SVG) only if the fixture carries a verification */}
          {/* anchor (live/finished matches). */}
          {fixture.verification && (
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" className="text-sol-teal" aria-label="verified on-chain">
              <path d="M12 2 4 5v6c0 5 3.5 8.5 8 11 4.5-2.5 8-6 8-11V5l-8-3Z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
              <path d="m9 12 2 2 4-4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          )}
        </span>
        {/* Odds area. */}
        <div className="flex items-center gap-2">
          {/* Hide odds once the match is finished (nothing left to bet on). */}
          {fixture.status !== "finished" && (
            <>
              <OddsChip label="1" value={fixture.odds.home} tone="home" />
              <OddsChip label="X" value={fixture.odds.draw} tone="draw" />
              <OddsChip label="2" value={fixture.odds.away} tone="away" />
            </>
          )}
          {/* Hover arrow (hidden on mobile, fades in on row hover). */}
          <span className="ml-1 hidden text-xs text-pitch opacity-0 transition-all duration-200 group-hover:translate-x-1 group-hover:opacity-100 sm:inline">
            →
          </span>
        </div>
      </div>

      {/* live progress thread on the bottom edge */}
      {/* LIVE PROGRESS THREAD: a 1px line along the bottom whose coloured part's width = */}
      {/* minute / 90 (only for live matches with a minute). HONEST NOTE: the width is not */}
      {/* clamped, so a minute above 90 (stoppage/extra time) would draw past 100%. */}
      {isLive && fixture.minute !== null && (
        <div className="mt-4 h-px w-full bg-surface-2">
          <div
            className="h-px bg-gradient-to-r from-pitch-dim to-pitch shadow-[0_0_8px_var(--pitch)] transition-all duration-1000"
            style={{ width: `${(fixture.minute / 90) * 100}%` }}
          />
        </div>
      )}
    </Link>
  );
}
