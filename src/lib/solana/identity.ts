// =====================================================================================
// FILE: src/lib/solana/identity.ts  -  "NO WALLET NEEDED" IDENTITY (browser only)
// =====================================================================================
// KEYWORDS: ed25519 keypair, localStorage persistence, Keypair.generate, tweetnacl detached
// signatures, base58 (bs58), module-level cache.
// IDEA: on first visit we generate a real Solana keypair and keep it in localStorage, so the user
// can SIGN predictions without installing a wallet.
// HONEST NOTE: the SECRET key sits in localStorage in plain base58 - fine for a free-to-play demo
// identity, NOT for anything holding value. Clearing site data
// loses the identity. Linking a real wallet (Phantom) is the optional upgrade (see WalletProvider /
// commitPrediction's `wallet` argument).
// 'use client': uses localStorage and window, which exist only in the browser.
// CROSS-Q (brief): WHY an in-browser keypair?  A: lets a user sign picks with no wallet, seed
// phrase or SOL; the relayer pays the fee. HONEST/SECURITY NOTE: the SECRET KEY is stored in plain
// localStorage (anyone with access to the browser profile, or any XSS, can read it) - acceptable
// only for a play-money demo identity. WHY tweetnacl and not WebCrypto?  A: ed25519 (Solana's
// curve) works the same in browser and Node. WHY a module-level cache?  A: decode the key once
// instead of on every call.
"use client";

// Solana's Keypair type (public + secret key).
import { Keypair } from "@solana/web3.js";
// tweetnacl: small, audited ed25519 signing library.
import nacl from "tweetnacl";
// base58: Solana's text encoding for keys and signatures.
import bs58 from "bs58";

/**
 * In-browser identity — the Polymarket-style "no seed phrase" pattern.
 *
 * A persistent ed25519 keypair is generated once and stored in localStorage.
 * The user gets a real Solana public key they sign predictions with, but never
 * has to install a wallet, manage a seed phrase, or hold SOL — our relayer pays
 * to anchor commitments on-chain. Linking a real wallet (Phantom) is an optional
 * upgrade layered on top later.
 */

// localStorage keys (versioned with .v1 so the format can change).
// Storage keys (v1 = schema version) for the keypair and the optional display name.
const STORAGE_KEY = "matchpulse.identity.v1";
const NAME_KEY = "matchpulse.identity.name";

// Our identity object: the base58 public key plus the keypair (which includes the secret).
export interface Identity {
  publicKey: string; // base58
  keypair: Keypair;
}

// Module-level cache so getIdentity() does not parse storage on every call.
// cached: module-level singleton so the keypair is loaded only once per page.
let cached: Identity | null = null;

// getIdentity: return the cached identity, or load/create it.
export function getIdentity(): Identity {
  if (cached) return cached;
  // Guard: this must never run on the server (no window) - fail loudly.
  // Server guard: localStorage doesn't exist on the server.
  if (typeof window === "undefined") throw new Error("identity is client-only");

  // Try to load the stored secret key.
  const stored = localStorage.getItem(STORAGE_KEY);
  let keypair: Keypair;
  // Found: decode base58 -> bytes -> Keypair.
  if (stored) {
    // Existing key found: rebuild the Keypair from its base58 secret.
    keypair = Keypair.fromSecretKey(bs58.decode(stored));
  // Not found: first visit - generate a brand-new keypair and persist the secret key.
  } else {
    // First visit: generate a new random ed25519 keypair and save its secret key.
    keypair = Keypair.generate();
    localStorage.setItem(STORAGE_KEY, bs58.encode(keypair.secretKey));
  }
  // Cache and return { publicKey (base58), keypair }.
  // Public key as base58 text + the Keypair object.
  cached = { publicKey: keypair.publicKey.toBase58(), keypair };
  return cached;
}

// signMessage: sign UTF-8 bytes with the secret key using ed25519 detached mode (signature only,
// message not included); returns base58.
/** Signs a UTF-8 message, returning a base58 detached signature. */
export function signMessage(message: string): string {
  const { keypair } = getIdentity();
  // nacl.sign.detached: signature only (not message+signature) of the UTF-8 bytes, using the secret
  // key.
  const sig = nacl.sign.detached(new TextEncoder().encode(message), keypair.secretKey);
  return bs58.encode(sig);
}

// verifySignature: check signature + message + public key; any malformed input throws inside nacl,
// so catch and return false.
/** Verifies a base58 signature against a message and base58 public key. */
// verifySignature: used by the server (/api/commit and /api/claim) to check who signed.
export function verifySignature(message: string, signature: string, publicKey: string): boolean {
  try {
    // Returns true only if the signature matches the message under that public key.
    return nacl.sign.detached.verify(
      new TextEncoder().encode(message),
      bs58.decode(signature),
      bs58.decode(publicKey),
    );
  // Malformed base58 or wrong lengths throw -> treated as 'invalid signature' (false).
  } catch {
    return false;
  }
}

// Display name (leaderboard handle) stored separately in localStorage.
export function getDisplayName(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(NAME_KEY);
}

// Trim and cap the name at 24 characters.
export function setDisplayName(name: string): void {
  // Names are trimmed and limited to 24 characters.
  localStorage.setItem(NAME_KEY, name.trim().slice(0, 24));
}
