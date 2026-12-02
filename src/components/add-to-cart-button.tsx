"use client"; // runs in the browser, because it reacts to clicks

import Link from "next/link";
import { useState, useTransition } from "react";
import { addToCart } from "@/app/actions/cart";
import { CartIcon, CheckIcon } from "@/components/icons";

// "Add to cart". Big on a book's page, compact under a book in a list.
export function AddToCartButton({ bookId, title, compact = false }: { bookId: string; title: string; compact?: boolean }) {
  const [isPending, startTransition] = useTransition();
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);

  function handleClick() {
    startTransition(async () => {
      try {
        setResult(await addToCart(bookId)); // runs on the server, like calling a function far away
      } catch {
        setResult({ ok: false, message: "Could not reach the shop. Check your connection and try again." });
      }
    });
  }

  if (compact) {
    return (
      <>
        <button type="button" onClick={handleClick} disabled={isPending} className="btn btn-add btn-sm btn-block" aria-label={`Add ${title} to cart`}>
          {result?.ok && !isPending ? <CheckIcon className="size-4" /> : <CartIcon className="size-4" />}
          {isPending ? "Adding…" : result?.ok ? "Added" : "Add to cart"}
        </button>
        {/* Announced to screen readers; shown only when something went wrong. */}
        <p role="status" className={result && !result.ok ? "field-error" : "sr-only"}>
          {result?.message}
        </p>
      </>
    );
  }

  return (
    <div>
      <button type="button" onClick={handleClick} disabled={isPending} className="btn btn-buy min-h-12 w-full px-8 text-base sm:w-auto">
        <CartIcon />
        {isPending ? "Adding…" : "Add to cart"}
      </button>
      <p role="status" className={`mt-2 text-[0.9375rem] ${result ? (result.ok ? "text-ok" : "font-medium text-sale") : "sr-only"}`}>
        {result?.message}{" "}
        {result?.ok && (
          <Link href="/cart" className="link font-semibold">
            View cart
          </Link>
        )}
      </p>
    </div>
  );
}
