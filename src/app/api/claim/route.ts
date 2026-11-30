// =====================================================================================
// FILE: src/app/api/claim/route.ts  -  POST /api/claim : PAY OUT DEVNET SOL FROM THE RELAYER WALLET
// =====================================================================================
// KEYWORDS: signature-authenticated request, input validation, payout cap (MAX_CLAIM_SOL = 0.5),
// SystemProgram.transfer, sendAndConfirmTransaction,
//           simulated fallback when no relayer secret.
// HONEST SECURITY NOTES (be ready to say these yourself):
//   - The signature only proves the caller OWNS `publicKey` and signed `message`. The server never
// checks that this user has earned any reward, never ties the
//     message to the amount, and keeps no nonce / replay record - so the same signed request could
// be sent again.
//   - The 0.5 SOL cap limits a single claim, not the total; this is acceptable only because it is
// DEVNET play-money.
//   - A real version needs server-side settlement (verified results), a per-user claimed-ledger, a
// nonce / expiry in the signed message, and rate limiting.
// NextResponse for JSON replies.
import { NextResponse } from "next/server";
// Solana web3.js: connection, keypair, system-program transfer and the confirm-and-send helper.
import {
  Connection,
  Keypair,
  PublicKey,
  SystemProgram,
  Transaction,
  sendAndConfirmTransaction,
  clusterApiUrl,
} from "@solana/web3.js";
// bs58 + tweetnacl for decoding keys and verifying the signature.
import bs58 from "bs58";
import nacl from "tweetnacl";

// Node.js runtime (web3.js needs Node APIs) and no caching.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Expected body: who is claiming, how much, the signature and the signed message.
interface ClaimBody {
  publicKey: string; // User's base58 public key
  amountSOL: number; // Amount of SOL to claim
  signature: string; // Signature of the claim message
  message: string; // The message they signed (e.g., "Claim MatchPulse rewards")
}

// POST /api/claim.
export async function POST(request: Request) {
  let body: ClaimBody;
  // Parse the JSON body; a parse failure -> 400.
  try {
    body = (await request.json()) as ClaimBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  // Pull the fields out and require all of them.
  const { publicKey, amountSOL, signature, message } = body;
  if (!publicKey || !amountSOL || !signature || !message) {
    return NextResponse.json({ error: "Missing fields" }, { status: 400 });
  }

  // PAYOUT CAP so a crafted request cannot drain the relayer in one go.
  // Bound the payout so a crafted request can't drain the devnet relayer.
  const MAX_CLAIM_SOL = 0.5;
  // Validate type, finiteness, > 0 and <= cap (typeof check first so NaN / strings are rejected).
  if (typeof amountSOL !== "number" || !Number.isFinite(amountSOL) || amountSOL <= 0 || amountSOL > MAX_CLAIM_SOL) {
    return NextResponse.json({ error: `Invalid amount (max ${MAX_CLAIM_SOL} SOL per claim)` }, { status: 400 });
  }

  // STEP 1 - authenticate: verify the ed25519 signature of `message` against `publicKey`.
  // 1. Verify the signature
  try {
    const valid = nacl.sign.detached.verify(
      new TextEncoder().encode(message),
      bs58.decode(signature),
      bs58.decode(publicKey)
    );
    // Wrong signature -> 401.
    if (!valid) {
      return NextResponse.json({ error: "Signature verification failed" }, { status: 401 });
    }
  // Unparseable base58 -> 400.
  } catch (e) {
    return NextResponse.json({ error: "Invalid signature format" }, { status: 400 });
  }

  // STEP 2 - pay.
  // 2. Prepare transaction
  // The relayer's secret key from the environment.
  const secret = process.env.SOLANA_RELAYER_SECRET;
  // No secret (local / demo) -> return a SIMULATED success with a placeholder signature string
  // (nothing is sent).
  if (!secret) {
    // Simulated claim if no relayer secret is provided
    return NextResponse.json({
      success: true,
      signature: "simulated_claim_tx_signature",
      cluster: "devnet",
      simulated: true,
    });
  }

  // Real payout path.
  try {
    // Load the relayer keypair.
    const relayerKeypair = Keypair.fromSecretKey(bs58.decode(secret));
    // RPC from env, or the standard devnet URL.
    const rpc = process.env.SOLANA_RPC || clusterApiUrl("devnet");
    const connection = new Connection(rpc, "confirmed");

    // Recipient public key.
    const toPubkey = new PublicKey(publicKey);
    // SOL -> lamports (1 SOL = 1e9 lamports), rounded down to an integer.
    const lamports = Math.floor(amountSOL * 1e9);

    // A single SystemProgram.transfer instruction: relayer -> user.
    const tx = new Transaction().add(
      SystemProgram.transfer({
        fromPubkey: relayerKeypair.publicKey,
        toPubkey,
        lamports,
      })
    );

    // Sign with the relayer, send and wait for confirmation in one helper.
    const txSignature = await sendAndConfirmTransaction(connection, tx, [relayerKeypair]);

    // Return the real transaction signature.
    return NextResponse.json({
      success: true,
      signature: txSignature,
      cluster: "devnet",
      simulated: false,
    });
  // Any failure -> log it server-side and return a generic 500 (do not leak internal error details
  // to the client).
  } catch (error: any) {
    console.error("Claim payout error:", error);
    return NextResponse.json({ error: "Failed to process payout" }, { status: 500 });
  }
}
