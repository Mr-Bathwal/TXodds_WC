// =====================================================================================
// FILE: src/app/layout.tsx  -  THE ROOT LAYOUT: wraps EVERY page (App Router)
// =====================================================================================
// KEYWORDS: Server Component (no 'use client'), export const metadata (SEO / OpenGraph), export
// const viewport, next/font/google (self-hosted fonts exposed as CSS variables), provider nesting
// (Wallet -> Theme -> Cursor/Background/SmoothScroll), {children} slot, next/dynamic code-
// splitting.
// PROVIDER ORDER (outer -> inner): WalletProvider (Solana wallet context) > ThemeProvider (theme
// context) > CustomCursor + GlobalBackground (3D) + SmoothScroll > Header + <main>{children}</main>
// + Footer.
// CROSS-Q: WHY is this a Server Component?  A: it only composes providers and static markup;
// metadata can only be exported from a Server Component. WHY providers here?  A: the layout
// persists across route changes, so wallet/theme state is not reset on navigation.
// Types for the metadata/viewport exports (type-only imports are erased at build time).
import type { Metadata, Viewport } from "next";
// next/font/google: downloads the fonts at BUILD time and self-hosts them (no runtime request to
// Google, no layout shift). Each call returns an object with a CSS-variable class name.
import { Geist, Geist_Mono, Sora } from "next/font/google";
// next/dynamic: lazy-loads a component into its own JS chunk.
import dynamic from "next/dynamic";
// Global stylesheet (Tailwind + theme CSS variables + custom classes like .marquee, .live-dot).
import "./globals.css";
// Header/Footer: the persistent chrome around every page.
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
// SmoothScroll (Lenis) and CustomCursor are client-side providers/effects.
import { SmoothScroll } from "@/components/providers/SmoothScroll";
import { CustomCursor } from "@/components/providers/CustomCursor";
// ThemeProvider: React context holding the active colour theme.
import { ThemeProvider } from "@/lib/theme";
// WalletProvider: Solana wallet-adapter context (needed by WalletMultiButton and the predict flow).
import { WalletProvider } from "@/components/providers/WalletProvider";

// GlobalBackground = the fixed 3D (three.js) background. dynamic() splits it into its own chunk so
// heavy three.js code is not part of the main bundle.
const GlobalBackground = dynamic(() => import("@/components/three/GlobalBackground"));

// Geist Sans -> exposes CSS variable --font-geist-sans (used by Tailwind's font-sans).
const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
// Geist Mono -> --font-geist-mono (numbers/addresses).
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });
// Sora (weights 600/700/800) -> --font-display, used for big headings (.text-display).
const sora = Sora({ variable: "--font-display", subsets: ["latin"], weight: ["600", "700", "800"] });

// metadata: Next turns this object into <title>, <meta name=description>, OpenGraph tags, etc.
// (only allowed in Server Components).
export const metadata: Metadata = {
  title: "MatchPulse — Provably-fair World Cup, on Solana",
  description:
    "Live World Cup 2026 scores, odds and momentum powered by TxLINE, with predictions timestamped on Solana. Provably fair. Verifiable on-chain.",
  // applicationName / manifest: PWA-style metadata (the manifest file lives in /public).
  applicationName: "MatchPulse",
  manifest: "/manifest.webmanifest",
  // appleWebApp: how it looks when added to an iPhone home screen.
  appleWebApp: { capable: true, title: "MatchPulse", statusBarStyle: "black-translucent" },
  // openGraph: the link-preview card (Twitter/Slack/WhatsApp).
  openGraph: {
    title: "MatchPulse — Provably-fair World Cup, on Solana",
    description:
      "Live TxLINE match data + predictions you commit to Solana before kickoff. No cheating, provably fair.",
    type: "website",
  },
};

// viewport: Next 14+ keeps viewport/themeColor in a separate export (not inside metadata).
export const viewport: Viewport = {
  // themeColor: colour of the browser UI bar on mobile (matches the dark background).
  themeColor: "#04060a",
  width: "device-width",
  initialScale: 1,
  // maximumScale: 1 disables pinch-zoom - trade-off: nicer app feel but worse accessibility.
  maximumScale: 1,
};

// RootLayout receives `children` = the active page (or nested layout). Readonly<...> just marks the
// props as immutable in the type.
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  // A root layout MUST render <html> and <body> itself.
  return (
    // <html lang='en'> sets the document language (accessibility/SEO).
    <html
      lang="en"
      // The three font CSS-variable classes are attached on <html> so every descendant can use
      // them; h-full + antialiased = full height and smoother text.
      className={`${geistSans.variable} ${geistMono.variable} ${sora.variable} h-full antialiased`}
      // suppressHydrationWarning: tells React not to warn about attribute differences on <html>
      // between server and client (e.g. data-theme set client-side, or browser extensions editing
      // <html>). Applies to this element only.
      suppressHydrationWarning
    >
      {/* <body>: flex column so the footer sits at the bottom (min-h-full + flex-1 on */}
      {/* <main>). */}
      <body className="min-h-full flex flex-col bg-background text-foreground">
        {/* Outermost provider: Solana wallet context. */}
        <WalletProvider>
          {/* Theme context (reads/writes localStorage and <html data-theme>). */}
          <ThemeProvider>
            {/* Custom glowing cursor (desktop pointers only). */}
            <CustomCursor />
            {/* Fixed 3D background rendered behind everything. */}
            <GlobalBackground />
            {/* Lenis inertial smooth scroll around the page content. */}
            <SmoothScroll>
              {/* Fixed navbar. */}
              <Header />
              {/* {children} = the page for the current route. */}
              <main className="flex-1 w-full">{children}</main>
              {/* Footer. */}
              <Footer />
            </SmoothScroll>
          </ThemeProvider>
        </WalletProvider>
      </body>
    </html>
  );
}
