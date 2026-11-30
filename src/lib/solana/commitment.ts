// =====================================================================================
// FILE: src/lib/solana/commitment.ts  -  THE "COMMIT-REVEAL" DATA FORMAT (shared by browser and
// server)
// =====================================================================================
// KEYWORDS: commitment scheme, canonical serialisation, SHA-256 (Web Crypto crypto.subtle.digest),
// nonce, tamper-evident, discriminated union (Pick),
//           memo payload. The IDEA: instead of storing the user's pick on-chain, we store only its
// HASH. Anyone can later check that a revealed pick
//           hashes to the same value, so the pick is provably FIXED at that time - and the on-chain
// footprint is tiny and private.
// FLOW: build Commitment -> serializeCommitment (canonical string) -> client signs it (ed25519) ->
// server verifies the signature -> hashCommitment (SHA-256)
//       -> memoPayload("mp1:hash:author:time") -> relayer writes it to Solana's Memo program.
/**
 * Prediction commitment format shared by client (build + sign) and server
 * (anchor on-chain). A commitment is a canonical string that is hashed with
 * SHA-256; the hash is what gets written to Solana, so the on-chain footprint is
 * tiny and privacy-preserving, yet the pick is provably fixed before kickoff.
 */

// The three betting markets: 1X2 (match result), over/under on total goals, and next goal.
export type Market = "1x2" | "over_under" | "next_goal";

/** The user's selection within a market. */
// Pick is a DISCRIMINATED UNION on `market`: TypeScript narrows the type of `value` (and whether
// `line` exists) from the market string.
export type Pick =
  | { market: "1x2"; value: "home" | "draw" | "away" }
  | { market: "over_under"; value: "over" | "under"; line: number }
  | { market: "next_goal"; value: "home" | "away" | "none" };

// Everything that goes into the signed + hashed message.
export interface Commitment {
  fixtureId: string;
  pick: Pick;
  // Nonce (a random UUID): two identical picks still give different hashes, and a signature cannot
  // be replayed as a different prediction.
  /** Random nonce so identical picks produce distinct commitments. */
  nonce: string;
  // createdAt is the CLIENT's clock. HONEST NOTE: nothing on the server checks it against kickoff -
  // the real 'before kickoff' proof is the on-chain timestamp of the anchored memo (and only when
  // it is not simulated).
  /** Client timestamp (ms) — the "before kickoff" claim, verified against kickoff. */
  createdAt: number;
  // The author's public key (base58) - also the key the signature must verify against.
  /** base58 author public key (in-browser identity or linked wallet). */
  author: string;
}

// A version prefix so the format can change later without ambiguity.
const PREFIX = "MatchPulse|v1";

// CANONICAL SERIALISATION: client and server must produce the EXACT same string, otherwise the
// signature check / hash would differ.
/** Canonical, stable serialization used for hashing + signing. */
// Key-sorted JSON of the pick. Passing an ARRAY as the replacer to JSON.stringify whitelists those
// keys AND fixes their order, so { value, market } and { market, value } serialise identically.
export function serializeCommitment(c: Commitment): string {
  const pick = JSON.stringify(c.pick, Object.keys(c.pick).sort());
  // Fields joined with '|': prefix | fixture | pick | nonce | time | author.
  return [PREFIX, c.fixtureId, pick, c.nonce, c.createdAt, c.author].join("|");
}

// SHA-256 hex digest. crypto.subtle (Web Crypto) exists in both the browser and Node, so the same
// function runs on both sides.
/** SHA-256 hex digest of a commitment (works in browser and Node). */
export async function hashCommitment(c: Commitment): Promise<string> {
  // String -> UTF-8 bytes.
  const bytes = new TextEncoder().encode(serializeCommitment(c));
  // Copy into a plain ArrayBuffer purely to satisfy TypeScript's strict BufferSource typing.
  // Copy into a concrete ArrayBuffer so the type is BufferSource under strict TS.
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  // Async hash computation.
  const digest = await crypto.subtle.digest("SHA-256", buffer);
  // Bytes -> lowercase hex string (each byte padded to 2 digits).
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

// The compact memo written on-chain: 'mp1:<hash>:<author>:<createdAt>' (small enough for a Memo
// instruction).
/** The compact memo payload written on-chain. */
export function memoPayload(hash: string, author: string, createdAt: number): string {
  return `mp1:${hash}:${author}:${createdAt}`;
}

// Human-readable names for the markets.
export function marketLabel(market: Market): string {
  return market === "1x2" ? "Match result" : market === "over_under" ? "Total goals" : "Next goal";
}

// Human-readable text for a pick (team name, Draw, 'Over 2.5' ...). The switch is exhaustive over
// the union.
export function pickLabel(pick: Pick, homeName: string, awayName: string): string {
  switch (pick.market) {
    case "1x2":
      return pick.value === "home" ? homeName : pick.value === "away" ? awayName : "Draw";
    case "over_under":
      return `${pick.value === "over" ? "Over" : "Under"} ${pick.line}`;
    case "next_goal":
      return pick.value === "home" ? homeName : pick.value === "away" ? awayName : "No more goals";
  }
}
