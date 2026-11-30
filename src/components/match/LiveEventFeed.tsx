// =====================================================================================
// FILE: src/components/match/LiveEventFeed.tsx  -  "LIVE TIMELINE": every match event as an icon
// chip hanging off a 0-90' axis (home above, away below), with hover tooltips
// =====================================================================================
// KEYWORDS: META lookup (FeedKind -> icon/label/accent), greedy lane packing (per side) so chips
// never overlap, percentage positioning (minute / maxMinute), edge-aware anchoring, group-hover
// tooltip, two render paths (empty frame vs populated), JSX stored in consts (connector/chip) and
// composed in a ternary.
// DATA: fixture.live.events (FeedEvent[]) from the live / enrichment layer; its `source` (ESPN /
// API-Football / estimated / TxLINE) is printed top-right.
// CROSS-Q: WHY lanes?  A: events a few minutes apart would sit on top of each other; each chip
// takes the first free 'stem length' on its side. WHY max(90, ...)?  A: extra time must not push
// chips outside the axis.
// 'use client' (no hooks here, so it is not strictly needed).
"use client";

// Type-only imports: Fixture (the match) and FeedKind (union of event kinds).
import type { Fixture, FeedKind } from "@/lib/txline";
import { cn } from "@/lib/utils";

// META: lookup table - for each event kind an emoji icon, a label, and `accent` (green highlight
// for goal / red card / penalty). Record<FeedKind, ...> forces an entry for every kind.
const META: Record<FeedKind, { icon: string; label: string; accent?: boolean }> = {
  goal: { icon: "⚽", label: "Goal", accent: true },
  shot: { icon: "🎯", label: "Shot" },
  corner: { icon: "⛳", label: "Corner" },
  yellow: { icon: "🟨", label: "Yellow card" },
  red: { icon: "🟥", label: "Red card", accent: true },
  sub: { icon: "🔄", label: "Substitution" },
  freekick: { icon: "🅵", label: "Free kick" },
  penalty: { icon: "🥅", label: "Penalty", accent: true },
  var: { icon: "📺", label: "VAR check" },
  injury: { icon: "🩹", label: "Injury" },
  kickoff: { icon: "🟢", label: "Kick-off" },
  halftime: { icon: "⏸", label: "Half-time" },
  fulltime: { icon: "🏁", label: "Full-time" },
};

// LiveEventFeed: reads fixture.live.events and draws the timeline.
export function LiveEventFeed({ fixture }: { fixture: Fixture }) {
  // EMPTY STATE: before kickoff or when the feed has no events yet, still draw the axis frame
  // (0'/45'/90') so the box isn't blank.
  // No chips to place (pre-match, or a feed gap mid-match): render the fully-
  // labelled timeline frame (axis + 0'/45'/90' markers) so the box isn't blank.
  // scheduled OR no events -> early return with the frame.
  if (fixture.status === "scheduled" || !fixture.live?.events?.length) {
    return (
      <section className="flex flex-col h-full justify-center min-h-[180px]">
        {/* Header row: title on the left, event counter on the right. */}
        <div className="mb-8 flex items-baseline justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-[0.3em] text-muted">Live Timeline</h2>
          <span className="flex items-center gap-1.5 text-[11px] text-muted">
            <span className="h-1.5 w-1.5 rounded-full bg-border" />
            {/* Counter text: '0 events' + reason (awaiting kick-off / no events yet). */}
            0 events · {fixture.status === "scheduled" ? "awaiting kick-off" : "no events yet"}
          </span>
        </div>
        {/* Frame area: fixed 120px height; children are absolutely positioned. */}
        <div className="relative w-full px-6" style={{ height: 120 }}>
          {/* The thin grey axis (centred vertically). */}
          <div className="absolute inset-x-6 top-1/2 h-1 -translate-y-1/2 rounded-full bg-surface-2" />
          {/* Three markers (0, 45, 90 minutes) positioned at m/90 of the width. */}
          {[0, 45, 90].map((m) => (
            <div key={m} className="absolute top-1/2 flex -translate-y-1/2 flex-col items-center" style={{ left: `${(m / 90) * 100}%` }}>
              <span className="h-2.5 w-px -translate-x-1/2 bg-muted/40" />
              <span className="absolute top-3 -translate-x-1/2 font-mono text-[10px] text-muted">{m}&#39;</span>
            </div>
          ))}
        </div>
      </section>
    );
  }

  // POPULATED PATH. Events array from the live detail.
  const events = fixture.live?.events;
  // Defensive guard (the empty case was handled above).
  if (!events || events.length === 0) return null;

  // System events (kick-off / half-time / full-time) stay in the thread at 0', 45', 90'.
  // Keep system events (kickoff / half-time / full-time) in the thread; they
  // sit at 0', 45' and 90'.
  // maxMinute: at least 90, larger if an event is later (stoppage/extra time), so every percentage
  // stays within 0-100%.
  const maxMinute = Math.max(90, ...events.map((e) => e.minute));

  // LAYOUT ALGORITHM: sort by minute, alternate/assign sides, then pack chips into 'lanes' (taller
  // stems) when neighbours are closer than CHIP_MIN minutes.
  // Lift every event off the axis on its own stem so nothing overlaps. Walk the
  // events in time order and alternate above / below the line; within each side
  // stack onto a taller stem whenever the previous marker there is still close
  // (chips are ~6 minutes wide), so neighbours separate vertically instead of
  // colliding. Home goes up, away goes down when a side is free.
  // CHIP_MIN = 6 minutes: approximate chip width in timeline minutes.
  const CHIP_MIN = 6;
  // Remember each event's original index so sorting is stable (ties keep feed order).
  const sorted = events
    .map((e, idx) => ({ e, idx }))
    // Sort by minute, then by original index.
    .sort((a, b) => a.e.minute - b.e.minute || a.idx - b.idx);
  // laneEnds: for each side the minute of the last event in each lane.
  const laneEnds: Record<"top" | "bottom", number[]> = { top: [], bottom: [] };
  // placed: decide side and lane for every event, in time order.
  const placed = sorted.map(({ e }, i) => {
    // Side: away events below, home above, neutral events (kick-off, HT, FT) alternate top/bottom
    // by index.
    const side: "top" | "bottom" = e.team === "away" ? "bottom" : e.team === "home" ? "top" : i % 2 === 0 ? "top" : "bottom";
    // Lanes of this side.
    const ends = laneEnds[side];
    // First lane whose last event is at least CHIP_MIN minutes earlier.
    let lane = ends.findIndex((end) => e.minute - end >= CHIP_MIN);
    // None -> open a new lane.
    if (lane === -1) lane = ends.length;
    // Remember this event's minute as the lane's end.
    ends[lane] = e.minute;
    // Return event + side + lane.
    return { e, side, lane };
  });
  // Deepest lane used (0 if none).
  const maxLane = Math.max(0, ...placed.map((p) => p.lane));
  // Reserve vertical room for the deepest stem on each side (stems grow 30px per lane).
  // reserve room for the deepest stem on each side (stem grows 30px per lane)
  // halfHeight = 30 + lanes*30 + 34 px; the container is 2*halfHeight tall (symmetric around the
  // axis).
  const halfHeight = 30 + maxLane * 30 + 34;

  // Return the timeline.
  return (
    <section className="flex flex-col h-full justify-center min-h-[180px]">
      {/* Header row. */}
      <div className="mb-8 flex items-baseline justify-between">
        <h2 className="text-xs font-semibold uppercase tracking-[0.3em] text-muted">Live Timeline</h2>
        <span className="flex items-center gap-1.5 text-[11px] text-muted">
          {/* Pulsing dot = live. */}
          <span className="live-dot h-1.5 w-1.5 rounded-full bg-pitch" />
          {/* Counter and provenance label: ESPN, API-Football, 'estimated' (synthetic */}
          {/* fallback) or TxLINE. */}
          {events.length} events · {fixture.live?.source === "espn" ? "ESPN" : fixture.live?.source === "api-football" ? "API-Football" : fixture.live?.source === "synth" ? "estimated" : "TxLINE"}
        </span>
      </div>

      {/* Timeline area; its height comes from the lane calculation. */}
      <div className="relative w-full px-6" style={{ height: halfHeight * 2 }}>
        {/* The timeline axis */}
        {/* Axis line (grey track). */}
        <div className="absolute inset-x-6 top-1/2 h-1 -translate-y-1/2 rounded-full bg-surface-2" />
        {/* Progress fill: width = current minute / maxMinute (capped at 100%), minus */}
        {/* padding. */}
        <div
          className="absolute left-6 top-1/2 h-1 -translate-y-1/2 rounded-full bg-gradient-to-r from-pitch-dim to-pitch transition-all duration-1000"
          style={{ width: `calc(${Math.min(100, ((fixture.minute ?? 0) / maxMinute) * 100)}% - 1.5rem)` }}
        />

        {/* Timeline markers for 0, 45, 90 */}
        {/* Markers for 0', 45' and 90'. */}
        {[0, 45, 90].map((m) => (
          <div key={`marker-${m}`} className="absolute top-1/2 flex -translate-y-1/2 flex-col items-center" style={{ left: `${(m / maxMinute) * 100}%` }}>
            {/* Tick mark. */}
            <span className="h-2.5 w-px -translate-x-1/2 bg-muted/40" />
            {/* Minute label (&#39; renders an apostrophe). */}
            <span className="absolute top-3 -translate-x-1/2 font-mono text-[10px] text-muted">{m}&#39;</span>
          </div>
        ))}

        {/* Events — each on a leader stem out of the axis */}
        {/* One absolutely-positioned stem + chip per placed event. */}
        {placed.map(({ e, side, lane }, i) => {
          // Icon/label/accent for this event kind.
          const m = META[e.kind];
          // Horizontal position in percent of the axis.
          const percent = (Math.min(e.minute, maxMinute) / maxMinute) * 100;
          // Top side? (home / first alternation).
          const top = side === "top";
          // Stem length in px: 14 for lane 0, +30 per extra lane.
          const stem = 14 + lane * 30; // px from axis to the chip
          // Anchor to the left edge near 0', to the right edge near 90', otherwise centre - keeps
          // chips inside the box.
          const edge = percent <= 4 ? "left" : percent >= 96 ? "right" : "center";

          // connector = the thin vertical stem JSX (green for accent events).
          const connector = (
            <span
              className={cn("w-px", m.accent ? "bg-pitch/70" : "bg-border")}
              style={{ height: stem }}
            />
          );
          // chip = the round icon button JSX (accent events get a green border and glow).
          const chip = (
            <span
              className={cn(
                "flex h-7 w-7 items-center justify-center rounded-full border bg-surface text-[14px] shadow-sm transition-transform group-hover:scale-125",
                m.accent ? "border-pitch text-pitch shadow-[0_0_12px_rgba(26,209,122,0.35)]" : "border-border/60",
              )}
            >
              {m.icon}
            </span>
          );

          // Render the event: a flex column anchored at the right x position.
          return (
            <div
              key={i}
              // Alignment classes depend on the edge anchor (see `edge`).
              className={cn(
                "group absolute z-10 flex cursor-default flex-col",
                edge === "left" ? "items-start" : edge === "right" ? "items-end" : "items-center",
                edge === "left" ? "translate-x-0" : edge === "right" ? "-translate-x-full" : "-translate-x-1/2",
              )}
              // Top side hangs up from the axis (bottom: 50%), bottom side hangs down (top: 50%).
              style={{ left: `${percent}%`, ...(top ? { bottom: "50%" } : { top: "50%" }) }}
            >
              {/* Order inside the column: top side = chip then stem; bottom side = stem then */}
              {/* chip (so the stem always touches the axis). */}
              {top ? (
                <>
                  {chip}
                  {connector}
                </>
              ) : (
                <>
                  {connector}
                  {chip}
                </>
              )}

              {/* Hover tooltip. */}
              {/* Tooltip */}
              {/* Tooltip box: hidden via group-hover (not shown here), positioned above or */}
              {/* below the chip. */}
              <div
                className={cn(
                  "pointer-events-none absolute left-1/2 z-30 flex w-max max-w-[160px] -translate-x-1/2 flex-col items-center rounded-lg border border-border/60 bg-surface-3 px-3 py-2 text-[11px] text-foreground opacity-0 shadow-xl transition-opacity group-hover:opacity-100",
                  top ? "bottom-full mb-1.5" : "top-full mt-1.5",
                )}
              >
                {/* Event label + minute. */}
                <span className="font-semibold">{m.label} {e.minute}&#39;</span>
                {/* Optional detail text (e.g. the player). */}
                {e.detail && <span className="mt-0.5 w-full truncate text-center text-muted">{e.detail}</span>}
                {/* Team name when the event belongs to a side. */}
                {e.team && <span className="mt-0.5 text-[10px] text-pitch">{e.team === "home" ? fixture.home.name : fixture.away.name}</span>}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

