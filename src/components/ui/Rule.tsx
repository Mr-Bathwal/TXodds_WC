/** Hairline divider between open page sections. */
// Rule: a thin divider; `.rule` is a custom CSS class (gradient hairline) in globals.css; the
// className prop only overrides the vertical margin (default my-14).
export function Rule({ className = "my-14" }: { className?: string }) {
  // Template-literal className = base class + caller-supplied extras.
  return <div className={`rule ${className}`} />;
}
