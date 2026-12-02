"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { setWishlisted } from "@/app/actions/wishlist";
import { HeartIcon } from "@/components/icons";

// The heart button on a book's page. `returnTo` is the page to come back to after signing in.
export function WishlistButton({ bookId, returnTo, initiallySaved, signedIn }: { bookId: string; returnTo: string; initiallySaved: boolean; signedIn: boolean }) {
  const [saved, setSaved] = useState(initiallySaved);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  // The wishlist belongs to an account, so guests are sent to sign in (and brought back here).
  if (!signedIn) {
    return (
      <Link href={`/sign-in?next=${encodeURIComponent(returnTo)}`} className="btn btn-secondary">
        <HeartIcon /> Save
      </Link>
    );
  }

  function toggle() {
    const wanted = !saved;
    setSaved(wanted); // show the change at once ("optimistic"); undo it below if the server says no
    setMessage(null);
    startTransition(async () => {
      try {
        const result = await setWishlisted(bookId, wanted);
        if ("saved" in result) setSaved(result.saved);
        else {
          setSaved(!wanted);
          setMessage("error" in result ? result.error : "Sign in to save books.");
        }
      } catch {
        setSaved(!wanted);
        setMessage("Could not reach the shop. Check your connection and try again.");
      }
    });
  }

  return (
    <span className="inline-flex flex-col">
      <button type="button" onClick={toggle} disabled={pending} aria-pressed={saved} className="btn btn-secondary">
        <HeartIcon filled={saved} className={`size-5 ${saved ? "text-sale" : ""}`} /> {saved ? "Saved" : "Save"}
      </button>
      {message && (
        <span role="alert" className="field-error">
          {message}
        </span>
      )}
    </span>
  );
}
