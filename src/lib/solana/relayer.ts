// =====================================================================================
// FILE: src/lib/solana/relayer.ts  -  THE "RELAYER PAYS" SERVICE THAT ANCHORS COMMITMENTS ON SOLANA
// (server only)
// =====================================================================================
// KEYWORDS: Solana devnet, Memo program, relayer (fee payer), Transaction + TransactionInstruction,
// sendTransaction, confirmTransaction ('confirmed'),
//           graceful degradation to a SIMULATED anchor, deterministic fake signature.
// IDEA: the user never pays gas. The server holds a funded devnet keypair (SOLANA_RELAYER_SECRET)
// and pays to write the commitment hash into a Memo transaction.
// HONEST NOTE: with NO secret configured - or if the RPC / funding fails - the code returns a
// deterministic SIMULATED signature and sets `simulated: true`.
// The UI shows that flag; a simulated anchor is NOT on-chain and proves nothing about timing.
// `server-only`: this file holds a secret key, so importing it in client code is a build error.
// CROSS-Q (brief): WHY a relayer?  A: users sign picks but don't hold SOL; a server wallet pays the
// transaction fee (the 'gasless' pattern). WHY the Memo program?  A: it lets any text be stored in
// a transaction with no custom on-chain program to write or deploy. WHY a simulated fallback?  A:
// demos must never break without a funded key or RPC. HONEST NOTES: (1) a simulated anchor's
// signature is FAKE, so its explorer link would not show a real transaction (the UI labels it
// 'devnet demo'); (2) ANY error silently degrades to a simulated anchor; (3) 'server-only' keeps
// SOLANA_RELAYER_SECRET out of the browser bundle.
// 'server-only': build fails if a client component imports this module (protects the secret key).
import "server-only";
// Solana web3.js building blocks.
import {
  Connection,
  Keypair,
  PublicKey,
  Transaction,
  TransactionInstruction,
} from "@solana/web3.js";
// bs58 decodes the base58 secret key from the environment.
import bs58 from "bs58";
// fnv1a + seededRandom create the deterministic fake signature.
import { fnv1a, seededRandom } from "@/lib/utils";

/**
 * Relayer that anchors prediction commitments on Solana devnet via the Memo
 * program. The user never pays gas — this is the "relayer pays" pattern that
 * keeps the UX friction-free (Polymarket-style).
 *
 * If `SOLANA_RELAYER_SECRET` is not set, we return a deterministic *simulated*
 * anchor so the whole flow works in development and demos never break. Once a
 * funded devnet keypair is configured, commitments become real on-chain memos
 * with explorer-verifiable signatures — same code path, real proofs.
 */

// The official Solana Memo program id: a program whose only job is to attach arbitrary text to a
// transaction (the text becomes part of the on-chain record).
// Official Memo program address (a well-known constant).
const MEMO_PROGRAM_ID = new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr");
// Cluster label (devnet by default); only used for explorer links and the result.
// Cluster from env, default devnet (play-money network).
const CLUSTER = (process.env.SOLANA_CLUSTER ?? "devnet") as "devnet" | "testnet" | "mainnet-beta";
// RPC endpoint; defaults to the public devnet RPC (rate-limited, fine for a demo).
// RPC URL from env, default public devnet endpoint.
const RPC = process.env.SOLANA_RPC ?? "https://api.devnet.solana.com";

// Result handed back to the API route: the tx signature, the cluster, whether it was simulated,
// optionally the slot.
export interface AnchorResult {
  signature: string;
  cluster: typeof CLUSTER;
  simulated: boolean;
  // slot is optional (not filled in this implementation).
  slot?: number;
}

// Load the relayer keypair from the env secret (base58). No secret -> null.
// relayerKeypair: build the signing keypair from SOLANA_RELAYER_SECRET (base58) or null when it is
// not configured.
function relayerKeypair(): Keypair | null {
  const secret = process.env.SOLANA_RELAYER_SECRET;
  if (!secret) return null;
  return Keypair.fromSecretKey(bs58.decode(secret));
}

// simulatedSignature: build a fake but stable 88-char base58-looking signature from the payload
// (same payload -> same fake signature).
/** Deterministic fake signature so simulated anchors look/behave real in the UI. */
function simulatedSignature(payload: string): string {
  // Seed from a hash of the payload.
  const seed = fnv1a(payload);
  const b58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
  let sig = "";
  // 88 characters, each picked from the base58 alphabet using the seeded random.
  // 88 characters drawn from the base58 alphabet via the seeded generator (same payload -> same
  // fake signature).
  for (let i = 0; i < 88; i++) sig += b58[Math.floor(seededRandom(seed + i * 7) * b58.length)];
  return sig;
}

// anchorCommitment(payload): write the memo on-chain (or simulate).
export async function anchorCommitment(payload: string): Promise<AnchorResult> {
  // Is a relayer configured?
  // No secret configured -> simulated anchor straight away.
  const relayer = relayerKeypair();
  // No -> return a simulated anchor immediately (the demo never breaks).
  if (!relayer) {
    return { signature: simulatedSignature(payload), cluster: CLUSTER, simulated: true };
  }

  // Yes -> try the real thing.
  try {
    // Connect to the RPC with 'confirmed' commitment (a good speed / safety balance).
    // 'confirmed' commitment level: reasonably final without waiting for full finalisation.
    const connection = new Connection(RPC, "confirmed");
    // A Memo instruction: the relayer is the only signer (pays the fee), the program is the Memo
    // program, `data` is the payload text as UTF-8 bytes.
    // The instruction: Memo program, signed by the relayer, data = the payload text as UTF-8 bytes.
    const ix = new TransactionInstruction({
      keys: [{ pubkey: relayer.publicKey, isSigner: true, isWritable: false }],
      programId: MEMO_PROGRAM_ID,
      data: Buffer.from(payload, "utf8"),
    });
    // Wrap the instruction in a transaction.
    const tx = new Transaction().add(ix);
    // Sign with the relayer key and send. sendTransaction fills in the recent blockhash and fee
    // payer for us.
    // Send the transaction (the relayer pays the fee and signs).
    const signature = await connection.sendTransaction(tx, [relayer]);
    // Get a fresh blockhash + last valid block height...
    // Fetch a recent blockhash/lastValidBlockHeight for the confirmation call (NOTE: fetched after
    // sending - fine for a demo).
    const latest = await connection.getLatestBlockhash();
    // ...and wait until the transaction reaches 'confirmed'.
    // Wait until the network confirms the signature.
    await connection.confirmTransaction({ signature, ...latest }, "confirmed");
    // Success: simulated=false, with the real transaction signature.
    return { signature, cluster: CLUSTER, simulated: false };
  // Any error (unfunded relayer, RPC down, rate limit) ...
  } catch (err) {
    // ...must not break the user flow, so log it and degrade to a simulated anchor.
    // Never let an unfunded relayer or RPC hiccup break the commit flow —
    // degrade to a simulated anchor so the game keeps working.
    console.error("anchorCommitment: falling back to simulated anchor:", err);
    return { signature: simulatedSignature(payload), cluster: CLUSTER, simulated: true };
  }
}

// Build a Solana Explorer link for a transaction on the given cluster.
// explorerUrl: link to the Solana Explorer page for a transaction on the chosen cluster.
export function explorerUrl(signature: string, cluster = CLUSTER): string {
  return `https://explorer.solana.com/tx/${signature}?cluster=${cluster}`;
}
