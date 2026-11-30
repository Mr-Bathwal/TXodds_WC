// =====================================================================================
// FILE: src/app/api/commit/route.ts  -  POST /api/commit : VERIFY, HASH AND ANCHOR A PREDICTION
// =====================================================================================
// KEYWORDS: Route Handler (App Router), request.json(), ed25519 signature verification (tweetnacl),
// 400 / 401 status codes, SHA-256 commitment hash,
//           relayer anchor, runtime='nodejs', force-dynamic.
// FLOW: browser POSTs { commitment, signature } -> 1) validate JSON -> 2) verify the author's
// signature over serializeCommitment(commitment)
//       -> 3) hash it -> 4) build the memo payload -> 5) anchorCommitment() (real devnet memo or
// simulated) -> 6) return { hash, signature, explorer, ... }.
// HONEST NOTES: (a) the server does NOT check createdAt against the fixture kickoff or that the
// fixture exists, (b) bs58.decode runs outside a try/catch, so a malformed
// signature / key string would throw and surface as a 500 instead of a clean 400, (c) there is no
// rate limit or replay store.
// NextResponse builds JSON responses with a status code.
import { NextResponse } from "next/server";
// tweetnacl for ed25519 verification.
import nacl from "tweetnacl";
// bs58 decodes the base58 signature and public key.
import bs58 from "bs58";
// Shared commitment helpers (the SAME serialisation the browser used to sign).
import {
  hashCommitment,
  memoPayload,
  serializeCommitment,
  type Commitment,
} from "@/lib/solana/commitment";
// Relayer: write to Solana + build an explorer link.
import { anchorCommitment, explorerUrl } from "@/lib/solana/relayer";

// Force the Node.js runtime (tweetnacl, web3.js need Node APIs, not the Edge runtime).
export const runtime = "nodejs";
// Never cache this route: every POST is unique.
export const dynamic = "force-dynamic";

// The expected request body.
interface CommitBody {
  commitment: Commitment;
  signature: string; // base58, author's signature over serializeCommitment
}

// POST handler = this is what runs on POST /api/commit (App Router: a function named after the HTTP
// verb).
export async function POST(request: Request) {
  // Parse the body defensively...
  let body: CommitBody;
  try {
    body = (await request.json()) as CommitBody;
  // ...bad JSON -> 400 Bad Request.
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  // Destructure the two fields.
  const { commitment, signature } = body;
  // Required fields missing -> 400.
  if (!commitment?.author || !signature) {
    return NextResponse.json({ error: "Missing commitment or signature" }, { status: 400 });
  }

  // SIGNATURE CHECK: rebuild the canonical string server-side and verify that THIS author's key
  // signed EXACTLY it. Tampering with any field (pick, nonce, time) breaks the signature.
  // Verify the author actually signed this exact pick — no forged commitments.
  // Same canonical string the client signed.
  const message = serializeCommitment(commitment);
  // nacl.sign.detached.verify(messageBytes, signatureBytes, publicKeyBytes) -> boolean.
  const valid = nacl.sign.detached.verify(
    new TextEncoder().encode(message),
    bs58.decode(signature),
    bs58.decode(commitment.author),
  );
  // Not valid -> 401 Unauthorized.
  if (!valid) {
    return NextResponse.json({ error: "Signature verification failed" }, { status: 401 });
  }

  // SHA-256 of the commitment (what will be anchored).
  const hash = await hashCommitment(commitment);
  // Compact memo string: mp1:hash:author:createdAt.
  const payload = memoPayload(hash, commitment.author, commitment.createdAt);
  // Anchor on Solana (or simulate when no relayer secret / on failure).
  const anchor = await anchorCommitment(payload);

  // Response: the hash, the transaction signature (real or simulated), the explorer URL, the
  // cluster, the simulated flag, and a server timestamp in seconds.
  return NextResponse.json({
    hash,
    signature: anchor.signature,
    explorer: explorerUrl(anchor.signature, anchor.cluster),
    cluster: anchor.cluster,
    simulated: anchor.simulated,
    publishedAt: Math.floor(Date.now() / 1000),
  });
}
