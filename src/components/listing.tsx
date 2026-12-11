import Link from "next/link";
import { GridBook } from "@/components/book-card";
import { FiltersButton } from "@/components/filters-dialog";
import { CloseIcon } from "@/components/icons";
import { SelectNav } from "@/components/select-nav";
import { getListing, type ListingQuery, PER_PAGE_CHOICES, parseListingQuery, type Scope, SORTS } from "@/lib/listing";

// What every page that lists books shows under its heading: the Filters button, the sort and
// per-page choices, the filters in use, the books and the page numbers. The page only says where
// to start (the "scope").
//
// The filters live in the address: "Hardcover" ticked is the same address with &cover=Hardcover,
// so any filtered view can be bookmarked or sent to a friend. They are chosen in a pop-up (see
// filters-dialog.tsx) and shown above the books as "Cover type/Hardcover" tags; each tag's ×
// is a plain link to the same address without it.

type SearchParams = Record<string, string | string[] | undefined>;

type Props = {
  scope: Scope;
  searchParams: SearchParams;
  basePath: string; // "/search", "/c/fantasy"…
  keep?: Record<string, string>; // parameters that must survive every click (the search words)
  emptyHint?: React.ReactNode; // shown when the starting set itself has no books
};

const whole = new Intl.NumberFormat("en");

export async function Listing({ scope, searchParams, basePath, keep = {}, emptyHint }: Props) {
  const query = parseListingQuery(searchParams);
  const listing = await getListing(scope, query);

  // Builds the address for "the current view, with these changes".
  function href(changes: Partial<ListingQuery>): string {
    const next = { ...query, ...changes };
    const params = new URLSearchParams(keep);
    for (const [key, values] of Object.entries(next.filters)) for (const value of values) params.append(key, value);
    if (next.sort) params.set("sort", next.sort);
    if (next.perPage !== PER_PAGE_CHOICES[0]) params.set("per", String(next.perPage));
    if (next.page > 1) params.set("page", String(next.page));
    const text = params.toString();
    return text ? `${basePath}?${text}` : basePath;
  }
  // Removing one filter always goes back to page 1 of the new result.
  function without(key: string, value: string): string {
    const values = (query.filters[key] ?? []).filter((v) => v !== value);
    const filters = { ...query.filters, [key]: values };
    if (values.length === 0) delete filters[key];
    return href({ filters, page: 1 });
  }

  const clearAll = href({ filters: {}, page: 1 });
  const sortChoices = scope.kind === "series" ? [{ value: "series", label: "Reading order" }, ...SORTS.filter((choice) => choice.value !== "smart")] : SORTS;

  if (listing.total === 0 && listing.applied.length === 0) {
    return <div className="mt-8">{emptyHint ?? <p className="notice">There are no books here yet.</p>}</div>;
  }

  return (
    <div className="mt-6">
      {listing.seeAlso.length > 0 && (
        <p className="mb-5 text-[0.9375rem] text-muted">
          See also{" "}
          {listing.seeAlso.map((link, index) => (
            <span key={link.href}>
              {index > 0 && ", "}
              <Link href={link.href} className="link font-semibold">
                {link.name}
              </Link>{" "}
              ({link.kind}, {whole.format(link.bookCount)} {link.bookCount === 1 ? "book" : "books"})
            </span>
          ))}
        </p>
      )}
      {listing.loose && <p className="notice mb-5">No book has all of those words, so here are the books that match some of them.</p>}

      {/* The controls and the filters in use form one block, closed off by a line; the books start
          under it. A chosen filter is a tag with an ×, which is a plain link to the same list
          without it. */}
      <div className="border-b border-line pb-4">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
          <p className="mr-auto text-[0.9375rem] text-ink-soft" role="status">
            <strong className="text-ink">{whole.format(listing.total)}</strong> {listing.total === 1 ? "book" : "books"}
            {listing.pageCount > 1 && `, page ${listing.page} of ${whole.format(listing.pageCount)}`}
          </p>
          <FiltersButton
            scope={scope}
            basePath={basePath}
            keep={keep}
            sort={query.sort}
            perPage={query.perPage === PER_PAGE_CHOICES[0] ? "" : String(query.perPage)}
            applied={listing.applied}
          />
          <SelectNav
            label="Sort by"
            value={listing.sort}
            options={sortChoices.map((choice) => ({ value: choice.value, label: choice.label, href: href({ sort: choice.value, page: 1 }) }))}
          />
          <SelectNav
            label="Per page"
            value={String(listing.perPage)}
            options={PER_PAGE_CHOICES.map((size) => ({ value: String(size), label: String(size), href: href({ perPage: size, page: 1 }) }))}
          />
        </div>

        {listing.applied.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-dashed border-line pt-3">
            <span className="text-sm font-semibold text-ink-soft">Filtered by</span>
            <ul className="flex flex-wrap items-center gap-2" aria-label="Filters in use">
              {listing.applied.map((filter) => (
                <li key={`${filter.key}=${filter.value}`}>
                  <Link href={without(filter.key, filter.value)} prefetch={false} rel="nofollow" className="filter-tag" aria-label={`Remove the filter ${filter.facet}: ${filter.label}`}>
                    <span>
                      <span className="facet">{filter.facet}/</span>
                      {filter.label}
                    </span>
                    <CloseIcon className="size-4 text-ink-soft" />
                  </Link>
                </li>
              ))}
            </ul>
            {listing.applied.length > 1 && (
              <Link href={clearAll} prefetch={false} rel="nofollow" className="btn-text">
                Clear all
              </Link>
            )}
          </div>
        )}
      </div>

      {listing.total === 0 ? (
        <p className="notice mt-6">
          No books match all of these filters together.{" "}
          <Link href={clearAll} className="link font-semibold">
            Clear the filters
          </Link>{" "}
          or untick one of them.
        </p>
      ) : listing.books.length === 0 ? (
        <p className="notice mt-6">
          There is no page {listing.page}.{" "}
          <Link href={href({ page: 1 })} className="link font-semibold">
            Back to the first page
          </Link>
        </p>
      ) : (
        <ul className="mt-8 grid grid-cols-2 gap-x-5 gap-y-10 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
          {listing.books.map((book) => (
            <li key={book.id} className="flex">
              <GridBook book={book} />
            </li>
          ))}
        </ul>
      )}

      <Pagination page={listing.page} pageCount={listing.pageCount} href={(page) => href({ page })} />
    </div>
  );
}

// ---------- page numbers ----------

function Pagination({ page, pageCount, href }: { page: number; pageCount: number; href: (page: number) => string }) {
  if (pageCount <= 1) return null;

  // First, last, and the pages around the current one; gaps become "…".
  const wanted = [...new Set([1, page - 1, page, page + 1, pageCount])].filter((n) => n >= 1 && n <= pageCount).sort((a, b) => a - b);
  const cell = "grid min-h-11 min-w-11 place-items-center rounded-md px-3 font-semibold";

  return (
    <nav aria-label="Pages" className="mt-10 flex flex-wrap items-center justify-center gap-1.5">
      {page > 1 && (
        <Link href={href(page - 1)} prefetch={false} rel="prev" className={`${cell} border border-ink/25 hover:border-ink`}>
          Previous
        </Link>
      )}
      {wanted.map((n, index) => (
        <span key={n} className="flex items-center gap-1.5">
          {index > 0 && n - wanted[index - 1] > 1 && (
            <span className="px-1 text-muted" aria-hidden="true">
              …
            </span>
          )}
          {n === page ? (
            <span className={`${cell} bg-ink text-white`} aria-current="page">
              <span className="sr-only">Page </span>
              {n}
            </span>
          ) : (
            <Link href={href(n)} prefetch={false} className={`${cell} hover:bg-mist`}>
              <span className="sr-only">Page </span>
              {n}
            </Link>
          )}
        </span>
      ))}
      {page < pageCount && (
        <Link href={href(page + 1)} prefetch={false} rel="next" className={`${cell} border border-ink/25 hover:border-ink`}>
          Next
        </Link>
      )}
    </nav>
  );
}

// Grey boxes in the shape of the results, shown while the books are being looked up.
export function ListingSkeleton() {
  return (
    <div className="mt-6" aria-hidden="true">
      <div className="skeleton h-10" />
      <div className="mt-6 grid grid-cols-2 gap-x-5 gap-y-10 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
        {Array.from({ length: 12 }, (_, index) => (
          <div key={index}>
            <div className="cover skeleton" />
            <div className="skeleton mt-3 h-4" />
            <div className="skeleton mt-2 h-4 w-2/3" />
          </div>
        ))}
      </div>
    </div>
  );
}
