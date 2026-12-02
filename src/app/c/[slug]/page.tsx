import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { Listing, ListingSkeleton } from "@/components/listing";
import { findCategory, getDepartments } from "@/lib/books";
import { COLLECTIONS, findCollection } from "@/lib/collections";

// One page for every category (/c/fantasy), department (/c/fiction) and collection (/c/deals).

type Props = PageProps<"/c/[slug]">;

// The headings of all of them are built ahead of time; the books under them depend on the filters
// in the address bar, so those are looked up per visit.
export async function generateStaticParams() {
  // While developing nothing is built ahead of time anyway: one entry, without asking the database,
  // keeps the first visit to a category from waiting for the whole list.
  if (process.env.NODE_ENV === "development") return [{ slug: "fiction" }];
  const departments = await getDepartments();
  return [
    ...departments.flatMap((department) => [department.slug, ...department.categories.map((category) => category.slug)]),
    ...COLLECTIONS.map((collection) => collection.slug),
  ].map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const collection = findCollection(slug);
  if (collection) return { title: collection.name, description: collection.blurb };
  const category = await findCategory(slug);
  if (!category) return {};
  const inLanguage = category.parent?.slug === "world-languages";
  return {
    title: inLanguage ? `Books in ${category.name}` : category.name,
    description: `${new Intl.NumberFormat("en").format(category.bookCount)} ${inLanguage ? `books in ${category.name}` : `${category.name.toLowerCase()} books`}, with filters for price, language, author, cover type and more.`,
  };
}

export default function CategoryPage({ params, searchParams }: Props) {
  return (
    <main className="wrap page">
      <Suspense fallback={<ListingSkeleton />}>
        <Category params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Category({ params, searchParams }: Pick<Props, "params" | "searchParams">) {
  const { slug } = await params;

  const collection = findCollection(slug);
  if (collection) {
    return (
      <>
        <Breadcrumbs trail={[{ href: `/c/${collection.slug}`, label: collection.name }]} />
        <h1 className="page-title mt-3">{collection.name}</h1>
        <p className="lead">{collection.blurb}</p>
        <Suspense fallback={<ListingSkeleton />}>
          <Results scope={{ kind: "collection", slug }} basePath={`/c/${slug}`} searchParams={searchParams} />
        </Suspense>
      </>
    );
  }

  const category = await findCategory(slug);
  if (!category) notFound();
  const inLanguage = category.parent?.slug === "world-languages";

  return (
    <>
      <Breadcrumbs
        trail={[...(category.parent ? [{ href: `/c/${category.parent.slug}`, label: category.parent.name }] : []), { href: `/c/${category.slug}`, label: category.name }]}
      />
      <h1 className="page-title mt-3">{inLanguage ? `Books in ${category.name}` : category.name}</h1>

      <Suspense fallback={<ListingSkeleton />}>
        <Results scope={{ kind: "category", slug }} basePath={`/c/${slug}`} searchParams={searchParams} />
      </Suspense>
    </>
  );
}

// Only this part waits for the address bar (the filters, the sort, the page number).
async function Results({ scope, basePath, searchParams }: { scope: React.ComponentProps<typeof Listing>["scope"]; basePath: string; searchParams: Props["searchParams"] }) {
  return <Listing scope={scope} basePath={basePath} searchParams={await searchParams} />;
}
