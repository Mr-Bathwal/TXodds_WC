// =====================================================================================
// FILE: src/components/match/OddsBar.tsx  -  3-SEGMENT 1X2 ODDS BAR (home / draw / away) sized by
// implied probability
// =====================================================================================
// KEYWORDS: implied probability = 1/odds, proportional widths via inline style (percentages),
// normalisation by total (bookmaker margin makes the sum > 100).
import type { Odds } from "@/lib/txline";
import { formatOdds, impliedProb } from "@/lib/format";
import { cn } from "@/lib/utils";

// OddsBar: bar + a row of the three decimal odds underneath.
/** 1X2 odds shown as three segments sized by implied probability. */
export function OddsBar({ odds, className }: { odds: Odds; className?: string }) {
  // Convert each decimal odd to an implied probability %.
  const probs = {
    home: impliedProb(odds.home),
    draw: impliedProb(odds.draw),
    away: impliedProb(odds.away),
  };
  // total = their sum (slightly above 100 because of the bookmaker margin); `|| 1` avoids dividing
  // by zero.
  const total = probs.home + probs.draw + probs.away || 1;

  // Segment config: key label (1 = home, X = draw, 2 = away), value, probability and Tailwind
  // colour.
  const segs = [
    { key: "1", value: odds.home, prob: probs.home, color: "bg-pitch" },
    { key: "X", value: odds.draw, prob: probs.draw, color: "bg-muted/50" },
    { key: "2", value: odds.away, prob: probs.away, color: "bg-sol-purple" },
  ];

  return (
    // Wrapper with vertical spacing; cn lets the caller add classes.
    <div className={cn("space-y-1.5", className)}>
      {/* The bar track: overflow-hidden + rounded so the segments get rounded ends. */}
      <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-surface-2">
        {/* One <div> per segment; width is a percentage of the total so the bar always fills */}
        {/* 100%. */}
        {segs.map((s) => (
          <div
            key={s.key}
            className={cn("h-full", s.color)}
            // style={{ width }}: dynamic value => inline style (Tailwind can't generate arbitrary
            // runtime widths).
            style={{ width: `${(s.prob / total) * 100}%` }}
          />
        ))}
      </div>
      {/* Row of labels with the actual decimal odds (mono + tabular-nums = no jitter when */}
      {/* numbers change). */}
      <div className="flex justify-between text-xs text-muted font-mono">
        {/* Same three segments mapped to text: '1 2.10', 'X 3.20', '2 3.60'. */}
        {segs.map((s) => (
          <span key={s.key} className="tabular-nums">
            <span className="text-muted/70">{s.key}</span> {formatOdds(s.value)}
          </span>
        ))}
      </div>
    </div>
  );
}
