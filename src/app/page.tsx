// =====================================================================================
// FILE: src/app/page.tsx  -  THE LANDING PAGE ("/")  : hero video + flag marquee + 3 feature rows +
// video strip + 3-step flow + final CTA
// =====================================================================================
// KEYWORDS: static marketing page (no data fetching), <Reveal> scroll-in animation wrapper (framer-
// motion 'motion/react'), CSS marquee (duplicated array), full-viewport hero (100svh), <video
// autoPlay muted loop playsInline> background, array.map() to render repeated blocks, alternating
// layout (i % 2).
// CROSS-Q: WHY 'use client' on a page with no hooks?  A: it is not strictly required - Reveal is
// already its own client component, so this could be a Server Component; the directive just makes
// the whole page client-rendered. WHY a video background instead of an image?  A: visual impact;
// muted + playsInline makes browsers allow autoplay.
// 'use client' (see the CROSS-Q above).
"use client";

// next/link: client-side navigation (no full page reload) for the call-to-action buttons.
import Link from "next/link";
// Reveal: wrapper that fades/slides its children in when they scroll into view.
import { Reveal } from "@/components/landing/Reveal";
// Flag: renders an SVG country flag from flagcdn.
import { Flag } from "@/components/match/Flag";

// TEAMS: the 16 flags shown in the marquee. `iso` = flagcdn code ('gb-eng' = England), `code` =
// 3-letter label.
const TEAMS: { iso: string; code: string }[] = [
  { iso: "ar", code: "ARG" }, { iso: "br", code: "BRA" }, { iso: "fr", code: "FRA" },
  { iso: "es", code: "ESP" }, { iso: "gb-eng", code: "ENG" }, { iso: "pt", code: "POR" },
  { iso: "nl", code: "NED" }, { iso: "de", code: "GER" }, { iso: "us", code: "USA" },
  { iso: "mx", code: "MEX" }, { iso: "hr", code: "CRO" }, { iso: "ma", code: "MAR" },
  { iso: "jp", code: "JPN" }, { iso: "be", code: "BEL" }, { iso: "uy", code: "URU" },
  { iso: "co", code: "COL" },
];

// The landing page component (default export = what Next renders at '/').
export default function Landing() {
  // Return one big JSX tree made of stacked <section>s.
  return (
    // relative = positioning context for absolutely-positioned children.
    <div className="relative">
      {/* ================= HERO — video + 3D football ================= */}
      {/* HERO: full viewport height (100svh = small-viewport height, so it isn't cut by */}
      {/* mobile browser bars), content centred, overflow hidden to clip the video. */}
      <section className="relative flex h-[100svh] min-h-[660px] items-center justify-center overflow-hidden">
        {/* layer 1: real stadium footage */}
        {/* Background <video>: the attributes below are the standard recipe for a silent */}
        {/* looping background. */}
        <video
          // `.video-bg` = custom CSS class in globals.css (absolute, cover, behind everything).
          className="video-bg"
          // Video file from /public/videos (stadium at night).
          src="/videos/stadium-night.mp4"
          // autoPlay + muted: browsers only autoplay MUTED video.
          autoPlay
          muted
          // loop: restarts forever.
          loop
          // playsInline: iOS Safari would otherwise open fullscreen.
          playsInline
        />
        {/* `.video-veil` = dark gradient overlay for text contrast. */}
        <div className="video-veil" />

        {/* type — centered over the stadium, clean and open */}
        {/* Hero text block: pointer-events-none lets mouse events pass through to the */}
        {/* video/3D layers; z-10 keeps it above. */}
        <div className="pointer-events-none relative z-10 mx-auto w-full max-w-4xl px-6 text-center">
          {/* Inner wrapper (re-enables pointer events only on the buttons below). */}
          <div>
            {/* Small pill badge (the `reveal` class = CSS entrance animation). */}
            <div className="reveal mb-6 inline-flex items-center gap-2 rounded-full border border-white/10 bg-black/30 px-4 py-1.5 text-xs text-ice backdrop-blur">
              {/* Tiny teal dot. */}
              <span className="h-1.5 w-1.5 rounded-full bg-sol-teal" />
              Powered by TxLINE · Verified on Solana
            </div>
            {/* H1 headline: first line gradient-coloured, line break, second line plain. */}
            <h1 className="text-display text-5xl font-extrabold sm:text-7xl lg:text-8xl">
              <span className="gradient-text">The beautiful game,</span>
              {/* <br /> forces the line break. */}
              <br />
              provably fair.
            </h1>
            {/* Sub-headline: the product pitch. */}
            <p className="reveal mx-auto mt-6 max-w-xl text-base text-foreground/80 sm:text-lg">
              Live World Cup data straight from the pitch. Predictions locked on Solana before
              kickoff — hashed, timestamped, and impossible to cheat.
            </p>
            {/* CTA button row; pointer-events-auto turns clicks back on for the buttons. */}
            <div className="reveal pointer-events-auto mt-9 flex flex-wrap items-center justify-center gap-3">
              {/* Primary CTA -> /matches. */}
              <Link
                // href = destination route.
                href="/matches"
                className="rounded-full bg-pitch px-7 py-3.5 text-sm font-semibold text-background transition-transform hover:scale-105"
              >
                Watch live matches
              </Link>
              {/* Secondary CTA -> /predict. */}
              <Link
                href="/predict"
                className="rounded-full border border-white/15 bg-black/30 px-7 py-3.5 text-sm font-semibold backdrop-blur transition-colors hover:bg-white/10"
              >
                Make a prediction →
              </Link>
            </div>
          </div>
        </div>

        {/* 'scroll to explore' hint pinned to the bottom centre of the hero. */}
        <div className="absolute bottom-7 left-1/2 z-10 -translate-x-1/2 text-xs text-muted">
          {/* float-y = CSS keyframe bobbing animation. */}
          <span className="float-y inline-block">scroll to explore ↓</span>
        </div>
      </section>

      {/* FLAGS MARQUEE strip below the hero. */}
      {/* ================= FLAGS MARQUEE ================= */}
      {/* Bordered strip with blur-glass background. */}
      <div className="relative border-y border-border/50 bg-surface/30 py-4 backdrop-blur-sm">
        {/* Moving row: w-max + the `marquee` CSS animation (scrolls by -50%). */}
        <div className="flex w-max marquee items-center gap-10">
          {/* Duplicate the array ([...TEAMS, ...TEAMS]) so the loop is seamless; index used */}
          {/* as key is fine because the list is static and never reorders. */}
          {[...TEAMS, ...TEAMS].map((t, i) => (
            <Flag key={i} iso={t.iso} code={t.code} className="h-6 w-9 opacity-75" />
          ))}
        </div>
      </div>

      {/* ================= EDITORIAL FEATURES — open rows ================= */}
      {/* FEATURES: three editorial rows. space-y-24 = big vertical rhythm. */}
      <section className="mx-auto max-w-6xl space-y-24 px-6 py-24">
        {/* An inline array of three feature objects, mapped to JSX. WHY inline data + .map */}
        {/* (cross-Q)?  A: same layout three times - data in one place, markup written once. */}
        {[
          // Each object: k = big number, tag = small label, title/body = copy, accent = Tailwind
          // text colour class.
          {
            k: "01",
            tag: "Live data",
            title: "Straight from the pitch",
            body: "Scores, 1X2 odds and momentum for every match, streamed from TxODDS' TxLINE feed as the primary input. Sub-100ms when it matters most.",
            accent: "text-pitch",
          },
          {
            k: "02",
            tag: "Provably fair",
            title: "Locked before kickoff",
            body: "Your pick is hashed, signed and anchored on Solana the moment you commit. Timestamped, immutable, impossible to back-date. That's the whole game.",
            accent: "text-sol-teal",
          },
          {
            k: "03",
            tag: "Trustless",
            title: "Verify anything, trust no one",
            body: "Every result carries a Merkle-root anchor published to Solana. One tap opens the explorer — audit the data yourself, no permission needed.",
            accent: "text-ice",
          },
        ].map((f, i) => (
          <Reveal key={f.k}>
            {/* Row container: flex; every second row (i % 2) gets md:flex-row-reverse so the */}
            {/* big number alternates left/right. */}
            <div
              // Template literal className: the `${i % 2 ? ... : ''}` part flips the row on odd
              // indexes.
              className={`group flex flex-col gap-6 md:flex-row md:items-end md:gap-14 ${i % 2 ? "md:flex-row-reverse" : ""}`}
            >
              {/* Giant faint number; group-hover (the row has class `group`) makes it */}
              {/* brighter on hover. */}
              <div className="text-display text-7xl font-extrabold text-muted/15 transition-all duration-500 group-hover:scale-110 group-hover:text-pitch/40 group-hover:drop-shadow-[0_0_30px_rgba(26,209,122,0.35)] sm:text-8xl">
                {f.k}
              </div>
              {/* Text column. */}
              <div className="max-w-xl">
                {/* Small uppercase tag in the row's accent colour. */}
                <div className={`text-xs font-semibold uppercase tracking-[0.25em] ${f.accent}`}>
                  {f.tag}
                </div>
                {/* Row title. */}
                <h3 className="text-display mt-3 text-3xl font-bold sm:text-4xl">{f.title}</h3>
                {/* Row paragraph. */}
                <p className="mt-4 text-base leading-relaxed text-muted">{f.body}</p>
              </div>
            </div>
          </Reveal>
        ))}
      </section>

      {/* ================= VIDEO STRIP — the kick ================= */}
      {/* VIDEO STRIP: rounded video card with overlaid copy. */}
      <section className="relative overflow-hidden py-8">
        {/* Reveal animates the whole card in on scroll. */}
        <Reveal>
          {/* Card: fixed responsive height, rounded corners, overflow hidden. */}
          <div className="relative mx-auto h-[46svh] min-h-[320px] max-w-6xl overflow-hidden rounded-[2rem]">
            {/* Second looping silent video (ball kick), same attribute recipe as the hero. */}
            <video
              className="absolute inset-0 h-full w-full object-cover"
              src="/videos/ball-kick.mp4"
              autoPlay
              muted
              loop
              playsInline
            />
            {/* Left-to-right dark gradient so the text on the left stays readable. */}
            <div className="absolute inset-0 bg-gradient-to-r from-background/85 via-background/30 to-transparent" />
            {/* Overlay layer that vertically centres the copy. */}
            <div className="absolute inset-0 flex items-center px-8 sm:px-14">
              {/* Copy column. */}
              <div className="max-w-md">
                {/* Small label. */}
                <div className="text-xs font-semibold uppercase tracking-[0.25em] text-accent">
                  Compete
                </div>
                {/* Heading. */}
                <h3 className="text-display mt-3 text-3xl font-bold sm:text-4xl">
                  Bold calls, bigger points.
                </h3>
                {/* Description of the scoring system: odds-weighted scoring, streaks, */}
                {/* accuracy, global leaderboard. */}
                <p className="mt-3 text-sm leading-relaxed text-foreground/75">
                  Odds-weighted scoring rewards courage — call the upset and bank the multiplier.
                  Streaks, accuracy, and a global leaderboard where every point is backed by proof.
                </p>
                {/* Link to the leaderboard route. */}
                <Link
                  href="/leaderboard"
                  className="mt-5 inline-block text-sm font-semibold text-pitch hover:underline"
                >
                  See the leaderboard →
                </Link>
              </div>
            </div>
          </div>
        </Reveal>
      </section>

      {/* ================= HOW IT WORKS — open flow ================= */}
      {/* HOW IT WORKS: three numbered steps joined by a vertical line. */}
      <section className="mx-auto max-w-4xl px-6 py-24">
        {/* Reveal wraps the heading. */}
        <Reveal>
          {/* Section heading with a gradient word. */}
          <h2 className="text-display mb-14 text-center text-3xl font-bold sm:text-5xl">
            Three touches to <span className="gradient-text">glory</span>
          </h2>
        </Reveal>
        {/* Steps container (relative so the vertical line can be absolutely positioned). */}
        <div className="relative space-y-14">
          {/* The vertical connector line (absolute, 1px wide, gradient). */}
          <div className="absolute bottom-4 left-[1.05rem] top-4 w-px bg-gradient-to-b from-pitch/60 via-sol-purple/40 to-transparent sm:left-1/2" />
          {/* Three step objects mapped to JSX; `delay={i * 0.08}` staggers each step's */}
          {/* reveal animation. */}
          {[
            { step: "1", title: "Pick a match", body: "Browse live and upcoming fixtures with real-time TxLINE odds." },
            { step: "2", title: "Lock it on-chain", body: "Choose your outcome — we anchor its hash on Solana instantly. No wallet, no gas." },
            { step: "3", title: "Auto-settle & climb", body: "Verified results grade your pick the moment the whistle blows." },
          ].map((s, i) => (
            <Reveal key={s.step} delay={i * 0.08}>
              {/* Step row: half width on larger screens; odd steps are pushed right (sm:ml- */}
              {/* auto) for a zig-zag timeline. */}
              <div className={`relative flex items-start gap-6 sm:w-1/2 ${i % 2 ? "sm:ml-auto sm:pl-10" : "sm:pr-10 sm:text-right sm:[&>div:last-child]:items-end"}`}>
                {/* Numbered circle badge sitting on the vertical line. */}
                <div className="z-10 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-pitch font-mono text-sm font-bold text-background sm:absolute sm:left-1/2 sm:hidden">
                  {s.step}
                </div>
                {/* Step text column. */}
                <div className="flex flex-col">
                  {/* Step title. */}
                  <h3 className="text-display text-xl font-bold">{s.title}</h3>
                  {/* Step description. */}
                  <p className="mt-2 max-w-sm text-sm text-muted">{s.body}</p>
                </div>
              </div>
            </Reveal>
          ))}
        </div>
      </section>

      {/* ================= FINAL CTA ================= */}
      {/* FINAL CTA section. */}
      <section className="relative px-6 pb-32 pt-8 text-center">
        {/* Reveal animates it in. */}
        <Reveal>
          {/* Closing headline (coloured word 'Prove it.'). */}
          <h2 className="text-display mx-auto max-w-3xl text-4xl font-extrabold sm:text-6xl">
            Call it. <span className="text-pitch">Prove it.</span> Own it.
          </h2>
          {/* Closing paragraph. */}
          <p className="mx-auto mt-5 max-w-lg text-muted">
            The World Cup only comes around every four years. Make your calls count — and make
            them provable.
          </p>
          {/* Last CTA button -> /predict (the gradient comes from the `.sol-gradient` */}
          {/* class). */}
          <Link
            href="/predict"
            className="sol-gradient mt-9 inline-block rounded-full px-9 py-4 text-sm font-semibold text-background transition-transform hover:scale-105"
          >
            Start predicting
          </Link>
        </Reveal>
      </section>

    </div>
  );
}
