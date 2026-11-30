// =====================================================================================
// FILE: src/app/matches/page.tsx  -  THE "/matches" ROUTE ("Match Center"): scrolling ticker + 3
// lanes (live / upcoming / finished) + full list view (?view=live)
// =====================================================================================
// KEYWORDS: useSearchParams (query string state) wrapped in <Suspense>, SWR via useFixtures,
// next/dynamic with ssr:false for a three.js ball, CSS marquee ticker (duplicated list), derived
// `byView` buckets, theme context (useTheme).
// TWO MODES:  /matches -> three parallel lanes;  /matches?view=live|upcoming|finished -> one
// dedicated full list.
// CROSS-Q: WHY wrap in <Suspense>?  A: useSearchParams opts the route into client-side rendering;
// Next requires a Suspense boundary or the production build fails/de-opts the whole page. WHY keep
// `view` in the URL (not useState)?  A: shareable links, back button works, no extra state.
// 'use client': uses hooks (SWR, theme context, search params) and event-driven UI.
"use client";

// Suspense: boundary needed around the component that calls useSearchParams (see the CROSS-Q
// above).
import { Suspense } from "react";
// next/link: client-side navigation without a full reload.
import Link from "next/link";
// next/dynamic: lazy-load a component as a separate chunk.
import dynamic from "next/dynamic";
// useSearchParams: read ?view=... from the URL.
import { useSearchParams } from "next/navigation";
// useFixtures: SWR polling hook for the fixture list.
import { useFixtures } from "@/lib/hooks";
import { FixtureRow } from "@/components/match/FixtureRow";
import { Rule } from "@/components/ui/Rule";
// useTheme: the app's own theme context (gives theme.three.glow colour for the 3D ball).
import { useTheme } from "@/lib/theme";
import type { Fixture } from "@/lib/txline";

// MiniBall is a three.js (React Three Fiber) scene. ssr:false = never render on the server because
// WebGL/window do not exist there; it loads only in the browser.
const MiniBall = dynamic(() => import("@/components/three/MiniBall"), { ssr: false });

// The three possible views as a string-literal union.
type View = "live" | "upcoming" | "finished";

// VIEW_META: per-view heading + empty-state text, keyed by the View type (Record<View, ...> forces
// all three keys to exist).
const VIEW_META: Record<View, { title: string; empty: string }> = {
  live: { title: "Live now", empty: "No matches in play right now." },
  upcoming: { title: "Upcoming", empty: "No upcoming matches scheduled." },
  finished: { title: "Full time", empty: "No finished matches yet today." },
};

// LiveTicker = a continuously scrolling strip of live/finished scores.
/** Borderless scrolling score strip. */
function LiveTicker({ fixtures }: { fixtures: Fixture[] }) {
  // Show only matches that have a score (everything except 'scheduled').
  const items = fixtures.filter((f) => f.status !== "scheduled");
  // Nothing to show -> render nothing.
  if (items.length === 0) return null;
  // Duplicate the list ([...items, ...items]): the CSS `marquee` animation scrolls the strip by
  // -50%, so the 2nd copy slides into place exactly when the 1st leaves = a seamless infinite loop.
  const strip = [...items, ...items];
  return (
    // overflow-hidden clips the moving strip to the container.
    <div className="relative overflow-hidden py-3">
      {/* Left edge fade: an absolute gradient overlay (pointer-events-none so it never */}
      {/* blocks clicks). */}
      <div className="pointer-events-none absolute inset-y-0 left-0 z-10 w-16 bg-gradient-to-r from-background to-transparent" />
      {/* Right edge fade (mirror of the left). */}
      <div className="pointer-events-none absolute inset-y-0 right-0 z-10 w-16 bg-gradient-to-l from-background to-transparent" />
      {/* The moving row: w-max = as wide as its content, `marquee` is the custom CSS */}
      {/* keyframe animation. */}
      <div className="flex w-max marquee items-center gap-10">
        {/* One link per match; index i is needed for the key because every id now appears */}
        {/* TWICE. */}
        {strip.map((f, i) => (
          <Link
            // key: `${f.id}-${i}` = unique even for the duplicated copy.
            key={`${f.id}-${i}`}
            // Each ticker item links to the match detail page.
            href={`/match/${f.id}`}
            className="flex shrink-0 items-center gap-2 font-mono text-xs tabular-nums text-muted transition-colors hover:text-foreground"
          >
            {/* Football emoji (decorative, hidden from screen readers). */}
            <span aria-hidden className="text-[10px]">⚽</span>
            {/* Team codes (ARG, FRA...) and the score; tabular-nums keeps digits equal width */}
            {/* so the strip doesn't jitter. */}
            <span className="font-semibold text-foreground">{f.home.code}</span>
            <span className="text-pitch">{f.homeScore}–{f.awayScore}</span>
            <span className="font-semibold text-foreground">{f.away.code}</span>
            {/* Status chip: FT / HT / or a pulsing dot + the minute. */}
            <span className="text-[10px]">
              {/* Nested ternary: finished -> 'FT', halftime -> 'HT', otherwise (live) show */}
              {/* minute with a pulsing dot. */}
              {/* `live-dot` = pulsing CSS animation class. */}
              {f.status === "finished" ? "FT" : f.status === "halftime" ? "HT" : (
                <span className="inline-flex items-center gap-1 text-pitch">
                  <span className="live-dot h-1 w-1 rounded-full bg-pitch" />{f.minute}&rsquo;
                </span>
              )}
            </span>
          </Link>
        ))}
      </div>
    </div>
  );
}

// Lane = one of the three columns on the main layout (live / upcoming / finished).
/** One of the three parallel lanes — light border for separation, open feel. */
function Lane({
  view,
  fixtures,
  accent,
}: {
  view: View;
  fixtures: Fixture[];
  accent: string;
}) {
  // Look up the title/empty text for this lane.
  const meta = VIEW_META[view];
  return (
    // Lane card: flex column, light border.
    <div className="flex min-w-0 flex-col rounded-2xl border border-border/40 p-3 sm:p-4">
      {/* Header row: title on the left, count on the right. */}
      <div className="mb-1 flex items-baseline justify-between px-1">
        <h2 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.25em] text-muted">
          {/* Only the LIVE lane gets the pulsing dot. */}
          {view === "live" && <span className="live-dot h-1.5 w-1.5 rounded-full bg-pitch" />}
          {/* Lane title (e.g. 'Live now'). */}
          {meta.title}
        </h2>
        {/* Count coloured by the `accent` class prop. */}
        <span className={`font-mono text-xs ${accent}`}>{fixtures.length}</span>
      </div>

      {/* Empty-state vs list ternary. */}
      {/* Friendly empty message per lane. */}
      {/* Scrollable list: max height 600px with a thin divider between rows. */}
      {fixtures.length === 0 ? (
        <p className="px-1 py-10 text-center text-xs text-muted">{meta.empty}</p>
      ) : (
        <div className="max-h-[600px] divide-y divide-border overflow-y-auto">
          {/* One compact FixtureRow per match. */}
          {fixtures.map((f) => (
            <FixtureRow key={f.id} fixture={f} compact />
          ))}
        </div>
      )}

      {/* Footer link opens the full list for this lane: /matches?view=live etc. */}
      <Link
        href={`/matches?view=${view}`}
        className="mt-2 rounded-xl py-2.5 text-center text-xs font-semibold text-muted transition-colors hover:bg-surface hover:text-pitch"
      >
        All {meta.title.toLowerCase()} matches →
      </Link>
    </div>
  );
}

// MatchesContent holds the page logic (kept separate so Suspense can wrap it).
function MatchesContent() {
  // data = { fixtures, live } from SWR; isLoading is true only for the first fetch.
  const { data, isLoading } = useFixtures();
  // Theme colours for the 3D ball.
  const { theme } = useTheme();
  // Current query string.
  const params = useSearchParams();
  // ?view=... as a string; the `as View | null` cast is NOT validated - invalid values are handled
  // by the VIEW_META[view] check below.
  const view = params.get("view") as View | null;
  // Safe default so we never map over undefined.
  const fixtures = data?.fixtures ?? [];

  // Bucket the fixtures once per render (cheap: only a handful of matches).
  const byView: Record<View, Fixture[]> = {
    // Live bucket includes halftime.
    live: fixtures.filter((f) => f.status === "live" || f.status === "halftime"),
    // Upcoming = scheduled.
    upcoming: fixtures.filter((f) => f.status === "scheduled"),
    // Finished. (postponed matches appear in no lane on purpose.)
    finished: fixtures.filter((f) => f.status === "finished"),
  };

  // MODE 1: ?view=... present and valid -> render ONE full-width list.
  /* ---------- dedicated full view (e.g. all live matches) ---------- */
  // Guard: a bogus ?view=xyz is falsy here and falls through to the three-lane layout.
  if (view && VIEW_META[view]) {
    // Pick the bucket for the requested view.
    const list = byView[view];
    // Early return = the whole page for this mode.
    return (
      <div className="mx-auto w-full max-w-4xl px-5 pb-28 pt-24">
        {/* Back link to the lane overview. */}
        <Link href="/matches" className="text-sm text-muted transition-colors hover:text-foreground">
          ← Match Center
        </Link>
        {/* Title and the count of matches. */}
        <h1 className="text-display mt-6 text-4xl font-extrabold sm:text-5xl">
          {VIEW_META[view].title}
          <span className="ml-3 align-middle font-mono text-lg text-muted">{list.length}</span>
        </h1>
        {/* Divider with extra vertical margin (className override). */}
        <Rule className="my-8" />
        {/* First-load message. */}
        {isLoading && <p className="text-muted">Loading fixtures…</p>}
        {/* Empty state only after loading finished (avoids a flash of 'No matches'). */}
        {/* Full-size rows (not compact) with dividers. */}
        {list.length === 0 && !isLoading ? (
          <p className="py-16 text-center text-sm text-muted">{VIEW_META[view].empty}</p>
        ) : (
          <div className="divide-y divide-border">
            {list.map((f) => (
              <FixtureRow key={f.id} fixture={f} />
            ))}
          </div>
        )}
      </div>
    );
  }

  // MODE 2 (default): hero + ticker + three lanes.
  /* ---------- default: three parallel lanes ---------- */
  // Return JSX for the default mode.
  return (
    <div className="mx-auto w-full max-w-7xl px-5 pb-28 pt-24">
      <section className="relative">
        {/* Soft radial glow behind the title (decorative, -z-10 so it sits behind). */}
        <div className="pointer-events-none absolute -inset-x-20 -top-24 h-72 -z-10 bg-[radial-gradient(55%_80%_at_50%_0%,rgba(26,209,122,0.10),transparent_70%)]" />
        <div className="flex items-center justify-between gap-6">
          <div>
            {/* H1 with the gradient word. */}
            <h1 className="text-display text-4xl font-extrabold sm:text-5xl">
              Match <span className="gradient-text">Center</span>
            </h1>
            {/* Subtitle shows whether the feed is real or demo: data.live is true only when */}
            {/* the live TxLINE client is configured. */}
            <p className="mt-3 max-w-md text-sm text-muted sm:text-base">
              Every score, every odds move, straight from the TxLINE feed —{" "}
              {data?.live ? "live data" : "demo feed"}.
            </p>
          </div>
          {/* The 3D football; click kicks it (handled inside MiniBall). title attribute = */}
          {/* tooltip. */}
          <div className="h-36 w-36 shrink-0 cursor-pointer sm:h-44 sm:w-44" title="Click to kick">
            {/* glow colour comes from the active theme. */}
            <MiniBall glow={theme.three.glow} />
          </div>
        </div>
      </section>

      {/* Scrolling score ticker under the hero. */}
      <LiveTicker fixtures={fixtures} />
      {/* Divider. */}
      <Rule className="my-6" />

      {/* Loading text for the first fetch. */}
      {isLoading && <p className="text-muted">Loading fixtures…</p>}

      {/* Responsive grid: 1 column on mobile, 3 on large screens. */}
      <div className="grid gap-4 lg:grid-cols-3">
        {/* Each Lane gets its bucket and an accent colour (green live, accent upcoming, */}
        {/* muted finished). */}
        <Lane view="live" fixtures={byView.live} accent="text-pitch" />
        <Lane view="upcoming" fixtures={byView.upcoming} accent="text-accent" />
        <Lane view="finished" fixtures={byView.finished} accent="text-muted" />
      </div>
    </div>
  );
}

// Default export: the route component.
export default function MatchesPage() {
  return (
    // Suspense fallback is shown while the search-params part resolves.
    <Suspense fallback={<p className="mx-auto max-w-4xl px-5 pt-28 text-muted">Loading…</p>}>
      <MatchesContent />
    </Suspense>
  );
}
