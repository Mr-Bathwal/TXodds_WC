/** Standard page container for the app (non-landing) routes. */
// Container: shared page wrapper for the NON-landing routes - centred (mx-auto), max-w-5xl,
// horizontal padding, and large top padding (pt-24) so content clears the fixed Header.
export function Container({ children }: { children: React.ReactNode }) {
  // pb-24 leaves room at the bottom; {children} = whatever the page puts inside.
  return <div className="mx-auto w-full max-w-5xl px-4 pb-24 pt-24">{children}</div>;
}
