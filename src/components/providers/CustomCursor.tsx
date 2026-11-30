// =====================================================================================
// FILE: src/components/providers/CustomCursor.tsx  -  GLOWING TRAILING CURSOR (desktop mouse only)
// =====================================================================================
// KEYWORDS: useRef + direct style mutation (no re-renders), requestAnimationFrame loop, linear
// interpolation (lerp: x += (target - x) * 0.18) for the trailing 'lag', element.closest() to
// detect hover over links/buttons, matchMedia('(pointer: coarse)') to skip touch devices, effect
// cleanup.
// CROSS-Q: WHY not state?  A: it updates every frame; DOM writes avoid re-rendering. WHY skip
// coarse pointers?  A: phones/tablets have no mouse cursor to replace.
// 'use client': needs window and effects.
"use client";

import { useEffect, useRef } from "react";

// Component draws one fixed <div class='cursor-glow'> and moves it manually.
/** Trailing glow cursor (desktop pointers only). Grows over interactive targets. */
export function CustomCursor() {
  // ref -> the cursor element.
  const ref = useRef<HTMLDivElement>(null);

  // Everything runs in an effect (browser-only APIs).
  useEffect(() => {
    // Touch/coarse pointer devices: bail out (no cursor to draw).
    if (window.matchMedia("(pointer: coarse)").matches) return;
    // The element (null-check for safety).
    const el = ref.current;
    if (!el) return;

    // x,y = where the glow IS now (starts at the screen centre).
    let x = window.innerWidth / 2;
    let y = window.innerHeight / 2;
    // tx,ty = where the mouse IS (target).
    let tx = x;
    let ty = y;

    // mousemove handler: just record the target and size the glow.
    const onMove = (e: MouseEvent) => {
      // Update the target to the mouse position.
      tx = e.clientX;
      ty = e.clientY;
      // The element under the pointer.
      const target = e.target as HTMLElement;
      // closest(...) walks up the tree: is the pointer over a link/button/input or role=button?
      const interactive = target.closest("a, button, input, [role='button']");
      // Bigger glow (44px) over interactive things, else 26px.
      el.style.width = interactive ? "44px" : "26px";
      el.style.height = interactive ? "44px" : "26px";
    };
    // Register the listener (removed in cleanup).
    window.addEventListener("mousemove", onMove);

    // Animation-frame id for cancelling.
    let raf = 0;
    // Per-frame loop.
    const loop = () => {
      // Move 18% of the remaining distance toward the target each frame = easing / trailing lag
      // (lerp).
      x += (tx - x) * 0.18;
      y += (ty - y) * 0.18;
      // Position with translate(x,y); translate(-50%,-50%) centres the glow on the point.
      el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`;
      // Schedule the next frame.
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);

    // Cleanup on unmount.
    return () => {
      // Remove the mousemove listener.
      window.removeEventListener("mousemove", onMove);
      // Stop the animation loop.
      cancelAnimationFrame(raf);
    };
  }, []);

  // The glow element; aria-hidden because it is decorative; styling lives in globals.css (.cursor-
  // glow).
  return <div ref={ref} className="cursor-glow" aria-hidden />;
}
