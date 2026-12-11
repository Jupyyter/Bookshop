"use client";

import Form from "next/form";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useId, useRef, useState } from "react";
import { SearchIcon } from "@/components/icons";
import type { Suggestion } from "@/lib/suggest";

// The search field in the header. While someone types, it offers matching series, authors,
// categories and books underneath ("Series: One Piece"); arrow keys move through them and Enter
// opens one. Submitting the field itself goes to /search?q=…, which also works before the page's
// JavaScript has loaded.

type Props = { compact?: boolean; className?: string };

function SearchForm({ q, compact = false, className = "" }: Props & { q: string }) {
  const router = useRouter();
  const listId = useId();
  const inputId = useId();
  const [value, setValue] = useState(q);
  const [items, setItems] = useState<Suggestion[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const typing = useRef(false); // only suggest after the visitor typed, not for the value a page put there

  // Ask for suggestions a moment after the last key press; an older answer never replaces a newer one.
  const typed = value.trim();
  useEffect(() => {
    if (!typing.current || typed.length < 2) {
      setItems([]);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(`/api/suggest?q=${encodeURIComponent(typed)}`, { signal: controller.signal });
        const { suggestions } = (await response.json()) as { suggestions: Suggestion[] };
        setItems(suggestions);
        setActive(-1);
        setOpen(true);
      } catch {
        // aborted by the next key press, or offline: the field still searches normally
      }
    }, 140);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [typed]);

  const shown = open && items.length > 0;

  function go(item: Suggestion) {
    setOpen(false);
    router.push(item.href);
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" && items.length > 0) {
      event.preventDefault();
      setOpen(true);
      setActive((index) => (index + 1) % items.length);
    } else if (event.key === "ArrowUp" && shown) {
      event.preventDefault();
      setActive((index) => (index <= 0 ? items.length - 1 : index - 1));
    } else if (event.key === "Enter" && shown && active >= 0) {
      event.preventDefault(); // open the highlighted suggestion instead of searching
      go(items[active]);
    } else if (event.key === "Escape" && shown) {
      event.preventDefault();
      setOpen(false);
    }
  }

  return (
    <Form action="/search" role="search" className={`relative flex ${className}`} onSubmit={() => setOpen(false)}>
      <label htmlFor={inputId} className="sr-only">
        Search the shop
      </label>
      <input
        id={inputId}
        name="q"
        type="search"
        value={value}
        onChange={(event) => {
          typing.current = true;
          setValue(event.target.value);
        }}
        onKeyDown={onKeyDown}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        placeholder="What are you looking for?"
        autoComplete="off"
        enterKeyHint="search"
        maxLength={120}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={shown}
        aria-controls={listId}
        aria-activedescendant={shown && active >= 0 ? `${listId}-${active}` : undefined}
        // The wide header's field is a little lower while it sits in the green bar stuck at the top,
        // and shows the keyboard in yellow there (green on green wouldn't show).
        className={compact ? "field bg-paper pr-12" : "field rounded-r-none border-r-0 group-data-[stuck]/header:min-h-9 group-data-[stuck]/header:border-transparent group-data-[stuck]/header:focus:outline-marker focus:relative"}
      />
      {compact ? (
        // The compact header: the magnifier sits inside the field, at its right end.
        <button type="submit" className="absolute top-1/2 right-1 grid size-10 -translate-y-1/2 cursor-pointer place-items-center rounded-md text-ink hover:bg-mist" aria-label="Search">
          <SearchIcon className="size-5" />
        </button>
      ) : (
        // In the green bar, a darker green button with just the magnifier.
        <button
          type="submit"
          className="btn btn-primary rounded-l-none px-4 group-data-[stuck]/header:min-h-9 group-data-[stuck]/header:bg-brand-dark group-data-[stuck]/header:px-3 group-data-[stuck]/header:hover:bg-ink"
          aria-label="Search"
        >
          <SearchIcon />
          <span className="group-data-[stuck]/header:hidden">Search</span>
        </button>
      )}

      <ul
        id={listId}
        role="listbox"
        aria-label="Suggestions"
        hidden={!shown}
        className="absolute inset-x-0 top-full z-50 mt-1.5 max-h-[min(28rem,70dvh)] overflow-y-auto rounded-lg border border-line bg-paper py-1.5 shadow-lift"
      >
        {items.map((item, index) => (
          <li
            key={item.href}
            id={`${listId}-${index}`}
            role="option"
            aria-selected={index === active}
            // mousedown, not click: a click would first blur the field and close the list.
            onMouseDown={(event) => {
              event.preventDefault();
              go(item);
            }}
            onMouseMove={() => setActive(index)}
            className={`flex cursor-pointer items-baseline gap-2 px-3.5 py-2 text-[0.9375rem] ${index === active ? "bg-brand-tint" : ""} ${
              index > 0 && items[index - 1].kind !== item.kind ? "mt-1 border-t border-line pt-2.5" : ""
            }`}
          >
            <span className="shrink-0 text-muted">{item.kind}:</span>
            <span className="min-w-0 flex-1 truncate font-semibold text-ink">{item.label}</span>
            {item.detail && <span className="max-w-[40%] shrink-0 truncate text-sm text-muted">{item.detail}</span>}
          </li>
        ))}
      </ul>
    </Form>
  );
}

// Reads what was searched from the address bar, so the field keeps showing it on the results page.
function CurrentSearch(props: Props) {
  const params = useSearchParams();
  const q = params.get("q") ?? "";
  return <SearchForm key={q} q={q} {...props} />; // a new search (or leaving the results) resets the field
}

// `compact`: the version in the narrow header, a white field across the whole row.
// `className`: for where the header places it.
export function SearchBox(props: Props) {
  // The address bar is only known once a visitor asks for the page; until then, the empty field.
  return (
    <Suspense fallback={<SearchForm q="" {...props} />}>
      <CurrentSearch {...props} />
    </Suspense>
  );
}
