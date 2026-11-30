// =====================================================================================
// FILE: src/components/providers/SmoothScroll.tsx  -  LENIS SMOOTH-SCROLL PROVIDER (inertial wheel
// scrolling)
// =====================================================================================
// KEYWORDS: Lenis library, requestAnimationFrame loop, useEffect with cleanup (cancelAnimationFrame
// + lenis.destroy), returns a Fragment so it adds no DOM node.
// CROSS-Q: WHY our own rAF loop?  A: Lenis needs lenis.raf(time) called every frame. WHY cleanup?
// A: otherwise a hidden loop keeps running after unmount (memory/CPU leak, double scrolling in dev
// StrictMode).
// 'use client': uses effects and browser APIs.
"use client";

import { useEffect } from "react";
// Lenis: smooth-scroll library that interpolates wheel scrolling.
import Lenis from "lenis";

/** Lenis-powered inertial smooth scrolling — the premium immersive feel. */
export function SmoothScroll({ children }: { children: React.ReactNode }) {
  // Effect with [] deps = start once on mount.
  useEffect(() => {
    // Create the Lenis instance.
    const lenis = new Lenis({
      // duration: how long (s) the scroll glide takes.
      duration: 1.1,
      // easing: exponential ease-out curve, 1.001 - 2^(-10t), capped at 1.
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      // smoothWheel: smooth the mouse wheel (touch scrolling stays native).
      smoothWheel: true,
    });
    // Holds the current animation-frame id so it can be cancelled.
    let raf = 0;
    // Frame callback: receives a high-resolution timestamp.
    const loop = (time: number) => {
      // Tell Lenis to advance its animation.
      lenis.raf(time);
      // Schedule the next frame -> a continuous loop.
      raf = requestAnimationFrame(loop);
    };
    // Kick off the first frame.
    raf = requestAnimationFrame(loop);
    // Cleanup function (runs on unmount).
    return () => {
      // Stop the loop.
      cancelAnimationFrame(raf);
      // Remove Lenis's listeners and styles.
      lenis.destroy();
    };
  }, []);

  // Render children untouched; the empty <>...</> fragment adds no wrapper element.
  return <>{children}</>;
}
