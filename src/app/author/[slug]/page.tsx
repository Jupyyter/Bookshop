import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { Listing, ListingSkeleton } from "@/components/listing";
import { getAuthorBySlug } from "@/lib/books";

// Everything one author wrote that the shop has: /author/terry-pratchett

type Props = PageProps<"/author/[slug]">;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const author = await getAuthorBySlug((await params).slug);
  if (!author) return {};
  return { title: `Books by ${author.name}`, description: `All ${author.bookCount} books by ${author.name} in our shop, with prices and availability.` };
}

export default function AuthorPage({ params, searchParams }: Props) {
  return (
    <main className="wrap page">
      <Suspense fallback={<ListingSkeleton />}>
        <Author params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Author({ params, searchParams }: Pick<Props, "params" | "searchParams">) {
  const { slug } = await params;
  const author = await getAuthorBySlug(slug);
  if (!author) notFound();

  return (
    <>
      <Breadcrumbs trail={[{ href: `/author/${author.slug}`, label: author.name }]} />
      <h1 className="page-title mt-3">{author.name}</h1>
      <p className="lead">
        {author.bookCount === 1 ? "One book" : `${author.bookCount} books`} by this author in the shop.
      </p>
      <Listing scope={{ kind: "author", name: author.name }} basePath={`/author/${author.slug}`} searchParams={await searchParams} />
    </>
  );
}
