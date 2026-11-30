// =====================================================================================
// FILE: src/components/layout/Header.tsx  -  THE FIXED TOP NAVBAR (rendered once in app/layout.tsx,
// so it appears on every page)
// =====================================================================================
// KEYWORDS: usePathname (active link highlight), useFixtures(10_000) (SWR poll -> live-match
// badge), useTheme().cycle (theme switcher), WalletMultiButton (Solana wallet adapter UI), cn()
// conditional classes, position:fixed + backdrop-blur (glass effect).
// 'use client': uses hooks (usePathname, context, SWR).
"use client";

// next/link for client-side navigation.
import Link from "next/link";
// usePathname: current URL path, re-evaluated on navigation (client-only hook).
import { usePathname } from "next/navigation";
// cn: className combiner (clsx + tailwind-merge).
import { cn } from "@/lib/utils";
// useTheme: reads the theme context (current theme + cycle()).
import { useTheme } from "@/lib/theme";
// useFixtures: SWR polling hook; here used only to COUNT live matches.
import { useFixtures } from "@/lib/hooks";
// WalletMultiButton: ready-made 'Select Wallet / Connect / Disconnect' button from the Solana
// wallet-adapter UI package; works because WalletProvider wraps the app in layout.tsx.
import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";

// NAV: route table (href + label). WHY data + map (cross-Q)?  A: adding a page = one line, markup
// written once.
const NAV = [
  { href: "/matches", label: "Live" },
  { href: "/predict", label: "Predict" },
  { href: "/leaderboard", label: "Leaderboard" },
];

// Header component (named export, imported by layout.tsx).
export function Header() {
  // Current path, e.g. '/matches'.
  const pathname = usePathname();
  // theme = active theme object; cycle() switches to the next theme (night -> turf -> royal).
  const { theme, cycle } = useTheme();
  // Poll fixtures every 10 000 ms (numeric separator for readability) - slower than the 5 s default
  // because only a count is needed.
  const { data } = useFixtures(10_000);
  // liveCount: how many matches are live or at half-time; `?? 0` when data hasn't loaded yet.
  const liveCount =
    data?.fixtures.filter((f) => f.status === "live" || f.status === "halftime").length ?? 0;

  return (
    // <header> is position:fixed at the top (inset-x-0), above content (z-40), with a translucent
    // blurred background (backdrop-blur) = glass look.
    <header className="fixed top-0 inset-x-0 z-40 border-b border-white/5 bg-background/50 backdrop-blur-xl">
      {/* Centred inner row, 56px tall (h-14), items vertically centred. */}
      <div className="max-w-6xl mx-auto px-4 h-14 flex items-center gap-6">
        {/* Logo link back to '/'. */}
        <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight">
          {/* Pulsing live dot: an outer animated ring + a solid inner dot. */}
          <span className="relative flex h-2.5 w-2.5">
            <span className="live-dot absolute inline-flex h-full w-full rounded-full bg-pitch" />
            <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-pitch" />
          </span>
          {/* Wordmark: 'Match' + green 'Pulse'. */}
          <span>
            Match<span className="text-pitch">Pulse</span>
          </span>
        </Link>

        {/* Navigation links. */}
        <nav className="flex items-center gap-1 text-sm">
          {/* map over NAV; the body uses a block so we can compute `active` first. */}
          {NAV.map((item) => {
            // Active when the current path starts with this link's href (so /match/123 would not
            // match, but /matches/... would).
            const active = pathname.startsWith(item.href);
            return (
              // Each nav link.
              <Link
                // key = href (stable and unique).
                key={item.href}
                href={item.href}
                // cn(base, active ? highlighted : muted-with-hover): picks the pill style by active
                // state.
                className={cn(
                  "relative px-3 py-1.5 rounded-full transition-colors",
                  active
                    ? "bg-surface-2 text-foreground"
                    : "text-muted hover:text-foreground hover:bg-surface",
                )}
              >
                {/* Link label. */}
                {item.label}
                {/* Only the 'Live' link shows a red/green count badge, and only when at */}
                {/* least one match is live. `&&` short-circuits to render nothing otherwise. */}
                {item.label === "Live" && liveCount > 0 && (
                  <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-pitch px-1 font-mono text-[10px] font-bold text-background">
                    {liveCount}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        {/* Right-hand group (ml-auto pushes it to the far right). */}
        <div className="ml-auto flex items-center gap-4">
          {/* Wallet button, restyled via the style prop to match the pill design. */}
          <WalletMultiButton style={{ height: "32px", fontSize: "12px", borderRadius: "9999px", background: "rgba(255, 255, 255, 0.1)", padding: "0 16px" }} />
          {/* Theme switch button. */}
          <button
            // onClick={cycle}: passes the function itself (no arrow needed - cycle takes no args).
            onClick={cycle}
            // Tooltip showing the current theme and what clicking does.
            title={`Theme: ${theme.label} — click to switch`}
            className="inline-flex items-center gap-1.5 rounded-full border border-border px-2.5 py-1 text-xs text-muted transition-colors hover:border-pitch/40 hover:text-foreground"
          >
            {/* Theme emoji icon. */}
            <span>{theme.icon}</span>
            {/* Theme name, hidden on very small screens (hidden sm:inline). */}
            <span className="hidden sm:inline">{theme.label}</span>
          </button>
          {/* Static 'TxLINE feed' chip (visible from md and up) - purely decorative */}
          {/* branding, not a live connection indicator. */}
          <span className="hidden md:inline-flex items-center gap-1.5 rounded-full border border-border px-2.5 py-1 text-xs text-muted">
            <span className="h-1.5 w-1.5 rounded-full bg-sol-teal" />
            TxLINE feed
          </span>
        </div>
      </div>
    </header>
  );
}
