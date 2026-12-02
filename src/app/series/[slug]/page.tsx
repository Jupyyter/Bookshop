import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { Listing, ListingSkeleton } from "@/components/listing";
import { getSeriesBySlug } from "@/lib/books";

// A series in reading order: /series/discworld

type Props = PageProps<"/series/[slug]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const series = await getSeriesBySlug((await params).slug);
  if (!series) return {};
  return { title: `${series.name} series`, description: `The ${series.name} series in reading order: ${series.bookCount} books, with prices and availability.` };
}

export default function SeriesPage({ params, searchParams }: Props) {
  return (
    <main className="wrap page">
      <Suspense fallback={<ListingSkeleton />}>
        <Series params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Series({ params, searchParams }: Pick<Props, "params" | "searchParams">) {
  const { slug } = await params;
  const series = await getSeriesBySlug(slug);
  if (!series) notFound();

  return (
    <>
      <Breadcrumbs trail={[{ href: `/series/${series.slug}`, label: `${series.name} series` }]} />
      <h1 className="page-title mt-3">{series.name}</h1>
      <p className="lead">
        {series.bookCount === 1 ? "One book of this series is" : `${series.bookCount} books of this series are`} in the shop.
      </p>
      <Listing scope={{ kind: "series", name: series.name }} basePath={`/series/${series.slug}`} searchParams={await searchParams} />
    </>
  );
}
