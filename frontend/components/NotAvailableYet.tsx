/** The one shared line for every panel whose feature is not built yet (D-02). */
export function NotAvailableYet({ display = "flex" }: { display?: string }) {
  return (
    <div className={`${display} flex-1 items-center justify-center p-4 text-xs text-muted`}>
      <span data-testid="not-available-yet">Not available yet</span>
    </div>
  );
}
