"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";

type Department = { slug: string; name: string; categories: { slug: string; name: string }[] };

const panelId = (slug: string) => `departments-${slug}`;

// Drop-downs need a mouse and a wide screen. On a phone the bar scrolls sideways instead, and a tap
// opens the department's page, where its categories are in the filters.
const canHover = () => window.matchMedia("(hover: hover) and (min-width: 1024px)").matches;
const isWide = () => window.matchMedia("(min-width: 1024px)").matches;

type Props = { departments: Department[]; className?: string };

// The five departments in the green bar. Pointing at one with the mouse opens a drop-down with its
// categories. From the keyboard, the down arrow opens it, the arrow keys move through it and Escape
// closes it. The department you are in is underlined in yellow.
export function DepartmentNav(props: Props) {
  // Which page this is (for the underline) is only known per visit, so the bar is first sent
  // without it, then marks the current department as soon as the address is known.
  return (
    <Suspense fallback={<DepartmentBar {...props} pathname={null} />}>
      <CurrentDepartmentBar {...props} />
    </Suspense>
  );
}

function CurrentDepartmentBar(props: Props) {
  return <DepartmentBar {...props} pathname={usePathname()} />;
}

function DepartmentBar({ departments, className = "", pathname }: Props & { pathname: string | null }) {
  // Which drop-down is open, and on which page. Following a link to another page closes it.
  const [open, setOpen] = useState<{ slug: string; on: string | null } | null>(null);
  const openSlug = open && open.on === pathname ? open.slug : null;
  const timer = useRef<number | undefined>(undefined);

  // Near the right edge of the window, an open drop-down slides left until all of it is visible.
  useLayoutEffect(() => {
    const panel = openSlug ? document.getElementById(panelId(openSlug)) : null;
    if (!panel) return;
    panel.style.translate = "";
    const overflow = panel.getBoundingClientRect().right - (document.documentElement.clientWidth - 16);
    if (overflow > 0) panel.style.translate = `${-Math.ceil(overflow)}px 0`;
  }, [openSlug]);

  function openSoon(slug: string) {
    window.clearTimeout(timer.current);
    // Moving along the bar from one open drop-down to the next switches at once. The first one waits a
    // moment, so a mouse crossing the bar on its way down the page doesn't flash a menu open.
    if (openSlug) setOpen({ slug, on: pathname });
    else timer.current = window.setTimeout(() => setOpen({ slug, on: pathname }), 120);
  }

  function closeSoon() {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setOpen(null), 200);
  }

  function close() {
    window.clearTimeout(timer.current);
    setOpen(null);
  }

  function openFromKeyboard(slug: string) {
    window.clearTimeout(timer.current);
    flushSync(() => setOpen({ slug, on: pathname })); // show it now, so its first link can take the focus
    document.getElementById(panelId(slug))?.querySelector<HTMLElement>("a")?.focus();
  }

  // Up and down arrows move through the categories of an open drop-down, wrapping round at the ends.
  function moveFocus(event: React.KeyboardEvent<HTMLElement>, slug: string) {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    const links = [...(document.getElementById(panelId(slug))?.querySelectorAll<HTMLElement>("a") ?? [])];
    const step = event.key === "ArrowDown" ? 1 : -1;
    const next = (links.indexOf(event.target as HTMLElement) + step + links.length) % links.length;
    links[next]?.focus();
  }

  return (
    <nav aria-label="Departments" className={className}>
      {/* -mx-3 lines the first department's text up with the logo above it. */}
      <ul className="-mx-3 flex h-11 overflow-x-auto [scrollbar-width:none] lg:overflow-visible">
        {departments.map((department) => {
          const isOpen = openSlug === department.slug;
          const onDepartment = pathname === `/c/${department.slug}`;
          const inDepartment = onDepartment || department.categories.some((category) => pathname === `/c/${category.slug}`);
          const count = department.categories.length;
          const columns = count > 16 ? "w-[42rem] columns-3" : count > 7 ? "w-[29rem] columns-2" : "w-[15rem]";

          return (
            <li
              key={department.slug}
              className="relative shrink-0"
              onPointerEnter={(event) => {
                if (event.pointerType === "mouse" && canHover()) openSoon(department.slug);
              }}
              onPointerLeave={(event) => {
                if (event.pointerType === "mouse") closeSoon();
              }}
              onBlur={(event) => {
                if (isOpen && !event.currentTarget.contains(event.relatedTarget as Node | null)) close();
              }}
              onKeyDown={(event) => {
                if (event.key === "Escape" && isOpen) {
                  close();
                  event.currentTarget.querySelector<HTMLElement>("a")?.focus();
                }
              }}
            >
              <Link
                href={`/c/${department.slug}`}
                aria-expanded={isOpen || undefined}
                aria-controls={panelId(department.slug)}
                aria-current={onDepartment ? "page" : inDepartment ? "true" : undefined}
                onClick={close}
                onKeyDown={(event) => {
                  if (event.key === "ArrowDown" && isWide()) {
                    event.preventDefault();
                    openFromKeyboard(department.slug);
                  }
                }}
                className={`flex h-11 items-center px-3 text-[0.9375rem] font-semibold whitespace-nowrap transition-colors ${
                  isOpen ? "bg-paper text-ink" : "text-white hover:bg-brand-dark"
                } ${inDepartment && !isOpen ? "shadow-[inset_0_-3px_0_var(--color-marker)]" : ""}`}
              >
                {department.name}
              </Link>

              <div id={panelId(department.slug)} hidden={!isOpen} className="absolute top-full left-0 z-30 rounded-b-lg border border-t-0 border-line bg-paper py-3 shadow-lift">
                <ul className={`${columns} gap-x-2 px-3`} onKeyDown={(event) => moveFocus(event, department.slug)}>
                  {department.categories.map((category) => (
                    <li key={category.slug} className="break-inside-avoid">
                      <Link href={`/c/${category.slug}`} onClick={close} className="block rounded-md px-3 py-2 text-[0.9375rem] text-ink hover:bg-mist hover:underline">
                        {category.name}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
