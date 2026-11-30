// =====================================================================================
// FILE: src/components/match/HeadToHead.tsx  -  "HEAD TO HEAD" PANEL on the match page: win
// tallies, record bar and the last few meetings
// =====================================================================================
// KEYWORDS: useMemo (cache computeH2H), hover state (which side / which row), onMouseMove with
// getBoundingClientRect (left 40% = home, right 40% = away), conditional classes with cn(),
// proportional bar (wins / total), winner calculation from the current fixture's perspective.
// HONEST NOTE: the 'meetings' are SIMULATED. computeH2H (lib/lineups.ts) generates 4-5 past results
// from a hash of the two team codes plus fake competition names. There is no real historical
// database behind this panel.
// CROSS-Q: WHY useMemo?  A: computeH2H hashes and loops; memo avoids recomputing on every hover re-
// render. WHY seeded and not random?  A: the same pairing must always show the same history.
// 'use client': state and mouse events.
"use client";

// useMemo/useRef/useState hooks.
import { useMemo, useRef, useState } from "react";
import type { Fixture } from "@/lib/txline";
// computeH2H(fixture): returns { meetings[], homeWins, draws, awayWins } (simulated, see the note
// above).
import { computeH2H } from "@/lib/lineups";
import { Flag } from "./Flag";
import { cn } from "@/lib/utils";

// Side: which team column the mouse is over (or null).
type Side = "home" | "away" | null;

/**
 * Head to head — same duel-board language as the stats: big flag headers with
 * win tallies, side-hover pulls that team's history forward, row-hover lifts a
 * meeting with a spotlight strip and blows up the scoreline.
 */
// Component takes the current fixture.
export function HeadToHead({ fixture }: { fixture: Fixture }) {
  // Compute the summary once per fixture.
  const h2h = useMemo(() => computeH2H(fixture), [fixture]);
  // Ref to the whole panel, needed to know the mouse x position relative to it.
  const ref = useRef<HTMLDivElement>(null);
  // side = hovered team ('home' | 'away' | null) -> drives highlight/dim classes.
  const [side, setSide] = useState<Side>(null);
  // row = index of the hovered meeting row (-1 = none).
  const [row, setRow] = useState(-1);
  // Total games (|| 1 avoids dividing by zero for the bar widths).
  const total = h2h.homeWins + h2h.draws + h2h.awayWins || 1;

  // onMove: decide the hovered side from the pointer's horizontal position.
  function onMove(e: React.MouseEvent) {
    // Panel's rect on screen (optional chaining if the ref is empty).
    const r = ref.current?.getBoundingClientRect();
    // No rect -> do nothing.
    if (!r) return;
    // x as a fraction 0..1 across the panel.
    const x = (e.clientX - r.left) / r.width;
    // Left 40% = home, right 40% = away, middle = none.
    setSide(x < 0.4 ? "home" : x > 0.6 ? "away" : null);
  }

  return (
    // Wrapper section: carries the ref and mouse handlers.
    <section
      ref={ref}
      onMouseMove={onMove}
      // Mouse leaves -> clear the side and row highlights.
      onMouseLeave={() => {
        setSide(null);
        setRow(-1);
      }}
    >
      {/* Title with the number of meetings shown. */}
      <h2 className="mb-8 text-center text-xs font-semibold uppercase tracking-[0.3em] text-muted">
        Head to head <span className="ml-2 font-mono normal-case tracking-normal">· last {h2h.meetings.length}</span>
      </h2>

      {/* DUEL HEADER: home flag + wins on the left, draws in the middle, away wins + flag on */}
      {/* the right. */}
      {/* duel header with win tallies */}
      <div className="mb-4 flex items-end justify-between px-4 sm:px-8">
        {/* Home block: scales up when it is the hovered side, fades when the away side is */}
        {/* hovered. */}
        <div
          className={cn(
            "flex items-center gap-4 transition-all duration-300",
            side === "home" && "scale-105",
            side === "away" && "opacity-35",
          )}
        >
          {/* Home flag with a green ring/glow while hovered. */}
          <Flag
            iso={fixture.home.iso}
            code={fixture.home.code}
            className={cn(
              "h-9 w-[52px] transition-all duration-300",
              side === "home" && "ring-2 ring-pitch/60 shadow-[0_0_24px_rgba(26,209,122,0.45)]",
            )}
          />
          {/* Home wins number (green). */}
          <div>
            <div className={cn("text-display text-4xl font-extrabold text-pitch tabular-nums", side === "home" && "drop-shadow-[0_0_18px_rgba(26,209,122,0.5)]")}>
              {h2h.homeWins}
            </div>
            <div className="text-[10px] uppercase tracking-[0.2em] text-muted">wins</div>
          </div>
        </div>

        {/* Centre: number of draws (dims while a side is hovered). */}
        <div className={cn("pb-1 text-center transition-opacity duration-300", side && "opacity-35")}>
          <div className="font-mono text-2xl text-muted tabular-nums">{h2h.draws}</div>
          <div className="text-[10px] uppercase tracking-[0.2em] text-muted">draws</div>
        </div>

        {/* Away block (mirror of the home block). */}
        <div
          className={cn(
            "flex items-center gap-4 transition-all duration-300",
            side === "away" && "scale-105",
            side === "home" && "opacity-35",
          )}
        >
          {/* Away wins number (purple). */}
          <div className="text-right">
            <div className={cn("text-display text-4xl font-extrabold text-sol-purple tabular-nums", side === "away" && "drop-shadow-[0_0_18px_rgba(153,69,255,0.55)]")}>
              {h2h.awayWins}
            </div>
            <div className="text-[10px] uppercase tracking-[0.2em] text-muted">wins</div>
          </div>
          {/* Away flag with a purple glow while hovered. */}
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

      {/* RECORD BAR: three segments whose widths are wins/total, draws/total and the */}
      {/* remainder. */}
      {/* record bar */}
      {/* Track. */}
      <div className="mx-4 mb-8 flex h-2 overflow-hidden rounded-full sm:mx-8">
        {/* Home share: width in % of total. */}
        <div
          className={cn("bg-gradient-to-r from-pitch-dim to-pitch transition-all duration-500", side === "away" && "opacity-25", side === "home" && "shadow-[0_0_14px_rgba(26,209,122,0.6)]")}
          style={{ width: `${(h2h.homeWins / total) * 100}%` }}
        />
        {/* Draw share. */}
        <div className={cn("bg-muted/30 transition-opacity", side && "opacity-40")} style={{ width: `${(h2h.draws / total) * 100}%` }} />
        {/* Away share: flex-1 takes whatever is left. */}
        <div
          className={cn("flex-1 bg-gradient-to-r from-sol-purple/60 to-sol-purple transition-all duration-500", side === "home" && "opacity-25", side === "away" && "shadow-[0_0_14px_rgba(153,69,255,0.65)]")}
        />
      </div>

      {/* MEETINGS list. */}
      {/* meetings */}
      {/* Vertical spacing between rows. */}
      <div className="space-y-1">
        {/* One row per past meeting. */}
        {h2h.meetings.map((m, i) => {
          // Was the CURRENT home team also the home team in that old match? (the simulation
          // randomises who hosted).
          const homeCurr = m.homeCode === fixture.home.code;
          // Goals scored by the current home team in that meeting...
          const currHomeGoals = homeCurr ? m.homeScore : m.awayScore;
          // ...and by the current away team (swapped if roles were reversed).
          const currAwayGoals = homeCurr ? m.awayScore : m.homeScore;
          // Winner from the current fixture's perspective: 'home', 'away' or 'draw'.
          const winner: Side | "draw" =
            currHomeGoals > currAwayGoals ? "home" : currHomeGoals < currAwayGoals ? "away" : "draw";
          // active = this row is the hovered row.
          const active = row === i;
          // dimmed = a side is selected and this meeting was NOT won by it (draws are dimmed too
          // when a side is selected).
          const dimmed = side && winner !== side && winner !== "draw" ? true : side && winner === "draw";
          return (
            // Row: 3-column grid (competition label | scoreline | result text); the hovered row
            // scales up and gets a gradient.
            <div
              key={i}
              // Hover sets the active row (and mouse-leave of the whole panel resets it).
              onMouseEnter={() => setRow(i)}
              className={cn(
                "grid grid-cols-[1fr_auto_1fr] items-center gap-4 rounded-2xl px-4 py-3.5 transition-all duration-300 sm:px-8",
                active && "scale-[1.015] bg-gradient-to-r from-pitch/[0.06] via-surface/60 to-sol-purple/[0.06]",
                dimmed && "opacity-35",
              )}
            >
              {/* Competition label (e.g. 'Nations League 2024'). */}
              <span className={cn("truncate text-xs transition-colors", active ? "text-foreground" : "text-muted")}>
                {m.label}
              </span>
              {/* Scoreline: team codes with the score between them; the higher scorer is */}
              {/* bold. */}
              <div className="flex items-center gap-3 font-mono tabular-nums">
                {/* Old home team code (bold when it scored at least as many). */}
                <span className={cn("w-12 text-right text-sm", m.homeScore >= m.awayScore ? "font-bold" : "text-muted")}>
                  {m.homeCode}
                </span>
                {/* Score chip grows when the row is hovered. */}
                <span
                  className={cn(
                    "rounded-lg px-2.5 py-0.5 font-semibold tracking-wide transition-all duration-300",
                    active ? "bg-surface-2 text-2xl shadow-[0_0_18px_rgba(26,209,122,0.15)]" : "text-lg",
                  )}
                >
                  {m.homeScore}
                  <span className="px-1 text-muted/60">–</span>
                  {m.awayScore}
                </span>
                {/* Old away team code. */}
                <span className={cn("w-12 text-sm", m.awayScore >= m.homeScore ? "font-bold" : "text-muted")}>
                  {m.awayCode}
                </span>
              </div>
              {/* Result text: 'draw' or '<CODE> won' (current team codes). */}
              <span
                className={cn(
                  "text-right text-[10px] uppercase tracking-wider transition-colors",
                  winner === "home" ? "text-pitch" : winner === "away" ? "text-sol-purple" : "text-muted/70",
                )}
              >
                {winner === "draw" ? "draw" : `${winner === "home" ? fixture.home.code : fixture.away.code} won`}
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );
}
