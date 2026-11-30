// =====================================================================================
// FILE: src/app/match/[id]/page.tsx  -  THE MATCH DETAIL PAGE (/match/<fixtureId>)
// =====================================================================================
// KEYWORDS: dynamic route [id] + useParams, SWR polling (useFixture, 5 s), early returns for
// loading / not-found, composition of many presentational components,
//           each receiving the SAME `fixture` object (single source of truth, props drilling one
// level).
// DATA FLOW: useFixture(id) -> GET /api/fixtures/:id every 5 s -> the live TxLINE client (or the
// mock) -> `fixture` -> passed to every panel below.
// LAYOUT: Row 1 = scoreboard (+ goal thread) next to the Predict panel; Row 2 = live event feed;
// Row 3 = momentum chart + head-to-head next to stats; Row 4 = lineup pitch.
// 'use client': uses hooks (useParams, SWR) and live polling.
// CROSS-Q (brief): WHY useParams and not a `params` prop?  A: this is a Client Component that polls
// with SWR, so it reads the [id] segment through the client hook. WHY SWR polling (5 s) and not a
// WebSocket?  A: simple, works with any backend and with the Next API routes; the cost is up to 5 s
// of delay. WHY separate panels (GoalThread, MomentumChart, StatsPanel...)?  A: each owns one
// concern and receives the same `fixture` object, so the page itself holds no business logic.
"use client";

// useParams reads the [id] segment from the URL in a Client Component.
import { useParams } from "next/navigation";
// Link = client-side navigation without a full page reload.
import Link from "next/link";
// The SWR polling hook for one fixture.
import { useFixture } from "@/lib/hooks";
// Match-detail building blocks: status badge, on-chain verify badge, the betting panel, goal
// thread, charts, stats, 3D lineup pitch, head-to-head, event feed, flag.
import { StatusBadge } from "@/components/match/StatusBadge";
import { VerifyBadge } from "@/components/match/VerifyBadge";
import { PredictPanel } from "@/components/predict/PredictPanel";
import { GoalThread } from "@/components/match/GoalThread";
import { MomentumChart } from "@/components/match/MomentumChart";
import { StatsPanel } from "@/components/match/StatsPanel";
import { WinProbability } from "@/components/match/WinProbability";
import { LineupPitch } from "@/components/match/LineupPitch";
import { HeadToHead } from "@/components/match/HeadToHead";
import { LiveEventFeed } from "@/components/match/LiveEventFeed";
import { Flag } from "@/components/match/Flag";
// Box = the styled card wrapper; cn = class merger (imported for completeness).
import { Box } from "@/components/ui/Box";
import { cn } from "@/lib/utils";

// Default export = the page component for /match/[id].
export default function MatchDetail() {
  // Typed URL params: { id: string }.
  // params.id comes from the dynamic route folder name [id].
  const params = useParams<{ id: string }>();
  // Fetch + poll this fixture every 5 s. `fixture` is undefined until the first response arrives.
  // useFixture(id, 5000): SWR GET /api/fixtures/<id> every 5 s (+ refetch on window focus).
  const { fixture, isLoading } = useFixture(params.id, 5000);

  // Early return while loading.
  // While the first response is loading show a text placeholder.
  if (isLoading)
    return <p className="mx-auto max-w-5xl px-4 pt-28 text-center text-muted">Loading match…</p>;
  // Early return when the API returned 404 (unknown id).
  // 404 / unknown id -> not-found text (the API route returns null for unknown fixtures).
  if (!fixture)
    return <p className="mx-auto max-w-5xl px-4 pt-28 text-center text-muted">Match not found.</p>;

  // Derived flags: show the score unless the match is only scheduled; isLive for the progress bar.
  // showScore: matches that haven't started show 'vs' instead of 0:0.
  const showScore = fixture.status !== "scheduled";
  // isLive: in play or at half-time -> show the progress bar.
  const isLive = fixture.status === "live" || fixture.status === "halftime";

  // RENDER OVERVIEW (JSX): top bar (back link + on-chain VerifyBadge when `fixture.verification`
  // exists) -> Row 1: scoreboard card (stage, status badge, venue/weather/pitch pills from the
  // feed, flags + score
  // or 'vs', a live progress bar = minute / 90, the goal thread) beside the PredictPanel -> Row 2:
  // LiveEventFeed -> Row 3: MomentumChart + HeadToHead beside StatsPanel -> Row 4: LineupPitch (3D
  // pitch).
  // KEYWORDS: conditional rendering with && and ternaries, Tailwind grid (lg:grid-cols-2), every
  // child receives `fixture` as a prop.
  return (
    // Page container (wide max-w-7xl, top padding clears the fixed header).
    <div className="mx-auto w-full max-w-7xl px-5 pb-28 pt-24">
      {/* Top bar: back link on the left, on-chain badge on the right. */}
      <div className="mb-6 flex items-center justify-between">
        {/* Back to the match list. */}
        <Link href="/matches" className="text-sm text-muted transition-colors hover:text-foreground">
          ← All matches
        </Link>
        {/* VerifyBadge only when the fixture carries a verification anchor (live/finished */}
        {/* matches; in mock mode it points to a FAKE proof). */}
        {fixture.verification && <VerifyBadge verification={fixture.verification} />}
      </div>

      {/* Vertical stack of five rows with a 24px gap. */}
      <div className="flex flex-col gap-6">
        {/* ================= ROW 1: SCOREBOARD & PREDICT ================= */}
        {/* ROW 1: two equal columns on large screens (scoreboard | prediction panel); items- */}
        {/* stretch makes them the same height. */}
        <div className="grid items-stretch gap-6 lg:grid-cols-2">
          {/* SCOREBOARD */}
          {/* Scoreboard card (Box = rounded bordered card). */}
          <Box className="relative flex flex-col items-center justify-center text-center">
            {/* ambient stadium glow */}
            {/* Decorative glow layer behind the content (-z-10, clipped by overflow-hidden). */}
            <div className="pointer-events-none absolute inset-0 -z-10 overflow-hidden rounded-2xl">
              <div className="absolute -inset-x-20 -top-24 bottom-0 bg-[radial-gradient(55%_65%_at_50%_30%,rgba(26,209,122,0.10),transparent_70%)]" />
            </div>

            {/* Meta line: stage (e.g. 'Round of 32') + status badge. */}
            <div className="mb-4 flex flex-wrap items-center justify-center gap-3 text-xs uppercase tracking-[0.25em] text-muted">
              <span>{fixture.stage}</span>
              <span className="h-1 w-1 rounded-full bg-border" />
              {/* StatusBadge decides what to show (live minute / HT / FT / kickoff time). */}
              <StatusBadge fixture={fixture} className="tracking-normal" />
            </div>

            {/* real match context from the TxLINE feed */}
            {/* Optional match context chips from the live feed: venue, weather, pitch (only */}
            {/* rendered if at least one exists). */}
            {fixture.live?.meta && (fixture.live.meta.weather || fixture.live.meta.pitch || fixture.live.meta.venue) && (
              <div className="mb-6 flex flex-wrap items-center justify-center gap-2 text-[11px] text-muted">
                {fixture.live.meta.venue && <span className="rounded-full border border-border px-2 py-0.5 capitalize">{fixture.live.meta.venue} venue</span>}
                {fixture.live.meta.weather && <span className="rounded-full border border-border px-2 py-0.5">☁ {fixture.live.meta.weather}</span>}
                {fixture.live.meta.pitch && <span className="rounded-full border border-border px-2 py-0.5">🌱 pitch {fixture.live.meta.pitch}</span>}
              </div>
            )}

            {/* Teams + score row. */}
            <div className="flex w-full items-center justify-center gap-4 sm:gap-14">
              {/* Home team column (flag + name). */}
              <div className="flex flex-1 flex-col items-end gap-3">
                {/* Flag SVG. */}
                <Flag iso={fixture.home.iso} code={fixture.home.code} className="h-12 w-[64px] sm:h-14 sm:w-[76px] rounded-sm shadow-md" />
                {/* Home team name. */}
                <div className="text-display text-lg font-bold sm:text-2xl">{fixture.home.name}</div>
              </div>
              {/* Score block. */}
              <div className="text-display text-5xl font-extrabold tabular-nums sm:text-7xl">
                {/* Score 'H : A' when started (the trailing side is dimmed); 'vs' before */}
                {/* kickoff. */}
                {showScore ? (
                  <>
                    <span className={fixture.homeScore >= fixture.awayScore ? "" : "text-muted/60"}>
                      {fixture.homeScore}
                    </span>
                    <span className="px-2 text-muted/40 sm:px-3">:</span>
                    <span className={fixture.awayScore >= fixture.homeScore ? "" : "text-muted/60"}>
                      {fixture.awayScore}
                    </span>
                  </>
                ) : (
                  <span className="text-3xl text-muted">vs</span>
                )}
              </div>
              {/* Away team column. */}
              <div className="flex flex-1 flex-col items-start gap-3">
                <Flag iso={fixture.away.iso} code={fixture.away.code} className="h-12 w-[64px] sm:h-14 sm:w-[76px] rounded-sm shadow-md" />
                <div className="text-display text-lg font-bold sm:text-2xl">{fixture.away.name}</div>
              </div>
            </div>

            {/* live progress under the score */}
            {/* Live progress under the score: bar width = minute / 90 (HONEST NOTE: not */}
            {/* clamped for stoppage/extra time). */}
            {isLive && fixture.minute !== null && (
              <div className="mx-auto w-full max-w-md mt-8">
                <div className="h-1 overflow-hidden rounded-full bg-surface-2">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-pitch-dim to-pitch transition-all duration-1000"
                    style={{ width: `${(fixture.minute / 90) * 100}%` }}
                  />
                </div>
              </div>
            )}

            {/* Goal timeline (GoalThread) inside the scoreboard card. */}
            <div className="mt-6 w-full">
               <GoalThread fixture={fixture} />
            </div>
          </Box>

          {/* PREDICT */}
          {/* Right column of row 1: the prediction card. */}
          <Box className="flex flex-col justify-center">
            {/* PredictPanel: market picker, stake, odds, commit to Solana, and the */}
            {/* verification summary. */}
            <PredictPanel fixture={fixture} />
          </Box>
        </div>

        {/* ================= ROW 2: TIMELINE ================= */}
        {/* ROW 2: full-width live timeline card. */}
        <Box>
          {/* LiveEventFeed brings its own header row */}
          {/* LiveEventFeed draws its own header and the 0-90' event axis. */}
          <LiveEventFeed fixture={fixture} />
        </Box>

        {/* ================= ROW 3 & 4: MOMENTUM, H2H, STATS ================= */}
        {/* ROWS 3-4: two columns - momentum + head-to-head on the left, stats on the right. */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Left Column: Momentum & H2H */}
          {/* Left column stack. */}
          <div className="flex flex-col gap-6">
            {/* Momentum chart card (MomentumChart picks pre-match / market / simulated */}
            {/* variant). */}
            <Box>
              {/* MomentumChart brings its own header + legend/readout row */}
              <MomentumChart fixture={fixture} />
            </Box>
            
            {/* Head-to-head card (simulated history, see HeadToHead). */}
            <Box>
              <HeadToHead fixture={fixture} />
            </Box>
          </div>

          {/* Right Column: Stats */}
          {/* Right column: stats card, full height. */}
          <Box className="h-full">
            {/* StatsPanel: possession/shots/etc. from the best available source. */}
            <StatsPanel fixture={fixture} />
          </Box>
        </div>

        {/* ================= ROW 5: LINEUP ================= */}
        {/* ROW 5: lineup pitch, centred with a max width. */}
        <div className="mx-auto h-[380px] w-full max-w-[650px] mb-12">
          {/* LineupPitch: both teams' XI on a CSS-3D pitch. */}
          <LineupPitch fixture={fixture} />
        </div>
      </div>
    </div>
  );
}
