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
  const params = useParams<{ id: string }>();
  // Fetch + poll this fixture every 5 s. `fixture` is undefined until the first response arrives.
  const { fixture, isLoading } = useFixture(params.id, 5000);

  // Early return while loading.
  if (isLoading)
    return <p className="mx-auto max-w-5xl px-4 pt-28 text-center text-muted">Loading match…</p>;
  // Early return when the API returned 404 (unknown id).
  if (!fixture)
    return <p className="mx-auto max-w-5xl px-4 pt-28 text-center text-muted">Match not found.</p>;

  // Derived flags: show the score unless the match is only scheduled; isLive for the progress bar.
  const showScore = fixture.status !== "scheduled";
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
    <div className="mx-auto w-full max-w-7xl px-5 pb-28 pt-24">
      <div className="mb-6 flex items-center justify-between">
        <Link href="/matches" className="text-sm text-muted transition-colors hover:text-foreground">
          ← All matches
        </Link>
        {fixture.verification && <VerifyBadge verification={fixture.verification} />}
      </div>

      <div className="flex flex-col gap-6">
        {/* ================= ROW 1: SCOREBOARD & PREDICT ================= */}
        <div className="grid items-stretch gap-6 lg:grid-cols-2">
          {/* SCOREBOARD */}
          <Box className="relative flex flex-col items-center justify-center text-center">
            {/* ambient stadium glow */}
            <div className="pointer-events-none absolute inset-0 -z-10 overflow-hidden rounded-2xl">
              <div className="absolute -inset-x-20 -top-24 bottom-0 bg-[radial-gradient(55%_65%_at_50%_30%,rgba(26,209,122,0.10),transparent_70%)]" />
            </div>

            <div className="mb-4 flex flex-wrap items-center justify-center gap-3 text-xs uppercase tracking-[0.25em] text-muted">
              <span>{fixture.stage}</span>
              <span className="h-1 w-1 rounded-full bg-border" />
              <StatusBadge fixture={fixture} className="tracking-normal" />
            </div>

            {/* real match context from the TxLINE feed */}
            {fixture.live?.meta && (fixture.live.meta.weather || fixture.live.meta.pitch || fixture.live.meta.venue) && (
              <div className="mb-6 flex flex-wrap items-center justify-center gap-2 text-[11px] text-muted">
                {fixture.live.meta.venue && <span className="rounded-full border border-border px-2 py-0.5 capitalize">{fixture.live.meta.venue} venue</span>}
                {fixture.live.meta.weather && <span className="rounded-full border border-border px-2 py-0.5">☁ {fixture.live.meta.weather}</span>}
                {fixture.live.meta.pitch && <span className="rounded-full border border-border px-2 py-0.5">🌱 pitch {fixture.live.meta.pitch}</span>}
              </div>
            )}

            <div className="flex w-full items-center justify-center gap-4 sm:gap-14">
              <div className="flex flex-1 flex-col items-end gap-3">
                <Flag iso={fixture.home.iso} code={fixture.home.code} className="h-12 w-[64px] sm:h-14 sm:w-[76px] rounded-sm shadow-md" />
                <div className="text-display text-lg font-bold sm:text-2xl">{fixture.home.name}</div>
              </div>
              <div className="text-display text-5xl font-extrabold tabular-nums sm:text-7xl">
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
              <div className="flex flex-1 flex-col items-start gap-3">
                <Flag iso={fixture.away.iso} code={fixture.away.code} className="h-12 w-[64px] sm:h-14 sm:w-[76px] rounded-sm shadow-md" />
                <div className="text-display text-lg font-bold sm:text-2xl">{fixture.away.name}</div>
              </div>
            </div>

            {/* live progress under the score */}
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

            <div className="mt-6 w-full">
               <GoalThread fixture={fixture} />
            </div>
          </Box>

          {/* PREDICT */}
          <Box className="flex flex-col justify-center">
            <PredictPanel fixture={fixture} />
          </Box>
        </div>

        {/* ================= ROW 2: TIMELINE ================= */}
        <Box>
          {/* LiveEventFeed brings its own header row */}
          <LiveEventFeed fixture={fixture} />
        </Box>

        {/* ================= ROW 3 & 4: MOMENTUM, H2H, STATS ================= */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Left Column: Momentum & H2H */}
          <div className="flex flex-col gap-6">
            <Box>
              {/* MomentumChart brings its own header + legend/readout row */}
              <MomentumChart fixture={fixture} />
            </Box>
            
            <Box>
              <HeadToHead fixture={fixture} />
            </Box>
          </div>

          {/* Right Column: Stats */}
          <Box className="h-full">
            <StatsPanel fixture={fixture} />
          </Box>
        </div>

        {/* ================= ROW 5: LINEUP ================= */}
        <div className="mx-auto h-[380px] w-full max-w-[650px] mb-12">
          <LineupPitch fixture={fixture} />
        </div>
      </div>
    </div>
  );
}
