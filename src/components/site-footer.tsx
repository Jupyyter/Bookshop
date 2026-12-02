import Link from "next/link";
import { Logo } from "@/components/logo";
import { getDepartments } from "@/lib/books";
import { COLLECTIONS } from "@/lib/collections";
import { countryName } from "@/lib/countries";
import { CONTACT, SHOP_COUNTRY, SITE_NAME, SITE_TAGLINE } from "@/lib/site";

// The bottom of every page: how to reach the shop, and the links to everything.
export async function SiteFooter() {
  const departments = await getDepartments();

  return (
    <footer className="mt-16 border-t border-line bg-mist print:hidden">
      <div className="wrap grid gap-x-8 gap-y-10 py-10 sm:grid-cols-2 lg:grid-cols-[1.5fr_1fr_1fr_1fr_1fr]">
        <div>
          <Link href="/" aria-label={`${SITE_NAME}, home`}>
            <Logo />
          </Link>
          <p className="mt-3 max-w-xs text-[0.9375rem] text-ink-soft">
            {SITE_TAGLINE}, from our warehouse in {countryName(SHOP_COUNTRY)}.
          </p>

          <h2 className="mt-6 font-sans text-base font-bold tracking-normal">Customer service</h2>
          <dl className="mt-2 space-y-1 text-[0.9375rem]">
            <div>
              <dt className="sr-only">Email</dt>
              <dd>
                <a href={`mailto:${CONTACT.email}`} className="link">
                  {CONTACT.email}
                </a>
              </dd>
            </div>
            <div>
              <dt className="sr-only">Phone</dt>
              <dd>
                <a href={`tel:${CONTACT.phone.replace(/\s/g, "")}`} className="link">
                  {CONTACT.phone}
                </a>
              </dd>
            </div>
            <div>
              <dt className="sr-only">Opening hours</dt>
              <dd className="text-ink-soft">{CONTACT.hours}</dd>
            </div>
          </dl>
        </div>

        <FooterList title="Departments" links={departments.map((department) => ({ href: `/c/${department.slug}`, label: department.name }))} />
        <FooterList title="Collections" links={COLLECTIONS.map((collection) => ({ href: `/c/${collection.slug}`, label: collection.name }))} />
        <FooterList
          title="Your account"
          links={[
            { href: "/account", label: "Account" },
            { href: "/orders", label: "Orders and tracking" },
            { href: "/account", label: "Returns" },
            { href: "/wishlist", label: "Wishlist" },
            { href: "/compare", label: "Compare books" },
          ]}
        />
        <FooterList
          title="Help"
          links={[
            { href: "/help#delivery", label: "Delivery" },
            { href: "/help#returns", label: "Returns and refunds" },
            { href: "/help#payment", label: "Payment" },
            { href: "/help#contact", label: "Contact us" },
            { href: "/help#catalogue", label: "About the catalogue" },
          ]}
        />
      </div>

      <div className="border-t border-line">
        <p className="wrap py-5 text-sm text-muted">
          © {SITE_NAME}. Book information and reader ratings come from the Best Books Ever dataset;{" "}
          <Link href="/help#catalogue" className="link">
            see the credits
          </Link>
          .
        </p>
      </div>
    </footer>
  );
}

function FooterList({ title, links }: { title: string; links: { href: string; label: string }[] }) {
  return (
    <nav aria-label={title}>
      <h2 className="font-sans text-base font-bold tracking-normal">{title}</h2>
      <ul className="mt-3 space-y-2 text-[0.9375rem]">
        {links.map((link) => (
          <li key={link.href}>
            <Link href={link.href} className="text-ink-soft hover:text-ink hover:underline">
              {link.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
