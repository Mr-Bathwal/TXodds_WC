// =====================================================================================
// FILE: src/components/match/LineupPitch.tsx  -  THE "LINEUPS" PITCH (SVG pitch inside a CSS 3D
// perspective tilt)
// =====================================================================================
// KEYWORDS: SVG (viewBox, rect / line / circle / text), CSS 3D (perspective on the parent, rotateX
// + rotateY on the child, transform-style: preserve-3d),
//           mouse-driven tilt via a ref (no React re-render per mouse move), useMemo, hover state,
// coordinate mapping from formation slots to pixels.
// NOTE: this is NOT Three.js / WebGL - the 3D effect is plain CSS applied to a flat SVG. (The React
// Three Fiber scenes live in src/components/three/.)
// DATA: computeLineup(fixture, side) (src/lib/lineups.ts) gives formation slots for each team; when
// the feed has REAL lineups (fixture.live.lineup from ESPN /
// API-Football / TxLINE) those numbers / names / photos / grid positions are overlaid on top. A
// scheduled match shows 'Predicted lineups'.
// 'use client': state, refs and mouse events.
// CROSS-Q (brief): WHY SVG for the pitch and not three.js?  A: it is flat vector art; a CSS
// `perspective` + `rotateX(22deg)` tilt on the wrapper gives the 3D feel with no WebGL cost. WHY
// write the tilt straight to el.style?  A: mouse moves would otherwise re-render React dozens of
// times per second. WHY overlay real data on simulated slots?  A: before kickoff there are only
// formation guesses; once the feed has a lineup its names/numbers/grid replace the guesses.
// HONEST NOTE: the overlay matches real players to simulated slots by ARRAY INDEX (real[i] onto
// slot i); positions come from the real gridX/gridY when the feed provides them, otherwise from the
// simulated formation.
"use client";

// useMemo caches the lineups; useRef points at the tilting element; useState holds the hovered
// player.
import { useMemo, useRef, useState } from "react";
import type { Fixture } from "@/lib/txline";
// computeLineup builds the 11 slots of a team; PlayerSlot is the slot type.
import { computeLineup, type PlayerSlot } from "@/lib/lineups";
import { Flag } from "./Flag";

/**
 * Lineups — a wide horizontal grass pitch in 3D: home XI builds from the left
 * goal, away XI mirrored from the right, viewed from the stands (CSS
 * perspective tilt that leans with the cursor). Hovering a player enlarges the
 * dot and prints a readout under the pitch.
 */

// SVG coordinate space: 1000 x 600 units (scaled to the container by viewBox).
// SVG space is 1000 x 600 units; the viewBox scales it to any width.
const W = 1000;
const H = 600;

// ratingTone: colour for a player rating (>=8 teal, >=7 green, >=6.4 gold, else red) using CSS
// variables from the theme.
function ratingTone(r: number): string {
  if (r >= 8) return "var(--sol-teal)";
  if (r >= 7) return "var(--pitch)";
  if (r >= 6.4) return "var(--gold)";
  return "var(--danger)";
}

// A positioned dot: the player, its SVG x / y and which side it belongs to. (`p: any` because
// player objects come from several sources.)
interface DotPos {
  p: any;
  x: number;
  y: number;
  side: "home" | "away";
}

// layout(): convert each player's formation slot into SVG coordinates. Home builds from the LEFT
// goal, away is mirrored from the RIGHT.
/** Horizontal layout: rows advance along X from each goal; p.x spreads on Y. */
function layout(players: any[], side: "home" | "away", rows: number): DotPos[] {
  // Do the players carry a real grid position (row:col from API-Football)?
  // A real grid exists if any player has gridX and gridY (ESPN / API-Football).
  const hasGrid = players.some(p => p.gridX && p.gridY);
  // Number of rows = the highest grid row, else the formation's row count.
  const maxRow = hasGrid ? Math.max(...players.map(p => p.gridY || 1)) : rows;

  // Convert every player to a positioned dot.
  return players.map((p) => {
    // Row index (grid rows start at 1).
    const row = p.gridY ? p.gridY - 1 : p.row;
    // px = the player's position ACROSS the pitch in percent (0-100).
    let px = p.x;
    // With a real grid, spread the players of one row evenly: slot (col - 0.5) / number-of-players-
    // in-the-row.
    if (hasGrid && p.gridY && p.gridX) {
       const rowPlayers = players.filter(rp => rp.gridY === p.gridY);
       const cols = rowPlayers.length;
       px = ((p.gridX - 0.5) / cols) * 100;
    }

    // depth 0..1 = how far from its own goal line the row is.
    // depth: 0..1 position of the row between own goal line and the halfway line.
    const depth = (row + 0.7) / (maxRow + 0.9);
    // x: home goes left -> centre, away is the mirror image (W - x). The formula keeps both halves
    // inside their side with a margin.
    const x = side === "home" ? depth * (W / 2 - 60) + 40 : W - (depth * (W / 2 - 60) + 40);
    // y: spread across the pitch height (away side flipped), with a 45-unit margin.
    const y = (side === "home" ? px : 100 - px) * ((H - 90) / 100) + 45;
    return { p, x, y, side };
  });
}

// The component receives the fixture.
// LineupPitch component.
export function LineupPitch({ fixture }: { fixture: Fixture }) {
  // Home and away lineups, recomputed only when the fixture changes.
  // Simulated formations/slots for both teams (memoised).
  const home = useMemo(() => computeLineup(fixture, "home"), [fixture]);
  const away = useMemo(() => computeLineup(fixture, "away"), [fixture]);
  // Scheduled match -> the lineups are PREDICTED formation slots.
  const predicted = fixture.status === "scheduled";
  // The player currently hovered (drives the enlarged dot + readout).
  const [hover, setHover] = useState<DotPos | null>(null);
  // Ref to the tilting div so mouse moves update its transform directly (no re-render).
  const tiltRef = useRef<HTMLDivElement>(null);

  // Use the REAL lineup from the feed when the match has started.
  // Real lineups only after kickoff; before it the XI is a prediction.
  // Real lineups (shirt numbers) from TxLINE take over the formation slots; preserve
  // predicted names as context since TxLINE doesn't include full player data.
  const realLU = predicted ? undefined : fixture.live?.lineup;
  // overlay(): copy shirt number / name / photo / grid position from the real lineup onto the
  // formation slots, index by index.
  const overlay = (players: PlayerSlot[], real?: any[]) =>
    real && real.length
      ? players.map((p, i) => {
          const r = real[i];
          return r ? { ...p, number: r.number, name: r.name ?? p.name, photo: r.photo, gridX: r.gridX, gridY: r.gridY } : p;
        })
      : players;
  // Final player lists for each side.
  const homePlayers = overlay(home.players, realLU?.home);
  const awayPlayers = overlay(away.players, realLU?.away);

  // All dots to draw: home + away positions.
  // All dots: home XI then away XI.
  const dots = [
    ...layout(homePlayers, "home", home.rows),
    ...layout(awayPlayers, "away", away.rows),
  ];

  // Mouse move over the stage: compute the cursor position relative to the box (-0.5..0.5) and
  // write a CSS transform directly: rotateX 22 degrees +/- a bit, rotateY +/- a bit.
  // onMove: tilt the pitch toward the mouse: rotateX 22deg +- 4deg, rotateY +-3deg.
  function onMove(e: React.MouseEvent) {
    const el = tiltRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width - 0.5;
    const py = (e.clientY - r.top) / r.height - 0.5;
    el.style.transform = `rotateX(${22 - py * 8}deg) rotateY(${px * 6}deg)`;
  }
  // Mouse leave: reset to the resting tilt and clear the hover.
  // onLeave: back to the resting tilt and hide the hover card.
  function onLeave() {
    if (tiltRef.current) tiltRef.current.style.transform = "rotateX(22deg) rotateY(0deg)";
    setHover(null);
  }

  // RENDER OVERVIEW (JSX): header row (home flag + name + formation | 'Lineups' / 'Predicted
  // lineups' with a 'real - source' badge | away) -> the 3D STAGE:
  //   outer div: `perspective: 1500px` (gives depth) and mouse handlers; inner div (ref):
  // `rotateX(22deg)` + `transform-style: preserve-3d` + a CSS transition for smooth tilt ->
  //   <svg viewBox> containing: a grass gradient + spotlight, 12 alternating 'mowing' stripes, the
  // pitch lines (outline, halfway line, centre circle, two penalty boxes), and then one <g> per
  // player
  //   (a circle with the shirt number, the name below, a dashed gold ring for the star player, a
  // rating pill, and the player's photo on hover). Finally a hover readout line under the pitch.
  //   KEYWORDS: SVG <defs> gradients, .map with a stable key (side + name), conditional SVG
  // elements with &&.
  return (
    // Return the lineup section.
    <section>
      {/* Header row: home team (left), title (centre), away team (right). */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        {/* Home flag + name + formation. */}
        <div className="flex items-center gap-3">
          {/* Home flag. */}
          <Flag iso={fixture.home.iso} code={fixture.home.code} className="h-6 w-9" />
          {/* Home team name. */}
          <span className="text-display text-lg font-bold">{fixture.home.name}</span>
          {/* Home formation text: real one from the feed, else the simulated formation. */}
          <span className="font-mono text-sm text-pitch">{realLU?.formationHome ?? home.formation}</span>
        </div>
        {/* Title: 'Predicted lineups' before kickoff, 'Lineups' afterwards. */}
        <h2 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.3em] text-muted">
          {/* Title text switches by match state. */}
          {predicted ? "Predicted lineups" : "Lineups"}
          {/* Source badge (real · ESPN / real · API-Football / ...), only when a real lineup */}
          {/* is in use. */}
          {realLU && (
            <span className="flex items-center gap-1 rounded-full border border-pitch/30 bg-pitch/5 px-2 py-0.5 text-[10px] normal-case tracking-normal text-pitch">
              <span className="live-dot h-1 w-1 rounded-full bg-pitch" /> 
              {fixture.live?.source === "espn" ? "real · ESPN" : fixture.live?.source === "api-football" ? "real · API-Football" : fixture.live?.source === "synth" ? "estimated" : "real · TxLINE"}
            </span>
          )}
        </h2>
        {/* Away team block (mirror of the home one). */}
        <div className="flex items-center gap-3">
          {/* Away formation. */}
          <span className="font-mono text-sm text-sol-purple">{realLU?.formationAway ?? away.formation}</span>
          {/* Away team name. */}
          <span className="text-display text-lg font-bold">{fixture.away.name}</span>
          {/* Away flag. */}
          <Flag iso={fixture.away.iso} code={fixture.away.code} className="h-6 w-9" />
        </div>
      </div>

      {/* 3D stage. */}
      {/* 3D stage — wide pitch viewed from the stands */}
      {/* Outer wrapper provides the CSS perspective (1500px) and the mouse handlers. */}
      <div style={{ perspective: "1500px" }} onMouseMove={onMove} onMouseLeave={onLeave}>
        {/* Inner element is the one that actually rotates; transform-style preserve-3d and */}
        {/* will-change help rendering. */}
        <div
          ref={tiltRef}
          className="mx-auto w-full transition-transform duration-300 ease-out will-change-transform"
          style={{ transform: "rotateX(22deg)", transformStyle: "preserve-3d" }}
        >
          {/* The pitch SVG with a drop shadow. */}
          <svg
            viewBox={`0 0 ${W} ${H}`}
            className="w-full drop-shadow-[0_40px_70px_rgba(0,0,0,0.6)]"
            role="img"
            aria-label="Team formations on pitch"
          >
            {/* Gradient definitions: grass (left-right green gradient) and a soft spotlight. */}
            <defs>
              {/* Horizontal grass gradient, mixing the theme's green with near-black. */}
              <linearGradient id="grassH" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="color-mix(in srgb, var(--pitch) 30%, #06130b)" />
                <stop offset="50%" stopColor="color-mix(in srgb, var(--pitch) 17%, #06130b)" />
                <stop offset="100%" stopColor="color-mix(in srgb, var(--pitch) 30%, #06130b)" />
              </linearGradient>
              {/* Radial spotlight highlight in the middle. */}
              <radialGradient id="spotH" cx="50%" cy="45%" r="70%">
                <stop offset="0%" stopColor="rgba(255,255,255,0.10)" />
                <stop offset="100%" stopColor="transparent" />
              </radialGradient>
            </defs>

            {/* Pitch background: rounded rectangle with the grass gradient... */}
            <rect x="2" y="2" width={W - 4} height={H - 4} rx="20" fill="url(#grassH)" />
            {/* ...and the spotlight on top. */}
            <rect x="2" y="2" width={W - 4} height={H - 4} rx="20" fill="url(#spotH)" />
            {/* vertical mowing stripes */}
            {/* 12 vertical mowing stripes: every second one is a faint white band. */}
            {Array.from({ length: 12 }).map((_, i) => (
              <rect key={i} x={2 + i * ((W - 4) / 12)} y="2" width={(W - 4) / 12} height={H - 4}
                fill={i % 2 ? "#ffffff" : "transparent"} opacity={0.025} />
            ))}

            {/* pitch lines */}
            {/* Pitch markings in semi-transparent white. */}
            <g stroke="rgba(255,255,255,0.35)" strokeWidth="2" fill="none">
              {/* Touchline rectangle. */}
              <rect x="18" y="18" width={W - 36} height={H - 36} rx="12" />
              {/* Halfway line. */}
              <line x1={W / 2} y1="18" x2={W / 2} y2={H - 18} />
              {/* Centre circle. */}
              <circle cx={W / 2} cy={H / 2} r="64" />
              {/* Centre spot. */}
              <circle cx={W / 2} cy={H / 2} r="3" fill="rgba(255,255,255,0.35)" />
              {/* left box */}
              {/* Left penalty area. */}
              <rect x="18" y={H / 2 - 110} width="72" height="220" />
              {/* Left 6-yard box. */}
              <rect x="18" y={H / 2 - 50} width="30" height="100" />
              {/* right box */}
              {/* Right penalty area. */}
              <rect x={W - 90} y={H / 2 - 110} width="72" height="220" />
              {/* Right 6-yard box. */}
              <rect x={W - 48} y={H / 2 - 50} width="30" height="100" />
            </g>

            {/* players */}
            {/* One group per player. */}
            {dots.map((d) => {
              // isHover: is this dot the hovered one?
              const isHover = hover?.p === d.p && hover?.side === d.side;
              // Home = green, away = purple.
              const fill = d.side === "home" ? "var(--pitch)" : "var(--sol-purple)";
              // Return the player group.
              return (
                // key = side + player name (unique within the lineup).
                <g
                  // Hover handlers: set / clear the hovered player (shows the readout and enlarges
                  // the dot).
                  key={`${d.side}-${d.p.name}`}
                  onMouseEnter={() => setHover(d)}
                  onMouseLeave={() => setHover(null)}
                  className="cursor-pointer"
                >
                  {/* Dashed gold ring around the best-rated player (`star`). */}
                  {d.p.star && (
                    <circle cx={d.x} cy={d.y} r={21} fill="none" stroke="var(--gold)" strokeWidth="2" strokeDasharray="4 4" />
                  )}
                  {/* Player dot (bigger while hovered; the `r` radius transition is a CSS */}
                  {/* transition). */}
                  <circle cx={d.x} cy={d.y} r={isHover ? 20 : 15.5} fill={fill} opacity={0.95}
                    style={{ transition: "r 0.15s" }} />
                  {/* Shirt number in the dot. */}
                  <text x={d.x} y={d.y + 4.5} textAnchor="middle" fontSize={isHover ? 14 : 12} fontWeight="700" fill="var(--background)">
                    {d.p.number}
                  </text>
                  {/* Player name under the dot. */}
                  <text x={d.x} y={d.y + 36} textAnchor="middle" fontSize="12" fill="#fff" opacity={0.9}>
                    {d.p.name}
                  </text>
                  {/* Photo above the dot, only while hovered and when the feed has one. */}
                  {isHover && d.p.photo && (
                    <image href={d.p.photo} x={d.x - 20} y={d.y - 70} width="40" height="40" className="drop-shadow-lg" />
                  )}
                  {/* Rating chip (hidden while hovering, and before the match when rating is */}
                  {/* 0). */}
                  {d.p.rating > 0 && !isHover && (
                    <g>
                      <rect x={d.x + 12} y={d.y - 30} width={34} height={17} rx={5} fill={ratingTone(d.p.rating)} />
                      <text x={d.x + 29} y={d.y - 17.5} textAnchor="middle" fontSize="11" fontWeight="700" fill="var(--background)">
                        {d.p.rating.toFixed(1)}
                      </text>
                    </g>
                  )}
                </g>
              );
            })}
          </svg>
        </div>
      </div>

      {/* hover readout */}
      {/* Readout line under the pitch. */}
      <div className="mt-6 flex h-6 items-center justify-center font-mono text-sm">
        {/* Hovered player: '#number name · role · rating · best on pitch' (or the helper */}
        {/* hint when nothing is hovered). */}
        {hover ? (
          <span>
            <span className={hover.side === "home" ? "text-pitch" : "text-sol-purple"}>
              #{hover.p.number} {hover.p.name}
            </span>
            <span className="text-muted"> · {hover.p.role}</span>
            {hover.p.rating > 0 && (
              <span style={{ color: ratingTone(hover.p.rating) }}> · {hover.p.rating.toFixed(1)}</span>
            )}
            {hover.p.star && <span className="text-gold"> · ★ best on pitch</span>}
          </span>
        ) : (
          <span className="text-xs text-muted/60">
            hover a player · ★ dashed ring = highest-rated on the pitch
          </span>
        )}
      </div>
    </section>
  );
}
