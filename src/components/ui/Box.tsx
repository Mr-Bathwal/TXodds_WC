// FILE: Box.tsx - a reusable rounded 'card' wrapper (surface background, border, hover lift) used
// to group content.
import { ReactNode } from "react";
// cn merges the base card classes with the caller's className (tailwind-merge resolves conflicts,
// e.g. a caller p-2 beats p-4).
import { cn } from "@/lib/utils";

// BoxProps extends the native div props, so a caller can pass onClick, id, aria-* etc. and they are
// forwarded.
interface BoxProps extends React.HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
  className?: string;
  // noPadding: opt out of the default padding (for cards holding edge-to-edge content).
  noPadding?: boolean;
}

// Destructure our own props; `...props` collects everything else to forward to the <div>.
export function Box({ children, className, noPadding = false, ...props }: BoxProps) {
  return (
    // Render a div.
    <div
      // cn(base, conditional, caller).
      className={cn(
        "rounded-2xl border border-border/30 bg-surface/40 shadow-sm transition-all duration-300 hover:-translate-y-1.5 hover:border-white/10 hover:shadow-2xl hover:bg-surface/70",
        // `!noPadding && 'p-4 sm:p-6'`: applies padding only when noPadding is false.
        !noPadding && "p-4 sm:p-6",
        className
      )}
      // Spread remaining native props onto the element.
      {...props}
    >
      {/* Children rendered inside the card. */}
      {children}
    </div>
  );
}
