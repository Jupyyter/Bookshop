import type { Metadata } from "next";
import Link from "next/link";
import { countryName } from "@/lib/countries";
import { DELIVERY, deliveryTime, formatPrice, SUPPLIER_WAIT } from "@/lib/pricing";
import { DEMO_SPEED, duration, within } from "@/lib/speed";
import { RETURN_WINDOW_DAYS } from "@/lib/return-rules";
import { CONTACT, DELIVERY_SERVICE, SHOP_COUNTRY, SITE_NAME } from "@/lib/site";

export const metadata: Metadata = {
  title: "Delivery, returns and payment",
  description: `How ${SITE_NAME} delivers, what it costs, how to return a book and how payment works.`,
};

const SECTIONS = [
  { id: "delivery", title: "Delivery", Body: Delivery },
  { id: "returns", title: "Returns and refunds", Body: Returns },
  { id: "payment", title: "Payment", Body: Payment },
  { id: "contact", title: "Contact us", Body: Contact },
  { id: "catalogue", title: "About the catalogue", Body: Catalogue },
];

// Every number on this page comes from the same constants the checkout and the delivery planner
// use, so the help text can't drift away from what the shop actually does.
export default function HelpPage() {
  return (
    <main className="wrap page">
      <h1 className="page-title">Delivery, returns and payment</h1>
      <p className="lead">The short version of how the shop works. Your order page always shows where your own parcel is.</p>

      <nav aria-label="On this page" className="mt-6 flex flex-wrap gap-2">
        {SECTIONS.map(({ id, title }) => (
          <a key={id} href={`#${id}`} className="tag min-h-9 px-3.5 text-[0.9375rem] text-ink hover:bg-brand-tint">
            {title}
          </a>
        ))}
      </nav>

      {SECTIONS.map(({ id, title, Body }) => (
        <section key={id} id={id} className="mt-12" aria-labelledby={`${id}-title`}>
          <h2 id={`${id}-title`} className="section-title border-b-[3px] border-ink pb-2">
            {title}
          </h2>
          <div className="mt-4 max-w-[68ch] space-y-4 text-ink-soft">
            <Body />
          </div>
        </section>
      ))}
    </main>
  );
}

function Delivery() {
  return (
    <>
      <p>
        We deliver to more than 200 countries with our own service, {DELIVERY_SERVICE}, from our warehouse in {countryName(SHOP_COUNTRY)}. What it costs and how long it takes
        depends on where the parcel goes; the checkout shows the price and the arrival day for your address before you pay.
      </p>
      <p>
        Times are in working days, Monday to Friday. Orders paid by 14:00 (16:00 for express), Bucharest time, leave our warehouse the same day; later orders, and
        orders placed at the weekend, leave the next working day. Our drivers deliver between 10:00 and 17:00.
      </p>
      {DEMO_SPEED && (
        <p className="notice">Deliveries and returns on this copy of the shop are sped up for testing: a working day passes in about a minute.</p>
      )}
      <div className="-mx-1 overflow-x-auto px-1">
        <table className="w-full min-w-[34rem] text-left">
          <thead>
            <tr className="border-b border-ink text-muted">
              <th className="py-2 font-semibold">Delivery to</th>
              <th className="py-2 pl-3 font-semibold">Standard</th>
              <th className="py-2 pl-3 font-semibold">Express</th>
            </tr>
          </thead>
          <tbody>
            {(["home", "europe", "world"] as const).map((zone) => {
              const { name, standard, express } = DELIVERY[zone];
              return (
                <tr key={zone} className="border-b border-line align-top">
                  <th scope="row" className="py-2.5 font-semibold text-ink">
                    {name}
                  </th>
                  <td className="py-2.5 pl-3">
                    {formatPrice(standard.cents)}, {within(deliveryTime(zone, "standard"))}
                    {standard.freeFromCents !== null && <span className="block text-sm text-muted">Free from {formatPrice(standard.freeFromCents)}</span>}
                  </td>
                  <td className="py-2.5 pl-3">
                    {formatPrice(express.cents)}, {within(deliveryTime(zone, "express"))}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p>
        Outside the European Union, a parcel crosses a customs border, and your country may charge import tax or duty when it arrives. Those charges are set by your country and
        paid there, to the delivery service or the post office, not to us.
      </p>
      <p>
        A book marked <strong>In stock</strong> is on our shelves and is packed within a day. A book marked <strong>Ships in 3–5 working days</strong> is ordered from the publisher
        when you buy it, which adds about {SUPPLIER_WAIT}; if your order has one, the whole parcel waits for it and the dates at the checkout already say so.
      </p>
      <p>
        Once your order is paid you can follow it step by step, with every scan of the parcel, from{" "}
        <Link href="/account" className="link">
          your orders
        </Link>
        . The confirmation email has the same link, and we email you again when the parcel arrives.
      </p>
    </>
  );
}

function Returns() {
  return (
    <>
      <p>
        You have {RETURN_WINDOW_DAYS} days from the day your parcel is delivered to return any book, for any reason. Open the order, press <strong>Return books</strong>, choose
        what you&apos;re sending back and why. Our driver collects the parcel from your delivery address {within(duration(1))}, free of charge, wherever you are. It then takes
        about as long to come back to us as a standard delivery takes to reach you, and the order page shows each step.
      </p>
      <p>
        When the books are back in our warehouse and checked, the money goes back to the card you paid with. We refund the price of each book you return. If the whole order comes
        back because a book arrived damaged or we sent the wrong one, we refund the delivery cost as well. Banks usually take 5 to 10 working days to show a refund.
      </p>
      <p>Returns are started from an account, so that only you can send back your order. If you bought as a guest, sign in with the same email address and the order is there.</p>
    </>
  );
}

function Payment() {
  return (
    <>
      <p>
        You pay by card on a page run by Stripe, our payment provider. Your card number goes straight to Stripe and never reaches our servers. If you have an account you can let
        Stripe keep a card for next time, and remove it whenever you like from{" "}
        <Link href="/account" className="link">
          saved cards
        </Link>
        .
      </p>
      <p>
        Before you pay, the checkout shows your whole order to check: every book, the address, the delivery method and the total. An order is placed only when the payment goes
        through. If you close the payment page or the payment fails, nothing is charged and your cart is exactly as you left it.
      </p>
    </>
  );
}

function Contact() {
  return (
    <>
      <p>Questions about an order, a return or a book: write to us or call, and give your order number if you have one.</p>
      <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-[auto_1fr]">
        <dt className="font-semibold text-ink">Email</dt>
        <dd>
          <a href={`mailto:${CONTACT.email}`} className="link">
            {CONTACT.email}
          </a>
        </dd>
        <dt className="font-semibold text-ink">Phone</dt>
        <dd>
          <a href={`tel:${CONTACT.phone.replace(/\s/g, "")}`} className="link">
            {CONTACT.phone}
          </a>
        </dd>
        <dt className="font-semibold text-ink">Hours</dt>
        <dd>{CONTACT.hours}</dd>
      </dl>
    </>
  );
}

function Catalogue() {
  return (
    <>
      <p>
        Titles, authors, descriptions, cover images and reader ratings come from the <strong>Best Books Ever</strong> dataset, compiled from Goodreads lists by Lorena Casanova
        Lozano and Sergio Costa Planells (2020,{" "}
        <a href="https://doi.org/10.5281/zenodo.4265096" className="link" rel="noreferrer">
          doi:10.5281/zenodo.4265096
        </a>
        ) and shared under the{" "}
        <a href="https://creativecommons.org/licenses/by-nc/4.0/" className="link" rel="noreferrer">
          Creative Commons Attribution-NonCommercial 4.0
        </a>{" "}
        licence. The ratings shown next to a book are Goodreads ratings, not reviews written on {SITE_NAME}.
      </p>
      <p>
        Most single volumes of manga and the light novels come from a second list, the <strong>Judging a Book by Its Cover</strong> dataset of books listed on Amazon (B. K. Iwana,
        S. T. R. Rizvi, S. Ahmed, A. Dengel and S. Uchida, 2016,{" "}
        <a href="https://github.com/uchidalab/book-dataset" className="link" rel="noreferrer">
          github.com/uchidalab/book-dataset
        </a>
        ), which gives their titles, ISBNs and cover images. The list of countries and the towns our delivery service plans its routes with come from{" "}
        <a href="https://www.naturalearthdata.com" className="link" rel="noreferrer">
          Natural Earth
        </a>
        , which is in the public domain.
      </p>
      <p>Prices, stock and delivery times are our own.</p>
    </>
  );
}
