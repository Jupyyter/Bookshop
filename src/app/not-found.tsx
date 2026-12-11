import Link from "next/link";

// A page that doesn't exist: a blank leaf, on the shop's endpaper.
export default function NotFound() {
  return (
    <main className="endpaper">
      <div className="wrap grid min-h-[28rem] place-items-center py-14 sm:py-20">
        <div className="bookplate max-w-xl text-center">
          <h1 className="page-title">Nothing printed on this page</h1>
          <p className="lead mx-auto">The book may have left our shelves, or the link has a typo in it. Try the search field at the top, or start from one of these.</p>
          <p className="mt-7 flex flex-wrap justify-center gap-3">
            <Link href="/" className="btn btn-primary">
              Go to the home page
            </Link>
            <Link href="/c/bestsellers" className="btn btn-secondary">
              Browse the bestsellers
            </Link>
          </p>
        </div>
      </div>
    </main>
  );
}
