import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Listing, ListingSkeleton } from "@/components/listing";
import { getDepartments } from "@/lib/books";

// Search results: /search?q=dune. The same filters as a category page, over whatever the words match.

type Props = PageProps<"/search">;

function wordsFrom(params: Awaited<Props["searchParams"]>): string {
  const q = params.q;
  return (Array.isArray(q) ? q[0] : (q ?? "")).trim().slice(0, 120);
}

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const q = wordsFrom(await searchParams);
  // Result pages are endless variations of each other: search engines should index the books, not these.
  return { title: q ? `Results for “${q}”` : "Search", robots: { index: false } };
}

export default function SearchPage({ searchParams }: Props) {
  return (
    <main className="wrap page">
      <Suspense fallback={<ListingSkeleton />}>
        <Results searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Results({ searchParams }: Pick<Props, "searchParams">) {
  const params = await searchParams;
  const q = wordsFrom(params);

  // No words, no list: the shop has far too many books to show "everything".
  if (q.length < 2) {
    return (
      <>
        <h1 className="page-title">Search the shop</h1>
        <p className="lead">Type a title, an author, a series or an ISBN in the search field above. Two letters are enough to start.</p>
        <WaysIn />
      </>
    );
  }

  return (
    <>
      <h1 className="page-title">
        Results for <q className="font-normal italic">{q}</q>
      </h1>
      <Listing
        scope={{ kind: "search", q }}
        basePath="/search"
        keep={{ q }}
        searchParams={params}
        emptyHint={
          <>
            <p className="notice">
              We found no book, author or series matching <strong>{q}</strong>. Check the spelling, or try fewer words: an author&apos;s surname or one word of the title is often
              enough.
            </p>
            <WaysIn />
          </>
        }
      />
    </>
  );
}

// When there is nothing to list, point at the doors into the shop instead of a dead end.
async function WaysIn() {
  const departments = await getDepartments();
  return (
    <div className="mt-8">
      <h2 className="section-title">Or browse a department</h2>
      <ul className="mt-4 flex flex-wrap gap-2">
        {departments.map((department) => (
          <li key={department.slug}>
            <Link href={`/c/${department.slug}`} className="btn btn-secondary">
              {department.name}
            </Link>
          </li>
        ))}
        <li>
          <Link href="/c/bestsellers" className="btn btn-secondary">
            Bestsellers
          </Link>
        </li>
      </ul>
    </div>
  );
}
