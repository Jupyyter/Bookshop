import Link from "next/link";
import { cache, Suspense } from "react";
import { DepartmentMenu } from "@/components/department-menu";
import { DepartmentNav } from "@/components/department-nav";
import { CartIcon, HeartIcon, UserIcon } from "@/components/icons";
import { Logo } from "@/components/logo";
import { SearchBox } from "@/components/search-box";
import { getDepartments } from "@/lib/books";
import { readCart } from "@/lib/cart";
import { getCurrentUser } from "@/lib/session";
import { SITE_NAME } from "@/lib/site";

// The top of every page, in two versions; the window's width decides which one shows.
//
// Wide (1280px and up): one grid of three columns. Left: the logo, and under it, in the green bar,
// the five departments, each with a drop-down of its categories. Middle: the search field, pushed
// towards the right. Right: account, wishlist and cart. The green bar stays empty under the search.
//
// Narrower: a green bar with the menu button on the left (the departments, top to bottom), the
// name in the middle and account and cart on the right, and under it the search field across the
// whole width.
export async function SiteHeader() {
  const departments = (await getDepartments()).map((department) => ({
    slug: department.slug,
    name: department.name,
    categories: department.categories.map(({ slug, name }) => ({ slug, name })),
  })); // cached: the same menu for every visitor

  return (
    <header className="print:hidden">
      <a href="#content" className="btn btn-primary sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50">
        Skip to the page
      </a>

      {/* ---------- a wide window (1280px and up) ---------- */}
      <div className="hidden xl:block">
        <div className="bg-ink text-sm text-white">
          <nav aria-label="Help" className="wrap flex justify-end gap-5 py-1.5">
            {HELP_LINKS.map((link) => (
              <Link key={link.href} href={link.href} className="hover:underline">
                {link.label}
              </Link>
            ))}
          </nav>
        </div>

        {/* The bottom 2.75rem of this band is the green bar, painted across the whole window (see .masthead). */}
        <div className="masthead">
          <div className="wrap grid grid-cols-[minmax(max-content,1fr)_minmax(18rem,28rem)_auto] items-center gap-x-8 gap-y-4 pt-4">
            <Link href="/" aria-label={`${SITE_NAME}, home`} className="justify-self-start">
              <Logo />
            </Link>
            <SearchBox />
            <nav aria-label="Your account" className="flex items-center gap-1">
              {/* Who is signed in and what's in the cart depend on this visitor's cookies, so these two
                  wait inside Suspense while everything else in the header is ready at once. */}
              <Suspense fallback={<HeaderLink href="/sign-in" label="Account" icon={<UserIcon className="size-6" />} />}>
                <AccountLink />
              </Suspense>
              <HeaderLink href="/wishlist" label="Wishlist" icon={<HeartIcon className="size-6" />} />
              <HeaderLink href="/cart" label="Cart" icon={<CartIcon className="size-6" />} badge={<CartBadge />} />
            </nav>
            <DepartmentNav departments={departments} className="col-start-1 row-start-2" />
          </div>
        </div>
      </div>

      {/* ---------- a narrower window: the green bar holds the menu button, the name and the cart;
           the search field gets the whole width of the row under it ---------- */}
      <div className="xl:hidden">
        <div className="bg-brand text-white">
          <div className="wrap relative grid h-14 grid-cols-[1fr_auto_1fr] items-center gap-3">
            <DepartmentMenu departments={departments} links={[{ href: "/wishlist", label: "Wishlist" }, ...HELP_LINKS, { href: "/help#contact", label: "Contact us" }]} />
            <Link href="/" aria-label={`${SITE_NAME}, home`}>
              <Logo tone="light" />
            </Link>
            <nav aria-label="Your account" className="flex items-center justify-self-end">
              <Suspense fallback={<HeaderLink href="/sign-in" label="Account" icon={<UserIcon className="size-6" />} compact />}>
                <AccountLink compact />
              </Suspense>
              <HeaderLink href="/cart" label="Cart" icon={<CartIcon className="size-6" />} badge={<CartBadge />} compact />
            </nav>
          </div>
        </div>
        <div className="border-b border-line bg-mist">
          <div className="wrap py-2.5">
            <SearchBox compact />
          </div>
        </div>
      </div>
    </header>
  );
}

const HELP_LINKS = [
  { href: "/help", label: "Delivery and returns" },
  { href: "/orders", label: "Track an order" },
];

function CartBadge() {
  return (
    <Suspense fallback={null}>
      <CartCount />
    </Suspense>
  );
}

// An icon with its name under it. In the compact header (on the green bar), the icon alone in
// white; the name is still read out.
function HeaderLink({ href, label, icon, badge, title, compact = false }: { href: string; label: string; icon: React.ReactNode; badge?: React.ReactNode; title?: string; compact?: boolean }) {
  if (compact) {
    return (
      <Link href={href} title={title ?? label} className="grid size-11 place-items-center rounded-md text-white hover:bg-brand-dark">
        <span className="relative">
          {icon}
          {badge}
        </span>
        <span className="sr-only">{label}</span>
      </Link>
    );
  }
  return (
    <Link href={href} title={title} className="flex min-h-11 min-w-16 flex-col items-center justify-center gap-0.5 rounded-md px-2 py-1 hover:bg-mist">
      <span className="relative">
        {icon}
        {badge}
      </span>
      <span className="block max-w-20 truncate text-xs font-semibold">{label}</span>
    </Link>
  );
}

async function AccountLink({ compact = false }: { compact?: boolean }) {
  const user = await getCurrentUser();
  if (!user) return <HeaderLink href="/sign-in" label="Sign in" icon={<UserIcon className="size-6" />} compact={compact} />;
  // People who signed up here have a username; people who came in through Google have their name.
  const name = user.displayUsername || user.username || user.name.trim().split(/\s+/)[0] || "Account";
  return <HeaderLink href="/account" label={name} title={`Signed in as ${user.email}`} icon={<UserIcon className="size-6" />} compact={compact} />;
}

// Both headers show the count; cache() makes them share one look at the cart.
const readCartOnce = cache(readCart);

async function CartCount() {
  const cart = await readCartOnce();
  const count = cart.reduce((sum, item) => sum + item.quantity, 0);
  if (count === 0) return null;
  return (
    <span className="absolute -top-1.5 -right-2.5 grid h-5 min-w-5 place-items-center rounded-full bg-marker px-1 text-xs leading-none font-bold text-ink">
      {count}
      <span className="sr-only"> {count === 1 ? "book" : "books"} in your cart</span>
    </span>
  );
}
