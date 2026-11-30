// =====================================================================================
// FILE: src/lib/commitPrediction.ts  -  THE CLIENT-SIDE "PLACE A PREDICTION" FLOW
// =====================================================================================
// KEYWORDS: build Commitment -> serialise -> SIGN (in-browser key or a linked wallet) -> POST
// /api/commit -> save Prediction locally. crypto.randomUUID (nonce),
//           dynamic import of bs58, error propagation (throws so the UI can show it), localStorage
// persistence via addPrediction.
// HONEST NOTE: after the server returns, the prediction (stake, odds, status) is stored ONLY in
// this browser's localStorage; the chain holds just the hash.
// 'use client': uses the browser identity (localStorage) and crypto.randomUUID.
"use client";

// getIdentity = the in-browser keypair; signMessage = sign with it.
import { getIdentity, signMessage } from "@/lib/solana/identity";
// The shared canonical serialisation and the Commitment / Pick types.
import { serializeCommitment, type Commitment, type Pick } from "@/lib/solana/commitment";
// addPrediction persists the new prediction and deducts the stake; Prediction is its type.
import { addPrediction, type Prediction } from "@/lib/predictions";
// Fixture type from the TxLINE layer.
import type { Fixture } from "@/lib/txline";

// Decimal odds locked in at commit time (these decide the payout later).
function oddsForPick(fixture: Fixture, pick: Pick): number {
  // 1X2: the odds already on the fixture for home / draw / away.
  if (pick.market === "1x2") return fixture.odds[pick.value];
  // Over/under uses a fixed 1.9 (hard-coded 'symmetric demo line').
  if (pick.market === "over_under") return 1.9; // symmetric demo line
  // Next-goal uses a fixed 2.5. HONEST NOTE: these two are placeholders, not market odds.
  return 2.5; // next_goal
}

// commitPrediction: the entry point called by the Predict panel.
/**
 * Full commit flow: build the commitment, sign it with the in-browser identity,
 * anchor its hash on Solana via the relayer, and persist the pending prediction.
 * Throws on failure so the UI can show an error.
 */
// Arguments: the fixture, the pick, the stake (default 100) and an optional linked wallet that can
// sign messages.
export async function commitPrediction(
  fixture: Fixture,
  pick: Pick,
  stake = 100,
  wallet?: { publicKey: string; signMessage: (msg: Uint8Array) => Promise<Uint8Array> }
): Promise<Prediction> {
  // Author = the linked wallet's public key if provided, else the in-browser identity's key.
  const authorPubkey = wallet ? wallet.publicKey : getIdentity().publicKey;
  // Build the Commitment object (fixture, pick, random UUID nonce, client time, author).
  const commitment: Commitment = {
    fixtureId: fixture.id,
    pick,
    nonce: crypto.randomUUID(),
    createdAt: Date.now(),
    author: authorPubkey,
  };
  // Canonical string that will be signed (and later re-built by the server).
  const messageStr = serializeCommitment(commitment);
  let signature: string;
  // WALLET PATH: ask the wallet (e.g. Phantom) to sign the bytes of the string...
  if (wallet) {
    const sigBytes = await wallet.signMessage(new TextEncoder().encode(messageStr));
    // ...and bs58-encode the returned signature bytes (bs58 is imported lazily only when needed).
    // bs58 encode the Uint8Array signature from the wallet
    const bs58 = (await import("bs58")).default;
    signature = bs58.encode(sigBytes);
  // IDENTITY PATH: sign locally with the stored ed25519 key.
  } else {
    signature = signMessage(messageStr);
  }

  // Send commitment + signature to the server, which verifies, hashes and anchors it.
  const res = await fetch("/api/commit", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ commitment, signature }),
  });
  // Non-OK -> read the server's error message (or a generic one) and THROW so the UI shows it.
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error ?? `Commit failed (${res.status})`);
  }
  // Success: the server returns the hash, the on-chain (or simulated) signature, an explorer link
  // and flags.
  const anchor = (await res.json()) as {
    hash: string;
    signature: string;
    explorer: string;
    cluster: string;
    simulated: boolean;
  };

  // Assemble the local Prediction record: id = nonce, match label, pick, times, anchor info, odds
  // at commit, stake, status 'pending', points 0.
  const prediction: Prediction = {
    id: commitment.nonce,
    fixtureId: fixture.id,
    matchLabel: `${fixture.home.code} vs ${fixture.away.code}`,
    pick,
    createdAt: commitment.createdAt,
    kickoff: fixture.kickoff,
    hash: anchor.hash,
    signature: anchor.signature,
    explorer: anchor.explorer,
    cluster: anchor.cluster,
    simulated: anchor.simulated,
    oddsAtCommit: oddsForPick(fixture, pick),
    stake,
    status: "pending",
    points: 0,
  };
  // Persist it (also deducts the stake from the local bankroll and notifies listeners).
  addPrediction(prediction);
  return prediction;
}
