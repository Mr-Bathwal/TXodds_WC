// FILE: StatusBadge.tsx - the small status label of a match: live minute (with a pulsing dot), HT,
// FT, or the kickoff time.
import { cn } from "@/lib/utils";
// Type-only import of the Fixture model.
import type { Fixture } from "@/lib/txline";
// formatKickoff: 'in 25m' / '8:30 PM' text for scheduled matches.
import { formatKickoff } from "@/lib/format";

// Takes the whole fixture so the badge decides what to show from its status.
export function StatusBadge({ fixture, className }: { fixture: Fixture; className?: string }) {
  // Destructure only status and minute.
  const { status, minute } = fixture;

  // LIVE -> green 'minute'' with a pulsing dot.
  if (status === "live") {
    return (
      <span className={cn("inline-flex items-center gap-1.5 text-pitch font-semibold", className)}>
        {/* `.live-dot` = CSS pulse animation; &rsquo; renders the typographic apostrophe in */}
        {/* 67'. */}
        <span className="live-dot h-2 w-2 rounded-full bg-pitch" />
        {minute}&rsquo;
      </span>
    );
  }
  // HALF-TIME -> 'HT' in the accent colour.
  if (status === "halftime") {
    return <span className={cn("text-accent font-semibold", className)}>HT</span>;
  }
  // FINISHED -> 'FT' (full time) in muted colour.
  if (status === "finished") {
    return <span className={cn("text-muted font-medium", className)}>FT</span>;
  }
  // Default (scheduled/postponed) -> kickoff text. HONEST NOTE: a postponed match shows its kickoff
  // time too, there is no 'PP' label.
  return (
    <span className={cn("text-muted text-sm", className)}>{formatKickoff(fixture.kickoff)}</span>
  );
}
