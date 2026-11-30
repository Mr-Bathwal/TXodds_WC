// =====================================================================================
// FILE: src/components/ui/Tilt.tsx  -  3D CURSOR-TILT CARD WRAPPER (leans toward the mouse + moving
// light sheen)
// =====================================================================================
// KEYWORDS: useRef (direct DOM access), onMouseMove / onMouseLeave, getBoundingClientRect, CSS
// perspective + rotateX/rotateY transforms, radial-gradient sheen, will-change: transform.
// CROSS-Q: WHY refs and direct style writes instead of useState?  A: mouse move fires dozens of
// times per second; state would re-render React each time. Writing el.style.transform directly
// costs no re-renders. WHY CSS transforms (not JS animation)?  A: they run on the GPU compositor.
// 'use client': needs mouse events and refs.
"use client";

// useRef: holds DOM elements without causing re-renders.
import { useRef } from "react";
import { cn } from "@/lib/utils";

/**
 * 3D cursor-tilt wrapper: the element leans toward the pointer with a moving
 * light sheen, and eases back on leave. Gives every card a tactile, physical
 * feel. Pure CSS transforms — zero per-frame React re-renders.
 */
export function Tilt({
  children,
  className,
  // max = maximum tilt in degrees (default 7).
  max = 7,
}: {
  children: React.ReactNode;
  className?: string;
  max?: number;
}) {
  // ref -> the tilting card element.
  const ref = useRef<HTMLDivElement>(null);
  // sheen -> the highlight overlay element.
  const sheen = useRef<HTMLDivElement>(null);

  // onMove: runs on every mouse move over the card.
  function onMove(e: React.MouseEvent) {
    // The card element (null before mount).
    const el = ref.current;
    // Guard: do nothing if the ref isn't attached yet.
    if (!el) return;
    // Card's position/size on screen.
    const r = el.getBoundingClientRect();
    // Cursor position inside the card as a fraction 0..1 horizontally...
    const px = (e.clientX - r.left) / r.width; // 0..1
    // ...and vertically.
    const py = (e.clientY - r.top) / r.height;
    // rotateX tilts around the horizontal axis: cursor near the top (py small) -> positive tilt
    // (top leans away).
    const rx = (0.5 - py) * max;
    // rotateY: cursor to the right -> positive rotation.
    const ry = (px - 0.5) * max;
    // Apply a perspective(800px) 3D transform so the rotation looks 3D; translateZ(0) promotes it
    // to its own GPU layer.
    el.style.transform = `perspective(800px) rotateX(${rx}deg) rotateY(${ry}deg) translateZ(0)`;
    // Move the sheen too (if mounted).
    if (sheen.current) {
      // Make the highlight visible.
      sheen.current.style.opacity = "1";
      // A soft white radial gradient centred under the cursor (px/py converted to %).
      sheen.current.style.background = `radial-gradient(320px circle at ${px * 100}% ${py * 100}%, rgba(255,255,255,0.08), transparent 60%)`;
    }
  }

  // onLeave: ease back to flat and hide the highlight.
  function onLeave() {
    const el = ref.current;
    if (!el) return;
    // Reset the rotation (the CSS transition on the element animates the return).
    el.style.transform = "perspective(800px) rotateX(0deg) rotateY(0deg)";
    if (sheen.current) sheen.current.style.opacity = "0";
  }

  // The wrapper.
  return (
    <div
      // Attach the ref so onMove can read it.
      ref={ref}
      // React synthetic mouse events.
      onMouseMove={onMove}
      onMouseLeave={onLeave}
      // transition-transform + ease-out = smooth following; will-change-transform hints the browser
      // to optimise.
      className={cn("relative transition-transform duration-200 ease-out will-change-transform", className)}
      // preserve-3d keeps children in the 3D space.
      style={{ transformStyle: "preserve-3d" }}
    >
      {/* The sheen overlay: absolute, ignores pointer events, inherits the card's rounded */}
      {/* corners (rounded-[inherit]), hidden by default. */}
      <div
        ref={sheen}
        className="pointer-events-none absolute inset-0 z-10 rounded-[inherit] opacity-0 transition-opacity duration-300"
      />
      {/* The card's real content. */}
      {children}
    </div>
  );
}
