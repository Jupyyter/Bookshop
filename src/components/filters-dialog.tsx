"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { loadFilterOptions, searchFilterValues } from "@/app/actions/filters";
import { CheckIcon, CloseIcon, FilterIcon, SearchIcon } from "@/components/icons";
import { Modal, ModalFooter } from "@/components/modal";
import type { AppliedFilter, Facet, Scope } from "@/lib/listing";

// The "Filters" button above a list of books, and the pop-up it opens (built like the order review
// at the checkout). In the pop-up you tick filters from every group, see them collected under
// "Selected", search for a particular author or publisher, and watch the number of matching
// books change. Nothing happens to the page until "Show … books": that applies them all at once.

type Props = {
  scope: Scope;
  basePath: string; // "/c/fantasy", "/search"…
  keep: Record<string, string>; // parameters that stay in the address (the search words)
  sort: string;
  perPage: string; // "" for the default
  applied: AppliedFilter[];
};

const whole = new Intl.NumberFormat("en");
const keyOf = (key: string, value: string) => `${key}\u0000${value}`;

export function FiltersButton(props: Props) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="btn btn-secondary btn-sm" aria-haspopup="dialog">
        <FilterIcon className="size-4" />
        Filters
        {props.applied.length > 0 && (
          <span className="grid min-w-5 place-items-center rounded-full bg-brand px-1.5 text-xs font-bold text-white" aria-label={`${props.applied.length} in use`}>
            {props.applied.length}
          </span>
        )}
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Filters">
        <FiltersPanel {...props} onDone={() => setOpen(false)} />
      </Modal>
    </>
  );
}

function FiltersPanel({ scope, basePath, keep, sort, perPage, applied, onDone }: Props & { onDone: () => void }) {
  const router = useRouter();
  // What is ticked in the pop-up so far, with names ("Author", "Terry Pratchett") for the tags.
  const [chosen, setChosen] = useState(() => new Map(applied.map((filter) => [keyOf(filter.key, filter.value), filter])));
  const [options, setOptions] = useState<{ facets: Facet[]; total: number } | null>(null);
  const [text, setText] = useState("");
  const [found, setFound] = useState<{ text: string; facets: Facet[] } | null>(null);
  const [applying, setApplying] = useState(false);
  const [navigating, startNavigation] = useTransition();
  const firstLoad = useRef(true);

  // The same filters as the address bar holds them: { author: ["…"], lang: ["French"] }.
  const filters = useMemo(() => {
    const result: Record<string, string[]> = {};
    for (const filter of chosen.values()) (result[filter.key] ??= []).push(filter.value);
    for (const values of Object.values(result)) values.sort();
    return result;
  }, [chosen]);

  // The numbers next to the options, and the total, for what is ticked right now. A burst of
  // clicks asks once; an answer that arrives after a newer question is thrown away.
  useEffect(() => {
    let current = true;
    const delay = firstLoad.current ? 0 : 150;
    firstLoad.current = false;
    const timer = setTimeout(() => {
      loadFilterOptions(scope, filters).then((result) => current && setOptions(result));
    }, delay);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [scope, filters]);

  // The search box: matching authors, publishers, series and so on, from the whole list.
  const typed = text.trim();
  useEffect(() => {
    if (typed.length < 2) return;
    let current = true;
    const timer = setTimeout(() => {
      searchFilterValues(scope, filters, typed).then((facets) => current && setFound({ text: typed, facets }));
    }, 200);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [scope, filters, typed]);

  // "Show … books" applies the filters by going to their address. The pop-up closes once the new
  // page is there, so nobody looks at the old books in between.
  useEffect(() => {
    if (applying && !navigating) onDone();
  }, [applying, navigating, onDone]);

  function toggle(facet: Pick<Facet, "key" | "label">, option: { value: string; label: string }) {
    setChosen((current) => {
      const next = new Map(current);
      const key = keyOf(facet.key, option.value);
      if (next.has(key)) next.delete(key);
      else next.set(key, { key: facet.key, facet: facet.label, value: option.value, label: option.label });
      return next;
    });
  }

  function apply() {
    const params = new URLSearchParams(keep);
    for (const [key, values] of Object.entries(filters)) for (const value of values) params.append(key, value);
    if (sort) params.set("sort", sort);
    if (perPage) params.set("per", perPage);
    const query = params.toString();
    setApplying(true);
    startNavigation(() => router.push(query ? `${basePath}?${query}` : basePath));
  }

  const isChosen = (key: string, value: string) => chosen.has(keyOf(key, value));
  const searching = typed.length >= 2;
  const total = options?.total ?? null;

  // While searching: the short lists (prices, ages…) are searched here, the long ones on the server.
  const matches = useMemo(() => {
    if (!searching || !options) return [];
    const needle = typed.toLowerCase();
    const local = options.facets
      .filter((facet) => !found?.facets.some((group) => group.key === facet.key))
      .map((facet) => ({ ...facet, options: facet.options.filter((option) => option.label.toLowerCase().includes(needle)) }))
      .filter((facet) => facet.options.length > 0);
    const remote = found && found.text === typed ? found.facets : [];
    const order = options.facets.map((facet) => facet.key);
    return [...local, ...remote].sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
  }, [searching, options, found, typed]);

  return (
    <>
      <div className="space-y-5 px-5 py-5 sm:px-7">
        <label className="relative block">
          <span className="sr-only">Search the filters</span>
          <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-muted" />
          <input
            type="search"
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder="Find an author, a series…"
            className="field pl-10"
            autoComplete="off"
            enterKeyHint="search"
          />
        </label>

        <section aria-labelledby="filters-selected" className="rounded-lg bg-mist px-4 py-3">
          <div className="flex items-center justify-between gap-4">
            <h3 id="filters-selected" className="font-sans text-[0.9375rem] font-bold tracking-normal">
              Selected
            </h3>
            {chosen.size > 0 && (
              <button type="button" onClick={() => setChosen(new Map())} className="btn-text">
                Clear all
              </button>
            )}
          </div>
          {chosen.size === 0 ? (
            <p className="mt-1 text-sm text-muted">Nothing yet. Choose from the groups below; you can pick several.</p>
          ) : (
            <ul className="mt-2 flex flex-wrap gap-2">
              {[...chosen.values()].map((filter) => (
                <li key={keyOf(filter.key, filter.value)}>
                  <button type="button" onClick={() => toggle({ key: filter.key, label: filter.facet }, filter)} className="filter-tag bg-paper" aria-label={`Remove ${filter.facet}: ${filter.label}`}>
                    <span>
                      <span className="facet">{filter.facet}/</span>
                      {filter.label}
                    </span>
                    <CloseIcon className="size-4 text-ink-soft" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        {!options ? (
          <div className="space-y-5" aria-label="Loading the filters">
            {[0, 1, 2, 3].map((n) => (
              <div key={n} className="space-y-2">
                <div className="skeleton h-4 w-28" />
                <div className="skeleton h-9 w-full" />
              </div>
            ))}
          </div>
        ) : searching ? (
          matches.length === 0 ? (
            <p className="text-ink-soft">{found?.text === typed ? <>No filter matches &ldquo;{typed}&rdquo; here.</> : "Searching…"}</p>
          ) : (
            <Groups facets={matches} isChosen={isChosen} toggle={toggle} />
          )
        ) : (
          <Groups facets={options.facets} isChosen={isChosen} toggle={toggle} />
        )}
      </div>

      <ModalFooter>
        <button type="button" onClick={onDone} disabled={applying} className="btn btn-secondary">
          Cancel
        </button>
        <button type="button" onClick={apply} disabled={applying || total === 0} className="btn btn-primary min-w-48" aria-live="polite">
          {applying ? "Showing the books…" : total === null ? "Show the books" : total === 0 ? "No books match" : `Show ${whole.format(total)} ${total === 1 ? "book" : "books"}`}
        </button>
      </ModalFooter>
    </>
  );
}

function Groups({
  facets,
  isChosen,
  toggle,
}: {
  facets: Facet[];
  isChosen: (key: string, value: string) => boolean;
  toggle: (facet: Pick<Facet, "key" | "label">, option: { value: string; label: string }) => void;
}) {
  return (
    <div className="space-y-5">
      {facets.map((facet) => (
        <fieldset key={facet.key}>
          <legend className="mb-2 font-sans text-[0.9375rem] font-bold">{facet.label}</legend>
          <div className="flex flex-wrap gap-2">
            {facet.options.map((option) => {
              const pressed = isChosen(facet.key, option.value);
              return (
                <button key={option.value} type="button" aria-pressed={pressed} onClick={() => toggle(facet, option)} className="chip">
                  {pressed && <CheckIcon className="size-4" />}
                  {option.label}
                  <span className="count">{whole.format(option.count)}</span>
                </button>
              );
            })}
          </div>
        </fieldset>
      ))}
    </div>
  );
}
