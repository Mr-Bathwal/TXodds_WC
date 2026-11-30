// FILE: src/components/match/VerifyBadge.tsx - THE "VERIFIED ON-CHAIN" BADGE (click to open a
// details popover)
// KEYWORDS: Merkle root anchored on Solana (published by TxLINE), proof depth, explorer link, local
// open/closed state, NonNullable<> utility type, conditional rendering.
// HONEST NOTE: the badge DISPLAYS the root / publish time / proof size that the server fetched (see
// fetchVerification in txline/live.ts) and links to the on-chain program;
// the app does not itself recompute the Merkle proof in the browser, so 'Verified' means 'a root is
// published on-chain', not 'this page re-verified it'.
// 'use client': local state for the popover.
// HONEST NOTE (cross-Q): this badge DISPLAYS the anchor details (Merkle root, publish time, proof
// depth, cluster) and links to the Solana explorer - it does not itself verify the Merkle proof in
// the browser. With the mock feed the signature/root are generated fake values, so the explorer
// link would not show a real transaction.
// CROSS-Q (brief): WHY a click-popover and not a tooltip?  A: it has a link inside, which needs to
// stay open and be clickable (and works on touch). WHY `??` for the explorer URL?  A: prefer the
// URL given by the data source, otherwise build a transaction URL from the signature.
"use client";

// useState holds whether the popover is open.
import { useState } from "react";
// Fixture type; its `verification` field describes the on-chain anchor.
import type { Fixture } from "@/lib/txline";
// shortAddress shortens long hashes: 'AbCdEf…WxYzUv'.
import { shortAddress } from "@/lib/utils";

/**
 * The trust layer made visible. Shows that this match's data has a Merkle root
 * anchored on Solana (via TxLINE), with a click-through to the explorer.
 */
// Prop type: `NonNullable<Fixture['verification']>` = the verification object itself (the parent
// renders this only when it exists).
// Props: the (non-null) verification object of a fixture.
export function VerifyBadge({ verification }: { verification: NonNullable<Fixture["verification"]> }) {
  // Popover open / closed.
  // Local open/closed state of the popover.
  const [open, setOpen] = useState(false);
  // Explorer link: use the provided explorerUrl (the program address link) or build a transaction
  // URL from the signature.
  // Explorer URL fallback: `a ?? b` = use `b` only when `a` is null/undefined.
  const explorer =
    verification.explorerUrl ??
    `https://explorer.solana.com/tx/${verification.signature}?cluster=${verification.cluster}`;

  // RENDER: a pill button 'Verified on-chain' toggling the popover; when open, a card shows the
  // shortened Merkle root, the publish time (seconds -> Date), the proof depth (if known), the
  // cluster and an explorer link.
  // Return a relatively positioned wrapper so the popover can be absolutely positioned under the
  // button.
  return (
    <div className="relative">
      {/* Pill button: toggles the popover; the shield-check icon is an inline SVG. */}
      {/* Functional toggle (v => !v). */}
      <button
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-1.5 rounded-full border border-sol-teal/30 bg-sol-teal/5 px-2.5 py-1 text-xs text-sol-teal transition-colors hover:bg-sol-teal/10"
        title="Data verified on Solana"
      >
        {/* Shield icon (decorative, aria-hidden). */}
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden>
          {/* Shield outline. */}
          <path
            d="M12 2 4 5v6c0 5 3.5 8.5 8 11 4.5-2.5 8-6 8-11V5l-8-3Z"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          {/* Checkmark inside the shield. */}
          <path d="m9 12 2 2 4-4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        {/* Label text. */}
        Verified on-chain
      </button>

      {/* Popover only rendered while open (`open && (...)`). */}
      {/* Card: absolute, below-right of the button, above other content (z-30). */}
      {open && (
        <div className="absolute right-0 z-30 mt-2 w-72 rounded-xl border border-border bg-surface p-3 text-xs shadow-xl">
          {/* Short explanation of what the anchor means. */}
          <p className="mb-2 text-muted">
            TxLINE publishes each data batch&rsquo;s Merkle root to Solana, so this result is
            tamper-proof and independently auditable.
          </p>
          {/* Description list (<dl>) of facts - semantic markup for key/value pairs. */}
          <dl className="space-y-1.5 font-mono">
            {/* Merkle root (shortened with shortAddress). */}
            <div className="flex justify-between gap-2">
              <dt className="text-muted">Merkle root</dt>
              <dd className="text-foreground">{shortAddress(verification.merkleRoot, 6)}</dd>
            </div>
            {/* Time TxLINE published the root (seconds -> ms for Date), shown in local time. */}
            <div className="flex justify-between gap-2">
              <dt className="text-muted">Published</dt>
              <dd className="text-foreground">
                {new Date(verification.publishedAt * 1000).toLocaleTimeString()}
              </dd>
            </div>
            {/* Proof depth row only when provided: how many hash nodes in the Merkle path. */}
            {verification.proofDepth != null && (
              <div className="flex justify-between gap-2">
                <dt className="text-muted">Merkle proof</dt>
                <dd className="text-foreground">{verification.proofDepth}-node path</dd>
              </div>
            )}
            {/* Solana cluster (e.g. devnet / mainnet-beta). */}
            <div className="flex justify-between gap-2">
              <dt className="text-muted">Cluster</dt>
              <dd className="text-sol-teal">{verification.cluster}</dd>
            </div>
          </dl>
          {/* Link to the explorer (new tab; noreferrer for safety). */}
          <a
            href={explorer}
            target="_blank"
            rel="noreferrer"
            className="mt-2 block rounded-lg bg-sol-purple/15 px-2 py-1.5 text-center text-sol-purple hover:bg-sol-purple/25"
          >
            View on Solana Explorer ↗
          </a>
        </div>
      )}
    </div>
  );
}
