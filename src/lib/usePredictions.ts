// FILE: src/lib/usePredictions.ts - a React hook giving components the saved predictions + computed
// stats, and AUTO-SETTLING them.
// KEYWORDS: custom hook, useState + useEffect, window CustomEvent subscription
// ('matchpulse:predictions'), cleanup, useCallback, derived stats, effect that reacts to SWR data.
// 'use client': hooks + localStorage.
"use client";

// React hooks.
import { useCallback, useEffect, useState } from "react";
// Storage helpers: computeStats, loadPredictions, settlePending and types.
import {
  computeStats,
  loadPredictions,
  settlePending,
  type Prediction,
  type UserStats,
} from "@/lib/predictions";
// useFixtures = the SWR hook that polls /api/fixtures every ~5 s.
import { useFixtures } from "@/lib/hooks";

/** Reactive access to the user's predictions + stats, with auto-settlement. */
// Returns { predictions, stats, refresh }.
export function usePredictions(): { predictions: Prediction[]; stats: UserStats; refresh: () => void } {
  // Local copy of the predictions (starts empty so server and first client render match -
  // localStorage is only read after mount).
  const [predictions, setPredictions] = useState<Prediction[]>([]);
  // Fresh fixtures arrive here every few seconds.
  const { data } = useFixtures();

  // refresh re-reads localStorage; useCallback keeps one stable function identity.
  const refresh = useCallback(() => setPredictions(loadPredictions()), []);

  // On mount: load once, and subscribe to our own event so ANY change (from another component or
  // tab code) refreshes this list.
  useEffect(() => {
    refresh();
    window.addEventListener("matchpulse:predictions", refresh);
    // Cleanup: remove the listener on unmount.
    return () => window.removeEventListener("matchpulse:predictions", refresh);
  }, [refresh]);

  // AUTO-SETTLE: each time new fixture data arrives, grade pending predictions whose match has
  // finished (pays out wins, refunds voids) and refresh if anything changed.
  // Grade pending predictions whenever fresh fixtures arrive.
  useEffect(() => {
    if (data?.fixtures) {
      const { changed } = settlePending(data.fixtures);
      if (changed) refresh();
    }
  }, [data, refresh]);

  // Stats are computed from the current list on every render (cheap derived data).
  return { predictions, stats: computeStats(predictions), refresh };
}
