import Link from "next/link";
import { Logo } from "@/components/logo";
import { getDepartments } from "@/lib/books";
import { COLLECTIONS } from "@/lib/collections";
import { countryName } from "@/lib/countries";
import { CONTACT, SHOP_COUNTRY, SITE_NAME, SITE_TAGLINE } from "@/lib/site";

// The bottom of every page: how to reach the shop, and the links to everything. It is the site's
// back endpaper: a strip of the marbled paper at full strength along its top edge, and the rest
// printed on the same paper under a dark wash (see .endpaper in globals.css).
export async function SiteFooter() {
  const departments = await getDepartments();

  return (
    <footer className="mt-20 text-white print:hidden">
      <div className="endpaper-edge h-3" aria-hidden="true" />
      <div className="endpaper-dim">
        <div className="wrap grid grid-cols-2 gap-x-8 gap-y-10 py-12 lg:grid-cols-[1.5fr_1fr_1fr_1fr_1fr]">
          <div className="col-span-2 lg:col-span-1">
            <Link href="/" aria-label={`${SITE_NAME}, home`} className="inline-block">
              <Logo tone="night" />
            </Link>
            <p className="mt-3 max-w-xs text-[0.9375rem] text-white/75">
              {SITE_TAGLINE}, from our warehouse in {countryName(SHOP_COUNTRY)}.
            </p>

            <h2 className="mt-6 font-sans text-base font-bold tracking-normal">Customer service</h2>
            <dl className="mt-2 space-y-1 text-[0.9375rem]">
              <div>
                <dt className="sr-only">Email</dt>
                <dd>
                  <a href={`mailto:${CONTACT.email}`} className="underline decoration-white/40 underline-offset-2 hover:decoration-white">
                    {CONTACT.email}
                  </a>
                </dd>
              </div>
              <div>
                <dt className="sr-only">Phone</dt>
                <dd>
                  <a href={`tel:${CONTACT.phone.replace(/\s/g, "")}`} className="underline decoration-white/40 underline-offset-2 hover:decoration-white">
                    {CONTACT.phone}
                  </a>
                </dd>
              </div>
              <div>
                <dt className="sr-only">Opening hours</dt>
                <dd className="text-white/75">{CONTACT.hours}</dd>
              </div>
            </dl>
          </div>

          <FooterList title="Departments" links={departments.map((department) => ({ href: `/c/${department.slug}`, label: department.name }))} />
          <FooterList title="Collections" links={COLLECTIONS.map((collection) => ({ href: `/c/${collection.slug}`, label: collection.name }))} />
          <FooterList
            title="Your account"
            links={[
              { href: "/account", label: "Account" },
              { href: "/orders", label: "Orders and returns" },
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

        <div className="border-t border-white/15">
          <p className="wrap py-5 text-sm text-white/65">
            © {SITE_NAME}. Book information and reader ratings come from the Best Books Ever dataset;{" "}
            <Link href="/help#catalogue" className="underline decoration-white/40 underline-offset-2 hover:text-white hover:decoration-white">
              see the credits
            </Link>
            .
          </p>
        </div>
      </div>
    </footer>
  );
}

function FooterList({ title, links }: { title: string; links: { href: string; label: string }[] }) {
  return (
    <nav aria-label={title}>
      <h2 className="font-sans text-base font-bold tracking-normal">{title}</h2>
      <ul className="mt-3 space-y-2 text-[0.9375rem]">
        {/* Keyed by the label: two links may well go to the same page. */}
        {links.map((link) => (
          <li key={link.label}>
            <Link href={link.href} className="text-white/75 hover:text-white hover:underline">
              {link.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
