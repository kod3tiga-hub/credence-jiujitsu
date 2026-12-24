/**
 * The app's opening screen while a page's code or the signed-in account is still loading: a pulse
 * circle and bar (pulse blocks are the one loading style). `App.tsx`,
 * `ProtectedRoute` and the update screen of `AppErrorFallback` all render this one.
 */
export function OpeningLoader({ label }: { label?: string }) {
  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-6" aria-busy="true" aria-label={label ?? "Loading"}>
      <div className="space-y-4 text-center">
        <div className="animate-pulse space-y-4">
          <div className="h-12 w-12 rounded-full bg-accent/20 mx-auto" />
          <div className="h-4 bg-accent/10 rounded w-32 mx-auto" />
        </div>
        {label && <p className="text-sm text-foreground/70">{label}</p>}
      </div>
    </div>
  );
}
