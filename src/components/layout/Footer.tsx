// =====================================================================================
// FILE: src/components/layout/Footer.tsx  -  SITE FOOTER (rendered once in app/layout.tsx under
// <main>)
// =====================================================================================
// KEYWORDS: Server Component (no 'use client', no hooks), static JSX, responsive flex (column on
// mobile, row from sm:), attribution links with rel="noreferrer".
import Link from "next/link";

// Footer is a pure presentational Server Component: no state, so it ships no client JS of its own.
export function Footer() {
  return (
    // <footer> landmark element with a top border.
    <footer className="relative border-t border-border/50">
      {/* Responsive row: stacked & centred on phones, side-by-side from sm: up. */}
      <div className="mx-auto flex max-w-6xl flex-col items-center gap-6 px-6 py-10 sm:flex-row sm:justify-between">
        {/* Brand mark (dot + wordmark). */}
        <div className="flex items-center gap-2 font-semibold tracking-tight">
          <span className="h-2 w-2 rounded-full bg-pitch" />
          Match<span className="-ml-2 text-pitch">Pulse</span>
        </div>

        {/* Footer navigation duplicating the header links. */}
        <nav className="flex items-center gap-5 text-sm text-muted">
          {/* next/link to /matches. */}
          <Link href="/matches" className="transition-colors hover:text-foreground">Live</Link>
          <Link href="/predict" className="transition-colors hover:text-foreground">Predict</Link>
          <Link href="/leaderboard" className="transition-colors hover:text-foreground">Leaderboard</Link>
        </nav>

        {/* Credits block. */}
        <div className="text-center text-xs text-muted sm:text-right">
          {/* Hackathon attribution line. */}
          <div>Built for the TxODDS × Solana World Cup Hackathon</div>
          {/* Data and asset credits. */}
          <div className="mt-1">
            Data by TxLINE · Anchored on Solana · Footage:{" "}
            {/* External link: target=_blank opens a new tab; rel=noreferrer (also implies */}
            {/* noopener) stops the new page from accessing window.opener. */}
            <a href="https://www.pexels.com" target="_blank" rel="noreferrer" className="hover:text-foreground">
              Pexels
            </a>{" "}
            · Trophy art:{" "}
            {/* Second credit link (Vecteezy, trophy art). */}
            <a href="https://www.vecteezy.com" target="_blank" rel="noreferrer" className="hover:text-foreground">
              Vecteezy
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
}
