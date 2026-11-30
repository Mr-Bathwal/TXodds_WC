// =====================================================================================
// FILE: src/components/landing/Reveal.tsx  -  SCROLL-INTO-VIEW ANIMATION WRAPPER (used on the
// landing page)
// =====================================================================================
// KEYWORDS: framer-motion ('motion/react'), whileInView, viewport={{ once: true }}, initial/animate
// states, custom cubic-bezier easing, delay prop for staggering.
// CROSS-Q: WHY once:true?  A: animate only the first time it scrolls in; re-triggering on every
// scroll would be distracting and costs work. WHY a wrapper component?  A: reuse one animation
// recipe on many blocks.
// 'use client': framer-motion animations run in the browser (they use effects/observers).
"use client";

// motion = framer-motion's animatable element factory; motion.div is a div that understands
// animation props.
import { motion } from "motion/react";

/** Scroll-into-view reveal with a soft rise — the immersive storytelling feel. */
// Props: children (what to animate), delay (seconds, for staggering lists), className (optional
// extra classes).
export function Reveal({
  children,
  // delay defaults to 0.
  delay = 0,
  className,
}: {
  children: React.ReactNode;
  delay?: number;
  className?: string;
}) {
  // Render an animated div.
  return (
    <motion.div
      // Pass through the caller's className.
      className={className}
      // Starting state: invisible and 28px lower.
      initial={{ opacity: 0, y: 28 }}
      // Target state when it enters the viewport: fully visible, original position.
      whileInView={{ opacity: 1, y: 0 }}
      // viewport: once = only the first time; margin -80px = wait until the element is 80px INSIDE
      // the viewport before triggering (feels more natural).
      viewport={{ once: true, margin: "-80px" }}
      // Transition: 0.7 s, optional delay, and an ease-out-expo-like cubic-bezier [0.22, 1, 0.36,
      // 1] for a soft rise.
      transition={{ duration: 0.7, delay, ease: [0.22, 1, 0.36, 1] }}
    >
      {/* Children are the content that gets revealed. */}
      {children}
    </motion.div>
  );
}
