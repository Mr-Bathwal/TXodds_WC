// =====================================================================================
// FILE: src/components/predict/IdentityBar.tsx  -  THE PLAYER HEADER on /predict: avatar + editable
// display name + short wallet-style key + points + stat band
// =====================================================================================
// KEYWORDS: local ed25519 identity (getIdentity from lib/solana/identity.ts, stored in localStorage
// - NOT a connected wallet), deterministic gradient avatar from the public key, inline-editable
// text (edit mode toggled with state, commit on blur/Enter), shortAddress, derived stats passed in
// as props.
// CROSS-Q: WHY an effect to load the identity?  A: it reads localStorage, which doesn't exist on
// the server render. WHY a generated gradient instead of an image?  A: no upload/storage needed and
// it is stable per key.
// 'use client': state, effects, localStorage.
"use client";

import { useEffect, useState } from "react";
// Identity helpers: getIdentity (create-or-load the ed25519 keypair), get/setDisplayName (stored
// nickname).
import { getIdentity, getDisplayName, setDisplayName } from "@/lib/solana/identity";
// shortAddress: 'AbCd…WxYz' form of a long key.
import { shortAddress } from "@/lib/utils";
// UserStats type: points, accuracy, streak, won, settled...
import type { UserStats } from "@/lib/predictions";

// avatarGradient: turn the public key into a stable colour pair.
/** Deterministic gradient avatar from a public key. */
function avatarGradient(pubkey: string): string {
  // Sum of the character codes mod 360 = a repeatable hue (0-359) for this key.
  const hue = pubkey.split("").reduce((a, c) => a + c.charCodeAt(0), 0) % 360;
  // Two-colour 135deg gradient: the hue and the hue + 60 degrees (hsl values).
  return `linear-gradient(135deg, hsl(${hue} 70% 45%), hsl(${(hue + 60) % 360} 70% 40%))`;
}

/**
 * Identity — open section, no card chrome. Avatar + editable name on the
 * left, display-size points numeral on the right, then an open stat band
 * split by hairlines.
 */
// IdentityBar: stats come in as a prop (computed by usePredictions).
export function IdentityBar({ stats }: { stats: UserStats }) {
  // pubkey is '' until the effect has run (server and first client render match).
  const [pubkey, setPubkey] = useState("");
  // name = text shown/edited.
  const [name, setName] = useState("");
  // editing = is the input visible?
  const [editing, setEditing] = useState(false);

  // Run once after mount: read the identity from localStorage.
  useEffect(() => {
    // getIdentity creates and saves a keypair on first visit.
    const id = getIdentity();
    // Store the public key (base58 string).
    setPubkey(id.publicKey);
    // Display name or fallback 'Player ' + first 4 chars of the key.
    setName(getDisplayName() ?? `Player ${id.publicKey.slice(0, 4)}`);
  }, []);

  // commitName: save the edited name and leave edit mode.
  function commitName() {
    // Persist the nickname (localStorage).
    setDisplayName(name);
    setEditing(false);
  }

  // Return the header section.
  return (
    <section>
      {/* Top row: identity on the left, big points number on the right; wraps on small */}
      {/* screens. */}
      <div className="flex flex-wrap items-end justify-between gap-6">
        {/* Avatar + name block. */}
        <div className="flex items-center gap-4">
          {/* Avatar circle: gradient background (grey placeholder until the key is loaded). */}
          <div
            className="h-14 w-14 shrink-0 rounded-full ring-2 ring-white/10"
            style={{ background: pubkey ? avatarGradient(pubkey) : "var(--surface-2)" }}
          />
          {/* Name + key text column (min-w-0 lets the name truncate). */}
          <div className="min-w-0">
            {/* Edit mode toggle: input while editing, otherwise a button showing the name. */}
            {/* autoFocus puts the caret in the input; onBlur or Enter saves; maxLength 24 */}
            {/* limits the name; the button's pencil icon hints it is editable. */}
            {editing ? (
              <input
                autoFocus
                value={name}
                onChange={(e) => setName(e.target.value)}
                onBlur={commitName}
                onKeyDown={(e) => e.key === "Enter" && commitName()}
                maxLength={24}
                className="w-full max-w-[14rem] border-b border-pitch bg-transparent pb-0.5 text-xl font-bold outline-none"
              />
            ) : (
              <button
                onClick={() => setEditing(true)}
                className="text-display block truncate text-left text-xl font-bold transition-colors hover:text-pitch"
                title="Edit display name"
              >
                {name} <span className="text-sm text-muted">✎</span>
              </button>
            )}
            {/* Short public key under the name (shows '…' until loaded). */}
            <div className="mt-1 flex items-center gap-1.5 font-mono text-xs text-muted">
              {/* Small teal dot. */}
              <span className="h-1.5 w-1.5 rounded-full bg-sol-teal" />
              {pubkey ? shortAddress(pubkey, 4) : "…"} · Solana identity
            </div>
          </div>
        </div>

        {/* Right side: balance. */}
        <div className="text-right">
          {/* Big green points number (tabular-nums = stable digit width). */}
          <div className="text-display text-6xl font-extrabold text-pitch tabular-nums">
            {stats.points}
          </div>
          {/* Caption. */}
          <div className="mt-1 text-xs uppercase tracking-[0.25em] text-muted">balance</div>
        </div>
      </div>

      {/* open stat band */}
      {/* Stat band: three equal columns with vertical dividers. */}
      <div className="mt-8 grid grid-cols-3 divide-x divide-border/40 text-center">
        {/* Accuracy as a % (only if at least one prediction is settled, else '—'). */}
        <Stat label="Accuracy" value={stats.settled ? `${Math.round(stats.accuracy * 100)}%` : "—"} />
        {/* Streak with a fire emoji when > 0. */}
        <Stat label="Streak" value={stats.streak > 0 ? `🔥 ${stats.streak}` : "—"} />
        {/* Correct = wins / settled predictions. */}
        <Stat label="Correct" value={`${stats.won}/${stats.settled}`} />
      </div>
    </section>
  );
}

// Stat: one label + value cell (presentational).
function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="py-1">
      <div className="font-mono text-2xl font-semibold tabular-nums">{value}</div>
      <div className="mt-1 text-[11px] uppercase tracking-[0.2em] text-muted">{label}</div>
    </div>
  );
}
