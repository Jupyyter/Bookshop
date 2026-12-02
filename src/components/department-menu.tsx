"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { ChevronRightIcon, CloseIcon, MenuIcon } from "@/components/icons";

// The departments when the window is too narrow for the green bar of departments: one button with
// the menu icon. Click it (or, with a mouse, simply point at it) and the five departments appear,
// top to bottom. With a mouse on a wide enough window, pointing at a department shows its categories
// to its right; on a phone, tapping a department opens its categories in the same panel, with a way
// back.

type Department = { slug: string; name: string; categories: { slug: string; name: string }[] };
type Props = { departments: Department[]; links: { href: string; label: string }[] };

// A mouse, and room for a second column to the right of the list.
const flyOut = () => window.matchMedia("(hover: hover) and (min-width: 640px)").matches;

export function DepartmentMenu({ departments, links }: Props) {
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState<string | null>(null); // the department whose categories are showing
  const [drilled, setDrilled] = useState(false); // on a phone: the categories replace the list
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const panelId = useId();
  // Whether categories fly out to the right (a mouse) or open in place (a phone). Known only in the
  // browser, so the first render assumes the phone.
  const [mouse, setMouse] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(hover: hover) and (min-width: 640px)");
    const update = () => setMouse(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  function show(state: boolean) {
    window.clearTimeout(timer.current);
    setOpen(state);
    if (!state) {
      setShown(null);
      setDrilled(false);
    }
  }

  // Clicking anywhere else, or Escape, closes it.
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) show(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      show(false);
      button.current?.focus();
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const current = departments.find((department) => department.slug === shown) ?? null;

  return (
    <div
      ref={root}
      // With a mouse, pointing at the button opens the menu and leaving the whole menu closes it, each
      // after a moment, so a mouse just passing by doesn't flash it open.
      onPointerEnter={(event) => {
        if (event.pointerType !== "mouse" || !flyOut()) return;
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => setOpen(true), 120);
      }}
      onPointerLeave={(event) => {
        if (event.pointerType !== "mouse") return;
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => show(false), 250);
      }}
    >
      <button
        ref={button}
        type="button"
        onClick={() => show(!open)}
        aria-expanded={open}
        aria-controls={panelId}
        className="-ml-2 grid size-11 cursor-pointer place-items-center rounded-md text-white hover:bg-brand-dark"
      >
        {open ? <CloseIcon className="size-7" /> : <MenuIcon className="size-7" />}
        <span className="sr-only">{open ? "Close the menu" : "Departments and help"}</span>
      </button>

      <div
        id={panelId}
        hidden={!open}
        className="absolute inset-x-0 top-full z-40 max-h-[calc(100dvh-3.5rem)] overflow-y-auto border-b border-line bg-paper text-ink shadow-lift sm:right-auto sm:w-[19rem] sm:overflow-visible sm:rounded-br-lg sm:border-r"
      >
        {drilled && current ? (
          // A phone: one department's categories, in place of the list.
          <nav aria-label={current.name}>
            <button type="button" onClick={() => setDrilled(false)} className="flex min-h-12 w-full cursor-pointer items-center gap-2 border-b border-line px-4 text-[0.9375rem] font-semibold text-ink-soft">
              <ChevronRightIcon className="size-5 rotate-180" />
              All departments
            </button>
            <ul className="py-2">
              <li>
                <Link href={`/c/${current.slug}`} onClick={() => show(false)} className="block px-4 py-2.5 font-bold hover:bg-mist">
                  All of {current.name}
                </Link>
              </li>
              {current.categories.map((category) => (
                <li key={category.slug}>
                  <Link href={`/c/${category.slug}`} onClick={() => show(false)} className="block px-4 py-2.5 hover:bg-mist">
                    {category.name}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        ) : (
          <>
            <nav aria-label="Departments">
              <ul className="py-2">
                {departments.map((department) => (
                  <li key={department.slug} onPointerEnter={(event) => event.pointerType === "mouse" && flyOut() && setShown(department.slug)}>
                    <Link
                      href={`/c/${department.slug}`}
                      aria-expanded={mouse ? shown === department.slug : undefined}
                      onClick={(event) => {
                        // A phone: the first tap opens the department's categories instead of leaving.
                        if (!flyOut()) {
                          event.preventDefault();
                          setShown(department.slug);
                          setDrilled(true);
                        } else show(false);
                      }}
                      onFocus={() => flyOut() && setShown(department.slug)}
                      className={`flex min-h-12 items-center justify-between gap-3 px-4 text-base font-semibold ${shown === department.slug ? "bg-brand-tint" : "hover:bg-mist"}`}
                    >
                      {department.name}
                      <ChevronRightIcon className="size-5 text-muted" />
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
            <ul className="border-t border-line py-2 text-[0.9375rem]">
              {links.map((link) => (
                <li key={link.href}>
                  <Link href={link.href} onClick={() => show(false)} className="block px-4 py-2 text-ink-soft hover:bg-mist hover:text-ink">
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>

            {/* With a mouse: the categories of the department pointed at, to the right of the list. */}
            {current && (
              <div className="absolute top-0 left-full hidden min-h-full rounded-r-lg border border-l-0 border-line bg-paper py-3 shadow-lift sm:block">
                <p className="px-6 pt-1 pb-2">
                  <Link href={`/c/${current.slug}`} onClick={() => show(false)} className="font-serif text-lg font-semibold hover:underline">
                    {current.name}
                  </Link>
                </p>
                <ul className={`gap-x-2 px-3 ${current.categories.length > 16 ? "w-[40rem] columns-3 max-lg:w-[27rem] max-lg:columns-2" : current.categories.length > 7 ? "w-[27rem] columns-2" : "w-[15rem]"}`}>
                  {current.categories.map((category) => (
                    <li key={category.slug} className="break-inside-avoid">
                      <Link href={`/c/${category.slug}`} onClick={() => show(false)} className="block rounded-md px-3 py-2 text-[0.9375rem] hover:bg-mist hover:underline">
                        {category.name}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
