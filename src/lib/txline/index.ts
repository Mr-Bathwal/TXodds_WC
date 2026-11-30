// FILE: src/lib/txline/index.ts - THE PROVIDER SWITCH (strategy / factory pattern)
// KEYWORDS: dependency inversion via the TxLineClient interface, singleton cache, env-var feature
// flag (TXLINE_API_TOKEN), mock-by-default for zero-config demos.
// The offline mock provider (deterministic sample fixtures).
// CROSS-Q (brief): WHY a factory + env switch?  A: API routes stay provider-agnostic; setting
// TXLINE_API_TOKEN flips the whole app from mock to live without code changes, and with no token it
// still runs (demo mode). WHY a module-level singleton?  A: the live client keeps a cached guest
// token and caches, which must be reused across requests. HONEST NOTE: isLive() only checks that
// the env var exists, not that the TxLINE API is reachable or the token is valid.
import { MockTxLineClient } from "./mock";
// The real provider (HTTP calls to TxLINE).
import { LiveTxLineClient } from "./live";
// The interface both implement.
import type { TxLineClient } from "./types";

// Re-export the shared types so callers import everything from '@/lib/txline'.
export * from "./types";

/**
 * Returns the active TxLINE client.
 *
 * Uses the live provider when `TXLINE_API_TOKEN` is present (set after the
 * on-chain World Cup subscription is activated), otherwise the mock provider so
 * the whole app runs — and demos — with zero configuration.
 */
// Module-level singleton: one client per server process.
// Why `let cached`: created lazily on first use, then reused for the life of the server process
// (one per process, not shared across serverless instances).
let cached: TxLineClient | null = null;

// getTxLineClient: lazily create and reuse the client.
export function getTxLineClient(): TxLineClient {
  if (cached) return cached;
  // TXLINE_API_TOKEN present -> live client, otherwise mock. The API routes never need to know
  // which.
  // Reading process.env is safe here: this module is only used from server code (API routes).
  const token = process.env.TXLINE_API_TOKEN;
  cached = token ? new LiveTxLineClient() : new MockTxLineClient();
  return cached;
}

/** True when running against real TxLINE data. */
// isLive(): true when running against real TxLINE data (drives the 'LIVE' badge).
export function isLive(): boolean {
  return Boolean(process.env.TXLINE_API_TOKEN);
}
