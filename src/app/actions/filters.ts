"use server";

import { type Facet, FILTER_KEYS, findFilterValues, getFilterOptions, parseListingQuery, type Scope } from "@/lib/listing";

// What the filters pop-up asks the server while it is open: the options with their numbers for
// the filters ticked so far, and the values matching what is typed in its search box. Both only
// read the catalogue. Everything arrives from the browser, so it is checked before use.

function readScope(input: unknown): Scope | null {
  if (!input || typeof input !== "object") return null;
  const { kind, q, slug, name } = input as Record<string, unknown>;
  const text = (value: unknown) => (typeof value === "string" && value.length > 0 && value.length <= 200 ? value : null);
  if (kind === "search" && text(q)) return { kind, q: text(q)! };
  if ((kind === "category" || kind === "collection") && text(slug)) return { kind, slug: text(slug)! };
  if ((kind === "author" || kind === "series") && text(name)) return { kind, name: text(name)! };
  return null;
}

// The same reading as the address bar: unknown filters and odd values are dropped.
function readFilters(input: unknown): Record<string, string[]> {
  if (!input || typeof input !== "object") return {};
  const params: Record<string, string[]> = {};
  for (const key of FILTER_KEYS) {
    const values = (input as Record<string, unknown>)[key];
    if (Array.isArray(values)) params[key] = values.filter((value): value is string => typeof value === "string");
  }
  return parseListingQuery(params).filters;
}

export async function loadFilterOptions(scope: unknown, filters: unknown): Promise<{ facets: Facet[]; total: number }> {
  const where = readScope(scope);
  if (!where) return { facets: [], total: 0 };
  return getFilterOptions(where, readFilters(filters));
}

export async function searchFilterValues(scope: unknown, filters: unknown, text: unknown): Promise<Facet[]> {
  const where = readScope(scope);
  if (!where || typeof text !== "string") return [];
  return findFilterValues(where, readFilters(filters), text);
}
