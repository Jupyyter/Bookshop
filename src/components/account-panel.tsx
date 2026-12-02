// One box of the account page: a title (with how many there are), the content, and its buttons
// ("See all", "+ Add") along the bottom. The boxes stand side by side, so each one is narrow: what is
// inside lays itself out by the box's own width (an @container), not the window's. Shared by the
// parts made on the server (orders, returns) and in the browser (addresses, cards).
export function AccountPanel({
  id,
  title,
  count,
  actions,
  className = "",
  children,
}: {
  id: string;
  title: string;
  count?: number;
  actions?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className={`@container panel flex min-w-0 scroll-mt-6 flex-col p-4 ${className}`}>
      <h2 id={`${id}-title`} className="border-b border-line pb-2 text-lg">
        {title}
        {count !== undefined && count > 0 && <span className="ml-2 font-sans text-sm font-semibold text-muted">{count}</span>}
      </h2>
      <div className="mt-3 flex-1">{children}</div>
      {actions && <div className="mt-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-t border-line pt-3">{actions}</div>}
    </section>
  );
}

// "+ Add": the small button at the bottom of a box.
export function AddButton({ label, onClick, type = "button", disabled }: { label: string; onClick?: () => void; type?: "button" | "submit"; disabled?: boolean }) {
  return (
    <button type={type} onClick={onClick} disabled={disabled} className="btn btn-secondary btn-sm ml-auto">
      <span aria-hidden="true" className="text-base leading-none">
        +
      </span>
      {label}
    </button>
  );
}
