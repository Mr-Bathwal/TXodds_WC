// FILE: Flag.tsx - draws a country flag as an SVG image from flagcdn (e.g.
// https://flagcdn.com/br.svg) or a text chip when there is no flag code.
import { cn } from "@/lib/utils";

// WHY an image and not an emoji flag (cross-Q)?  A: Windows/Chromium render flag emoji as two
// letters; SVG looks the same everywhere.
/**
 * Crisp SVG country flag (flagcdn) with the 3-letter code as graceful alt text.
 * Avoids the Windows/Chromium flag-emoji fallback (which renders as letter pairs).
 */
// Props: iso = flagcdn code, code = 3-letter fallback/alt text, className = size overrides.
export function Flag({
  iso,
  code,
  className,
}: {
  iso: string;
  code: string;
  className?: string;
}) {
  // No mapped flag -> a code chip (no network request, no broken image).
  // No mapped flag → show a code chip instead of requesting a broken image.
  // `!iso` is true for ''.
  if (!iso) {
    return (
      // Chip: 4:3 aspect box with the code centred.
      <span
        // cn merges base classes with the caller's size classes.
        className={cn(
          "inline-flex aspect-[4/3] items-center justify-center rounded-[3px] bg-surface-2 text-[9px] font-bold text-muted ring-1 ring-white/10",
          className,
        )}
      >
        {/* Show the 3-letter code. */}
        {code}
      </span>
    );
  }
  // Normal case: an <img> from the CDN.
  return (
    // WHY plain <img> not next/image (cross-Q)?  A: remote tiny SVGs don't benefit from
    // optimisation and next/image would need remotePatterns config; the lint rule is switched off
    // for this line.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      // SVG URL built from the ISO code.
      src={`https://flagcdn.com/${iso}.svg`}
      // alt = the code (accessible text, shown if the image fails).
      alt={code}
      // loading='lazy': images below the fold load only when needed.
      loading="lazy"
      // Fixed 4:3 ratio, object-cover so every flag fills the same box.
      className={cn(
        "inline-block aspect-[4/3] rounded-[3px] object-cover shadow-sm ring-1 ring-white/10",
        className,
      )}
    />
  );
}
