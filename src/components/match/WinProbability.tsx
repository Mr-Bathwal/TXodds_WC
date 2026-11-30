// FILE: src/components/match/WinProbability.tsx - WIN PROBABILITY BAR derived from the live 1X2
// ODDS
// KEYWORDS: implied probability = 1 / decimal odds, normalisation (remove the bookmaker margin by
// dividing by the sum), rounding fix so the three numbers add to exactly 100,
// early return for finished matches, width-based bar with CSS transitions. The percentages move
// whenever the polled odds change.
// 'use client'.
// STATUS NOTE: this component is imported by app/match/[id]/page.tsx but NOT rendered there (the
// momentum chart and stats panel cover the same ground), so it is currently unused code.
// CROSS-Q (brief): WHY normalise by the total?  A: bookmaker odds include a margin (overround), so
// raw implied probabilities add up to more than 100%; dividing by the sum gives 'de-margined'
// probabilities. WHY give the rounding remainder to AWAY?  A: three rounded numbers could sum to 99
// or 101; assigning the remainder to one side guarantees exactly 100.
"use client";

// Fixture type.
import type { Fixture } from "@/lib/txline";
// impliedProb(odds): converts decimal odds into a probability.
import { impliedProb } from "@/lib/format";

/**
 * Win probability — open band, no card chrome. Big numerals implied live from
 * the TxLINE 1X2 odds, over one wide gradient bar.
 */
// The component takes the fixture (its odds update on every poll).
export function WinProbability({ fixture }: { fixture: Fixture }) {
  // Raw implied probabilities for home / draw / away.
  // impliedProb = 1/odds as a rounded %, for each outcome.
  const raw = {
    home: impliedProb(fixture.odds.home),
    draw: impliedProb(fixture.odds.draw),
    away: impliedProb(fixture.odds.away),
  };
  // Sum of the three (more than 1 because of margin). `|| 1` avoids dividing by zero.
  // Sum is ~103-110 because of the margin; the `|| 1` guard avoids NaN if all were 0.
  const total = raw.home + raw.draw + raw.away || 1;
  // Normalise each to a percent (so they sum to ~100) and round.
  const pct = {
    home: Math.round((raw.home / total) * 100),
    draw: Math.round((raw.draw / total) * 100),
    away: 0,
  };
  // Give the rounding remainder to AWAY so the three numbers add up to exactly 100.
  pct.away = 100 - pct.home - pct.draw;

  // Finished match -> nothing to show.
  // Nothing to forecast once the match has finished.
  if (fixture.status === "finished") return null;

  // RENDER: heading with a 'live - from TxLINE odds' dot, three big numbers (home / draw / away %)
  // and one wide bar made of three segments whose WIDTH is each percentage (the last segment fills
  // the rest); `transition-all duration-700` animates changes.
  return (
    // Section wrapper.
    <section>
      {/* Heading row: title on the left, live-source caption on the right. */}
      <div className="mb-6 flex items-baseline justify-between">
        <h2 className="text-xs font-semibold uppercase tracking-[0.3em] text-muted">
          Win probability
        </h2>
        <span className="flex items-center gap-1.5 text-[11px] text-muted">
          <span className="live-dot h-1.5 w-1.5 rounded-full bg-pitch" />
          live · from TxLINE odds
        </span>
      </div>

      {/* Three-column numerals row: home | draw | away. */}
      <div className="mb-4 grid grid-cols-3 items-end">
        {/* Home block: big green percentage. */}
        <div>
          <div className="text-display text-5xl font-extrabold text-pitch tabular-nums sm:text-6xl">
            {pct.home}<span className="text-2xl">%</span>
          </div>
          <div className="mt-1 text-xs uppercase tracking-wider text-muted">{fixture.home.name}</div>
        </div>
        {/* Draw block (smaller, muted, centred). */}
        <div className="text-center">
          <div className="text-display text-3xl font-bold text-muted tabular-nums">
            {pct.draw}<span className="text-lg">%</span>
          </div>
          <div className="mt-1 text-xs uppercase tracking-wider text-muted">Draw</div>
        </div>
        {/* Away block: big purple percentage. */}
        <div className="text-right">
          <div className="text-display text-5xl font-extrabold text-sol-purple tabular-nums sm:text-6xl">
            {pct.away}<span className="text-2xl">%</span>
          </div>
          <div className="mt-1 text-xs uppercase tracking-wider text-muted">{fixture.away.name}</div>
        </div>
      </div>

      {/* The probability bar: three segments in one rounded track. */}
      <div className="flex h-3 overflow-hidden rounded-full">
        {/* Home segment: width = home % (green gradient), smooth width transition when odds */}
        {/* change. */}
        <div className="bg-gradient-to-r from-pitch-dim to-pitch transition-all duration-700" style={{ width: `${pct.home}%` }} />
        {/* Draw segment: grey. */}
        <div className="bg-muted/30 transition-all duration-700" style={{ width: `${pct.draw}%` }} />
        {/* Away segment: flex-1 fills the remaining width. */}
        <div className="flex-1 bg-gradient-to-r from-sol-purple/60 to-sol-purple transition-all duration-700" />
      </div>
    </section>
  );
}
