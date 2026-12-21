/**
 * A public page whose content is still loading (`/privacy`, `/terms`, `/schedule`): pulse blocks
 * in the shape of a page title over its rows - the app's one loading style, never a spinner.
 */
export function PublicPageLoading({ rows = 6 }: { rows?: number }) {
  return (
    <div className="min-h-[60vh] bg-background py-20" aria-busy="true" aria-label="Loading">
      <div className="container-custom animate-pulse space-y-4">
        <div className="mx-auto mb-10 h-12 w-2/3 max-w-md rounded-xl bg-muted/30" />
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="h-12 rounded-xl bg-muted/30" />
        ))}
      </div>
    </div>
  );
}
