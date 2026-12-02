import Link from "next/link";

export default function NotFound() {
  return (
    <main className="wrap py-20 text-center">
      <h1 className="page-title">We couldn&apos;t find that page</h1>
      <p className="lead mx-auto">The book may have left our shelves, or the link has a typo in it. Try the search field at the top, or start from one of these.</p>
      <p className="mt-7 flex flex-wrap justify-center gap-3">
        <Link href="/" className="btn btn-primary">
          Go to the home page
        </Link>
        <Link href="/c/bestsellers" className="btn btn-secondary">
          Browse the bestsellers
        </Link>
      </p>
    </main>
  );
}
