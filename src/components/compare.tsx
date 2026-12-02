"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useSyncExternalStore } from "react";
import { CloseIcon } from "@/components/icons";
import { MAX_COMPARE } from "@/lib/compare";

// The list of books picked for comparing. It lives in this browser's localStorage (no account
// needed, nothing sent to the server) and every Compare button and the tray at the bottom share it.

type Picked = { id: string; title: string };

const KEY = "bookshop-compare";
const CHANGED = "bookshop-compare-changed";
const NOTHING: Picked[] = [];

// useSyncExternalStore needs the SAME array back as long as nothing changed, or React re-renders
// forever. So remember the last text read from storage and the list made from it.
let last: { raw: string | null; list: Picked[] } = { raw: null, list: NOTHING };

function read(): Picked[] {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEY); // can throw (privacy modes, storage turned off)
  } catch {}
  if (raw === last.raw) return last.list;

  let list: Picked[] = [];
  try {
    const parsed: unknown = JSON.parse(raw ?? "[]");
    // Anything could be in storage (an older version, a curious user), so keep only valid entries.
    if (Array.isArray(parsed)) {
      list = parsed
        .filter((item): item is Picked => typeof item?.id === "string" && /^\d{1,12}$/.test(item.id) && typeof item?.title === "string")
        .slice(0, MAX_COMPARE);
    }
  } catch {}
  last = { raw, list };
  return list;
}

function write(list: Picked[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {}
  window.dispatchEvent(new Event(CHANGED)); // tell every component on this page
}

function subscribe(onChange: () => void) {
  window.addEventListener(CHANGED, onChange);
  window.addEventListener("storage", onChange); // changes made in other tabs
  return () => {
    window.removeEventListener(CHANGED, onChange);
    window.removeEventListener("storage", onChange);
  };
}

function useCompareList() {
  // On the server (and the first render in the browser) there is no localStorage: use an empty list.
  return useSyncExternalStore(subscribe, read, () => NOTHING);
}

const remove = (id: string) => write(read().filter((book) => book.id !== id));

function compareUrl(ids: string[]) {
  return `/compare?ids=${ids.join(",")}`;
}

// ---------- the button on book pages and the wishlist ----------

export function CompareToggle({ bookId, title }: { bookId: string; title: string }) {
  const list = useCompareList();
  const picked = list.some((book) => book.id === bookId);
  const full = list.length >= MAX_COMPARE;

  return (
    <label
      className={`inline-flex min-h-11 cursor-pointer items-center gap-2 text-[0.9375rem] font-semibold ${!picked && full ? "cursor-not-allowed text-muted" : ""}`}
      title={!picked && full ? `You can compare up to ${MAX_COMPARE} books` : undefined}
    >
      <input
        type="checkbox"
        checked={picked}
        disabled={!picked && full}
        onChange={() => (picked ? remove(bookId) : write([...read(), { id: bookId, title }]))}
        className="size-[1.125rem] accent-brand"
      />
      Compare
    </label>
  );
}

// ---------- the bar at the bottom of every page ----------

export function CompareTray() {
  const list = useCompareList();
  const pathname = usePathname();
  if (list.length === 0 || pathname === "/compare") return null;

  return (
    <>
      <div className="h-24 print:hidden" aria-hidden="true" /> {/* room, so the bar never covers the end of a page */}
      <div className="fixed inset-x-0 bottom-0 z-20 border-t-[3px] border-ink bg-paper shadow-lift print:hidden" role="region" aria-label="Books picked to compare">
        <div className="wrap flex flex-wrap items-center gap-2.5 py-3 text-[0.9375rem]">
          <span className="font-semibold">Compare</span>
          {list.map((book) => (
            <span key={book.id} className="tag max-w-52 py-0 pr-0.5 pl-3">
              <span className="truncate">{book.title}</span>
              <button type="button" onClick={() => remove(book.id)} aria-label={`Remove ${book.title} from the comparison`} className="grid size-8 cursor-pointer place-items-center rounded-full hover:bg-line">
                <CloseIcon className="size-3.5" />
              </button>
            </span>
          ))}
          <span className="ml-auto flex items-center gap-4">
            <button type="button" onClick={() => write([])} className="btn-text">
              Clear
            </button>
            {list.length >= 2 ? (
              <Link href={compareUrl(list.map((book) => book.id))} className="btn btn-primary btn-sm">
                Compare {list.length} books
              </Link>
            ) : (
              <span className="text-muted">Pick one more book</span>
            )}
          </span>
        </div>
      </div>
    </>
  );
}

// ---------- on the comparison page ----------

export function RemoveFromCompare({ bookId, ids }: { bookId: string; ids: string[] }) {
  const router = useRouter();
  return (
    <button
      type="button"
      onClick={() => {
        remove(bookId);
        const rest = ids.filter((id) => id !== bookId);
        router.replace(rest.length > 0 ? compareUrl(rest) : "/compare");
      }}
      className="btn-text"
    >
      Remove
    </button>
  );
}
