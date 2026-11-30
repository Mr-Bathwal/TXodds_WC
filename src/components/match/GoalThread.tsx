// =====================================================================================
// FILE: src/components/match/GoalThread.tsx  -  GOAL TIMELINE: a 0-90' horizontal line with a
// 'cloud' chip for each goal (home above, away below)
// =====================================================================================
// KEYWORDS: derived data (reduce to group same-minute goals), lane assignment (greedy interval
// packing so chips don't overlap), percentage positioning (minute/90 * 100%), absolute positioning,
// edge-aware anchoring, CSS inline styles, no data fetching (pure from the fixture prop).
// CROSS-Q: WHY group goals?  A: the feed confirms scores at checkpoints so several goals can share
// a minute; stacking them invisibly would hide them, so they merge into one chip with a xN badge.
// WHY lanes?  A: two goals a few minutes apart would overlap; greedy lanes push the second one
// down.
// 'use client' (no hooks are used here, so this is not strictly required).
"use client";

// Fixture type.
import type { Fixture } from "@/lib/txline";
import { cn } from "@/lib/utils";

/**
 * Goal thread — the match story told on one open line. A 0–90' thread runs
 * out of the scoreboard; every goal hangs off it on a thin thread with a small
 * "cloud" chip (⚽ minute + team). Home goals float above the line, away goals
 * below. The played portion glows and a pulsing dot marks the live minute.
 */
// GoalThread: renders nothing for matches that haven't started.
export function GoalThread({ fixture }: { fixture: Fixture }) {
  // Scheduled -> no timeline.
  if (fixture.status === "scheduled") return null;

  // Current minute (0 if unknown).
  const minute = fixture.minute ?? 0;
  // Is it in play right now (shows the pulsing dot)?
  const isLive = fixture.status === "live" || fixture.status === "halftime";
  // pct(m): minute -> CSS left offset in %, capped at 90 so late goals stay inside the line.
  const pct = (m: number) => `${(Math.min(m, 90) / 90) * 100}%`;

  // GROUPING: several goals confirmed in the same minute for the same side.
  // The TxLINE feed confirms scores at checkpoints, so several goals can share a
  // minute; group same-minute/same-team goals into one chip (with a ×N badge)
  // so they don't stack invisibly on top of each other.
  // Object.values(...) turns the record of groups back into an array.
  const grouped = Object.values(
    // Start from the fixture's event list...
    fixture.events
      // ...keep only goals...
      .filter((e) => e.type === "goal")
      // ...and reduce into a map keyed 'minute-team', counting duplicates (TypeScript generic
      // describes the map's shape).
      .reduce<Record<string, { minute: number; team?: "home" | "away"; count: number }>>((acc, e) => {
        // Key = minute + team.
        const key = `${e.minute}-${e.team}`;
        // Existing group -> increase its count.
        if (acc[key]) acc[key].count++;
        // New group -> start at 1.
        else acc[key] = { minute: e.minute, team: e.team, count: 1 };
        // Return the accumulator.
        return acc;
      // Initial value: empty object.
      }, {}),
  // Sort by minute so lane assignment goes left to right.
  ).sort((a, b) => a.minute - b.minute);

  // LANES: each chip needs about 16 minutes of horizontal space.
  // A chip occupies ~16 minutes of horizontal space. Stack same-side goals that
  // fall closer than that into separate vertical lanes so they never collide.
  // CHIP_MIN = 16 minutes.
  const CHIP_MIN = 16;
  // assignLanes: greedy packing - for each goal pick the first lane whose last goal ended at least
  // CHIP_MIN minutes earlier, else open a new lane. Generic <T extends {minute}> keeps the extra
  // fields.
  const assignLanes = <T extends { minute: number }>(items: T[]) => {
    // laneEnds[i] = minute of the latest goal placed in lane i.
    const laneEnds: number[] = [];
    // Go through the goals in time order.
    return items.map((g) => {
      // First lane that is free (enough minutes since its last goal).
      let lane = laneEnds.findIndex((end) => g.minute - end >= CHIP_MIN);
      // None free -> new lane.
      if (lane === -1) lane = laneEnds.length;
      // Remember this goal's minute for the lane.
      laneEnds[lane] = g.minute;
      // Return the goal plus its lane number.
      return { ...g, lane };
    });
  };
  // Lay out home and away goals separately (home above the line, away below), so each side has its
  // own lanes.
  const laid = [
    ...assignLanes(grouped.filter((g) => g.team === "home")),
    ...assignLanes(grouped.filter((g) => g.team !== "home")),
  ];

  // Return the timeline: fixed height box; everything inside is absolutely positioned.
  return (
    <div className="relative mx-auto mt-4 h-44 w-full max-w-3xl px-2">
      {/* Base thread: a thin horizontal line through the vertical middle (top-1/2). */}
      {/* base thread */}
      <div className="absolute inset-x-2 top-1/2 h-px bg-gradient-to-r from-transparent via-border to-transparent" />
      {/* Played progress: a brighter gradient bar from the left whose width follows the */}
      {/* current minute. */}
      {/* played progress */}
      <div
        className="absolute left-2 top-1/2 h-[2px] -translate-y-px rounded-full bg-gradient-to-r from-pitch/10 via-pitch/60 to-pitch"
        style={{ width: `calc(${pct(minute)} - 0.5rem)` }}
      />
      {/* Half-time tick at 50% (the 45' mark). */}
      {/* half-time tick */}
      <div className="absolute left-1/2 top-1/2 h-4 w-px -translate-y-1/2 bg-border" />

      {/* Pulsing dot at the current minute (live matches only). */}
      {/* live pulse */}
      {isLive && (
        <span
          // left = pct(minute) positions the dot on the line.
          className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2"
          style={{ left: pct(minute) }}
        >
          <span className="live-dot block h-2.5 w-2.5 rounded-full bg-pitch shadow-[0_0_12px_var(--pitch)]" />
        </span>
      )}

      {/* Goal clouds: one absolutely-positioned column per (grouped) goal. */}
      {/* goal clouds */}
      {/* map over the laid-out goals. */}
      {/* Is it a home goal (above the line) or away (below)? */}
      {/* Home: chip first, then connector (chip is above the line). */}
      {/* Connector. */}
      {/* Away: connector first, then chip (chip is below the line). */}
      {laid.map((g, i) => {
        const home = g.team === "home";
        // EDGE-AWARE anchoring: chips near the left/right ends would overflow, so...
        // Edge-aware anchoring so chips near 0'/90' never spill out of the box:
        // left-align the earliest, right-align the latest, centre the rest.
        // Position in % (0-100).
        const p = (Math.min(g.minute, 90) / 90) * 100;
        // <= 8% -> left-align; >= 92% -> right-align; otherwise centre on the point.
        const edge = p <= 8 ? "left" : p >= 92 ? "right" : "center";
        // Connector length: 6px plus 34px per lane so lower lanes reach past the chips in front.
        const drop = 6 + g.lane * 34; // connector length grows one lane at a time (clears chip height)
        // The thin vertical connector between the line and the chip (gradient direction differs for
        // home/away).
        const connector = (
          <div
            className={cn(
              "w-px",
              home ? "bg-gradient-to-b from-pitch/70 to-transparent" : "bg-gradient-to-t from-sol-purple/70 to-transparent",
            )}
            style={{ height: drop }}
          />
        );
        // Wrapper for one goal: flex column; the alignment classes come from `edge`.
        return (
          <div
            // Index key (the list is rebuilt from the same data each render).
            key={i}
            className={cn(
              "absolute flex w-max flex-col",
              edge === "left" ? "items-start translate-x-0" : edge === "right" ? "items-end -translate-x-full" : "items-center -translate-x-1/2",
            )}
            // Home goals hang from the middle upward (bottom: 50%), away goals downward (top: 50%).
            style={{ left: pct(g.minute), ...(home ? { bottom: "50%" } : { top: "50%" }) }}
          >
            {home && <GoalCloud minute={g.minute} code={fixture.home.code} tone="pitch" count={g.count} />}
            {connector}
            {!home && <GoalCloud minute={g.minute} code={fixture.away.code} tone="purple" count={g.count} />}
          </div>
        );
      })}

      {/* Axis labels: 0', HT (half-time) and 90'. */}
      {/* axis labels */}
      <div className="absolute inset-x-2 bottom-0 flex justify-between font-mono text-[10px] text-muted">
        <span>0&rsquo;</span>
        <span className="-translate-x-1/2">HT</span>
        <span>90&rsquo;</span>
      </div>
    </div>
  );
}

// GoalCloud: the small glass chip: ball emoji, optional xN badge, minute and team code.
function GoalCloud({
  minute,
  code,
  tone,
  // count > 1 shows the multi-goal badge.
  count = 1,
}: {
  minute: number;
  code: string;
  tone: "pitch" | "purple";
  count?: number;
}) {
  // Chip with a coloured glow by tone (green = home, purple = away).
  return (
    <div
      className={cn(
        "glass flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-[11px]",
        tone === "pitch" ? "shadow-[0_0_14px_rgba(26,209,122,0.25)]" : "shadow-[0_0_14px_rgba(153,69,255,0.3)]",
      )}
    >
      <span aria-hidden>⚽</span>
      {count > 1 && (
        <span className={cn("font-bold", tone === "pitch" ? "text-pitch" : "text-sol-purple")}>×{count}</span>
      )}
      <span className="font-mono text-muted">{minute}&rsquo;</span>
      <span className={cn("font-semibold", tone === "pitch" ? "text-pitch" : "text-sol-purple")}>
        {code}
      </span>
    </div>
  );
}
