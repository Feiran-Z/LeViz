export function RouteFallback() {
  return (
    <main
      className="flex min-h-full items-center justify-center bg-page px-6 py-16"
      role="status"
      aria-live="polite"
    >
      <p className="text-sm text-secondary">Loading…</p>
    </main>
  );
}
