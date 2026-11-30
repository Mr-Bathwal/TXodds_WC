// =====================================================================================
// FILE: src/lib/txline/types.ts  -  THE DOMAIN MODEL + THE PROVIDER CONTRACT (TxLineClient)
// =====================================================================================
// KEYWORDS: TypeScript interfaces / string-literal unions as the single shared contract, Strategy
// pattern (mock.ts and live.ts both implement TxLineClient), optional fields for 'live only' data,
// Fixture = the one object every page consumes.
// CROSS-Q: WHY an interface and two providers?  A: the UI depends only on `Fixture` and
// `TxLineClient`; swapping mock for live (or adding ESPN enrichment) changes ONE file, not the
// pages. It also lets the app run with zero configuration.
/**
 * TxLINE data model.
 *
 * These types mirror the shape of the TxODDS TxLINE feed (fixtures, live scores,
 * odds and settlement) so the mock provider and the live provider are
 * interchangeable behind {@link TxLineClient}. When live credentials are wired
 * in, only `live.ts` changes — the whole UI keeps working.
 */

// MatchStatus: the lifecycle of a match as a union (the compiler flags any other string).
export type MatchStatus =
  | "scheduled" // not started
  | "live" // in play
  | "halftime"
  | "finished"
  | "postponed";

// Team: id, display name, 3-letter code, emoji flag (fallback) and the ISO code used to fetch a
// crisp SVG flag from flagcdn.
export interface Team {
  id: string;
  name: string;
  /** 3-letter code, e.g. "ARG". */
  code: string;
  /** Emoji flag (fallback). */
  flag: string;
  /** flagcdn ISO code (e.g. "ar", "gb-eng") for crisp SVG flags. */
  iso: string;
}

// Odds: decimal 1X2 odds + when they were produced (ISO string).
/** 1X2 (home / draw / away) decimal odds. */
export interface Odds {
  home: number;
  draw: number;
  away: number;
  /** When this odds snapshot was produced (ISO). */
  updatedAt: string;
}

// MatchEvent: an entry on the goal/card timeline (minute, kind, which side, optional player).
export interface MatchEvent {
  minute: number;
  type: "goal" | "yellow" | "red" | "kickoff" | "halftime" | "fulltime";
  team?: "home" | "away";
  player?: string;
}

// FeedKind: every kind of row the live play-by-play feed can show.
/** A single event in the live play-by-play feed. */
export type FeedKind =
  | "goal"
  | "shot"
  | "corner"
  | "yellow"
  | "red"
  | "sub"
  | "freekick"
  | "penalty"
  | "var"
  | "injury"
  | "kickoff"
  | "halftime"
  | "fulltime";

// FeedEvent: one feed row (a minute, a kind, a side and an optional detail text).
export interface FeedEvent {
  minute: number;
  kind: FeedKind;
  team?: "home" | "away";
  detail?: string; // e.g. shot outcome, free-kick type
}

// LineupPlayer: a starting player (shirt number, position id, optional name/photo/position) plus
// optional pitch GRID coordinates from API-Football used to place the dot on the pitch.
export interface LineupPlayer {
  number: number; // shirt number
  positionId: number;
  starter: boolean;
  name?: string;
  photo?: string;
  pos?: string; // e.g. "G", "D", "M", "F"
  gridX?: number; // X coordinate on the pitch (derived from API-Football grid)
  gridY?: number; // Y coordinate on the pitch (derived from API-Football grid)
}

// LiveDetail: everything decoded for a LIVE match (feed events, possession %, 'danger' share,
// shots, free kicks, substitutions, red cards, lineups, weather/pitch/venue, proof depth) plus
// where it came from.
/** Everything decoded from the TxLINE live event stream + validation. */
export interface LiveDetail {
  events: FeedEvent[];
  possession: { home: number; away: number }; // %
  danger: { home: number; away: number }; // high-danger possession share %
  shots: { home: number; away: number; onTargetHome: number; onTargetAway: number };
  freeKicks: { home: number; away: number };
  subs: { minute: number; team: "home" | "away"; inId: number; outId: number }[];
  redCards: { home: number; away: number };
  lineup?: { home: LineupPlayer[]; away: LineupPlayer[]; formationHome?: string; formationAway?: string };
  meta: { weather?: string; pitch?: string; venue?: string };
  /** Depth of the Merkle main-tree proof path (on-chain verifiability). */
  proofDepth?: number;
  // `source` makes the UI HONEST about provenance: espn / api-football = real third-party data;
  // txline = decoded from the TxLINE stream; synth = deterministic estimate (a last-resort
  // fallback).
  /**
   * Where this detail came from, so the UI can label it honestly:
   * `espn` / `api-football` = real third-party match data; `txline` = decoded
   * from the TxLINE live stream; `synth` = deterministically estimated
   * (out-of-window fallback only, never when real data is available).
   */
  source?: "espn" | "api-football" | "txline" | "synth";
}

// Fixture: THE central object - id, stage, venue, kickoff, status, minute, teams, score, odds,
// timeline events, and optional live-only / verification fields.
export interface Fixture {
  id: string;
  stage: string; // e.g. "Round of 32", "Quarter-final"
  venue: string;
  /** Scheduled kickoff (ISO). */
  kickoff: string;
  status: MatchStatus;
  /** Elapsed minutes when live/halftime/finished. */
  // minute is null for scheduled matches.
  minute: number | null;
  home: Team;
  away: Team;
  homeScore: number;
  awayScore: number;
  odds: Odds;
  events: MatchEvent[];
  // oddsHistory: normalised win-probability points over time (drives the momentum chart); live data
  // only.
  /**
   * Real win-probability history from the TxLINE odds time-series (live data
   * only). Each point is normalised implied probabilities at a moment in time,
   * so the momentum chart can show how the market actually moved.
   */
  oddsHistory?: { t: number; home: number; draw: number; away: number }[];
  // liveStats: cumulative corners and yellow cards, ordered [home, away] (tuple types = exactly two
  // numbers).
  /**
   * Real per-side secondary stats from the TxLINE score feed (live data only):
   * cumulative corners and yellow cards, ordered [home, away].
   */
  liveStats?: { corners: [number, number]; yellowCards: [number, number] };
  /** Rich real-time detail decoded from the TxLINE event stream (live only). */
  live?: LiveDetail;
  // verification: the on-chain anchor info (Solana signature / Merkle root / cluster / proof depth)
  // behind the 'Verified on-chain' badge.
  /**
   * On-chain verification anchor. Present once TxLINE has published this
   * fixture's data Merkle root to Solana. Lets us render a "verify on Solana"
   * proof for scores/results — the trust layer made visible.
   */
  verification?: {
    /** Solana tx signature carrying the Merkle root. */
    signature: string;
    /** Hex Merkle root of the data batch. */
    merkleRoot: string;
    /** Unix seconds of on-chain publication. */
    publishedAt: number;
    cluster: "mainnet-beta" | "devnet" | "testnet";
    /** Explicit explorer link (program account for live data); overrides the tx link. */
    explorerUrl?: string;
    /** Depth of the Merkle proof path (number of hashes to the on-chain root). */
    proofDepth?: number;
  };
}

// MatchResult: the final outcome used to SETTLE predictions.
/** Result used to settle predictions once a match is final. */
export interface MatchResult {
  fixtureId: string;
  homeScore: number;
  awayScore: number;
  outcome: "home" | "draw" | "away";
  totalGoals: number;
  finishedAt: string;
  verification?: Fixture["verification"];
}

// TxLineClient: the CONTRACT both providers implement: list fixtures (optionally by status), get
// one, get a final result, and say whether the data is 'mock' or 'live'.
export interface TxLineClient {
  /** All fixtures, optionally filtered by status. */
  getFixtures(status?: MatchStatus): Promise<Fixture[]>;
  getFixture(id: string): Promise<Fixture | null>;
  /** Final result for a finished fixture, or null if not yet final. */
  getResult(id: string): Promise<MatchResult | null>;
  /** Human label for where the data is coming from (shown in UI). */
  readonly source: "mock" | "live";
}
