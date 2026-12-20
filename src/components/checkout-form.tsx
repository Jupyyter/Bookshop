"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef, useState } from "react";
import { type CheckoutState, startCheckout } from "@/app/actions/checkout";
import { AddressFields } from "@/components/address-fields";
import { BookCover } from "@/components/book-cover";
import { LockIcon } from "@/components/icons";
import { Modal, ModalBody, ModalFooter } from "@/components/modal";
import type { ShippingMethod } from "@/db/schema";
import { brandName } from "@/lib/card-brands";
import { crossesCustoms, countryName, type DeliveryZone, deliveryZoneOf } from "@/lib/countries";
import { DELIVERY, formatPrice, SHIPPING_LABEL, shippingCentsFor, SUPPLIER_WAIT } from "@/lib/pricing";
import { RETURN_WINDOW_DAYS } from "@/lib/return-rules";

// The checkout is one slip, read from top to bottom like the order slip a bookshop fills in: the
// books, then a line each for where the confirmation goes, where the books go, how fast and how
// it's paid, and at the foot the total and the button to Stripe's payment page. All of it is on
// the slip at once, so the slip is its own review (and Stripe's page shows the order once more
// before anything is charged).
//
// A signed-in buyer usually finds it filled in: their email, their default address, standard
// delivery, their newest card. Saved addresses and cards are picked in pop-ups ("Change"), so the
// slip stays the same length however many there are. Either way the button opens Stripe's payment
// page, where the payment is confirmed: with the picked card ready on it (see offerOnPaymentPage in
// lib/saved-cards.ts), or with an empty card form for a new card.

export type CheckoutLineView = { id: string; title: string; author: string; coverUrl: string | null; isbn: string | null; quantity: number; unitPriceCents: number; lineTotalCents: number; onRequest: boolean };
export type SavedAddressView = { id: string; title: string; name: string; lines: string[]; phone: string | null; country: string; isDefault: boolean };
export type SavedCardView = { id: string; brand: string; last4: string; expires: string; expired: boolean };

export type CheckoutFields = {
  email: string;
  addressId: string; // a saved address's id, or "new"
  fullName: string;
  phone: string;
  line1: string;
  line2: string;
  city: string;
  region: string;
  postalCode: string;
  country: string;
  shippingMethod: ShippingMethod;
  cardId: string; // a saved card's id, or "new" (typed on Stripe's page)
};

type Props = {
  lines: CheckoutLineView[];
  subtotalCents: number;
  accountEmail: string | null; // null for a guest
  addresses: SavedAddressView[];
  cards: SavedCardView[]; // the account's saved cards (none for a guest)
  arrives: Record<DeliveryZone, Record<ShippingMethod, string>>; // "by Wednesday 2 December", or "at about 06:41" at the demo speed
  initial: CheckoutFields;
  leftPayment: boolean; // came back from Stripe's page without paying
};

export function CheckoutForm({ lines, subtotalCents, accountEmail, addresses, cards, arrives, initial, leftPayment }: Props) {
  const [state, formAction, pending] = useActionState<CheckoutState, FormData>(startCheckout, null);
  // The fields are kept in React state, so nothing typed is lost if the server sends the form back
  // with a problem, and the delivery prices can follow the country as it is chosen.
  const [fields, setFields] = useState<CheckoutFields>(initial);
  const problem = useRef<HTMLParagraphElement>(null);
  const addressRow = useRef<HTMLDivElement>(null);
  const [choosingAddress, setChoosingAddress] = useState(false);
  const [choosingCard, setChoosingCard] = useState(false);
  const [newAddressPicked, setNewAddressPicked] = useState(0); // counts the times "A different address" was picked

  const set = (name: keyof CheckoutFields) => (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setFields((current) => ({ ...current, [name]: event.target.value }));

  // The server answered with a problem: bring the message into view.
  useEffect(() => {
    if (state) problem.current?.focus();
  }, [state]);

  // "A different address" picked in the pop-up: straight into the first of its fields. (Picking a
  // saved one gives the focus back to "Change", which the browser does by itself.)
  useEffect(() => {
    if (newAddressPicked === 0) return;
    addressRow.current?.querySelector<HTMLElement>("input:not([type=hidden]), select")?.focus();
  }, [newAddressPicked]);

  const typingAddress = addresses.length === 0 || fields.addressId === "new";
  const savedCard = cards.find((card) => card.id === fields.cardId && !card.expired); // paying with it, or with a new card
  const savedAddress = addresses.find((address) => address.id === fields.addressId);
  // Where the parcel goes decides what delivery costs and how long it takes.
  const country = typingAddress ? fields.country : (savedAddress?.country ?? "");
  const zone = deliveryZoneOf(country);
  const freeFromCents = DELIVERY[zone].standard.freeFromCents;
  const shippingCents = shippingCentsFor(fields.shippingMethod, subtotalCents, country);
  const totalCents = subtotalCents + shippingCents;
  const bookCount = lines.reduce((sum, line) => sum + line.quantity, 0);
  const anyOnRequest = lines.some((line) => line.onRequest);
  const errors = state?.fieldErrors ?? {};

  return (
    <>
      <form action={formAction} className="mt-6">
        {leftPayment && !state && <p className="notice notice-warn mb-5">You came back without paying, so no order was placed. Your cart and the details below are as you left them.</p>}
        {state?.error && (
          <p ref={problem} tabIndex={-1} role="alert" className="notice notice-error mb-5 font-medium">
            {state.error}{" "}
            {state.error.includes("cart") && (
              <Link href="/cart" className="link">
                Go to your cart
              </Link>
            )}
          </p>
        )}

        <div className="overflow-hidden rounded-lg border border-line bg-paper">
          {/* The top edge of the slip is a strip of the marbled endpaper, the shop's own paper. */}
          <div aria-hidden="true" className="endpaper-edge h-2.5" />

          <section aria-labelledby="slip-books" className="px-5 pt-6 pb-2 sm:px-8">
            <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
              <h2 id="slip-books" className="section-title">
                {bookCount === 1 ? "1 book" : `${bookCount} books`}
              </h2>
              <Link href="/cart" className="btn-text">
                Change the books in your cart
              </Link>
            </div>
            <ul className="mt-3 divide-y divide-line">
              {lines.map((line) => (
                <li key={line.id} className="flex gap-4 py-3">
                  <span className="w-12 shrink-0">
                    <BookCover id={line.id} title={line.title} src={line.coverUrl} isbn={line.isbn} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-serif leading-snug font-semibold">{line.title}</span>
                    <span className="block text-[0.9375rem] text-muted">{line.author}</span>
                    <span className="block text-[0.9375rem] text-ink-soft">
                      {line.quantity} × {formatPrice(line.unitPriceCents)}
                      {line.onRequest && <span className="tag tag-warn ml-2">Ordered on request</span>}
                    </span>
                  </span>
                  <span className="font-semibold tabular-nums">{formatPrice(line.lineTotalCents)}</span>
                </li>
              ))}
            </ul>
          </section>

          <div className="px-5 sm:px-8">
            <SlipLine id="slip-contact" label="Confirmation to">
              {accountEmail ? (
                <>
                  <p className="font-semibold break-all">{accountEmail}</p>
                  <p className="text-[0.9375rem] text-muted">The order confirmation and the tracking link go there.</p>
                </>
              ) : (
                <>
                  <label className="block">
                    <span className="sr-only">Email</span>
                    <input name="email" type="email" value={fields.email} onChange={set("email")} required autoComplete="email" maxLength={254} placeholder="Your email address" className="field" aria-invalid={Boolean(errors.email)} />
                    {errors.email ? <span className="field-error block">{errors.email}</span> : <span className="hint block">For the order confirmation and the tracking link.</span>}
                  </label>
                  <p className="hint">
                    Have an account?{" "}
                    <Link href="/sign-in?next=/checkout" className="link">
                      Sign in
                    </Link>{" "}
                    to use your saved addresses and cards.
                  </p>
                </>
              )}
            </SlipLine>

            <SlipLine
              id="slip-address"
              label="Deliver to"
              action={
                addresses.length > 0 && (
                  <button type="button" onClick={() => setChoosingAddress(true)} className="btn-text" aria-haspopup="dialog">
                    {typingAddress ? "Use a saved address" : "Change"}
                    <span className="sr-only"> the delivery address</span>
                  </button>
                )
              }
            >
              <div ref={addressRow}>
                <input type="hidden" name="addressId" value={typingAddress ? "new" : fields.addressId} />
                {savedAddress && !typingAddress ? (
                  <p className="text-[0.9375rem] text-ink-soft">
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-base font-semibold text-ink">
                      {savedAddress.title}
                      {savedAddress.isDefault && <span className="tag tag-ok">Default</span>}
                    </span>
                    <span className="block">{savedAddress.lines.join(", ")}</span>
                    {savedAddress.phone && <span className="block">Phone {savedAddress.phone}</span>}
                  </p>
                ) : (
                  <>
                    {addresses.length > 0 && <p className="mb-4 text-[0.9375rem] text-muted">A new address. It&apos;s added to your address book once the order is paid.</p>}
                    <AddressFields values={fields} onChange={(name, value) => setFields((current) => ({ ...current, [name]: value }))} errors={errors} />
                  </>
                )}
              </div>
            </SlipLine>

            <SlipLine id="slip-delivery" label="Delivery">
              {/* Two plain lines to pick from, like a printed form: the day it arrives, and the price. */}
              <div role="radiogroup" aria-labelledby="slip-delivery" className="-my-1">
                {(["standard", "express"] as const).map((method) => {
                  const cost = shippingCentsFor(method, subtotalCents, country);
                  return (
                    <label key={method} className="-mx-2 flex cursor-pointer items-start gap-3 rounded-md px-2 py-1.5 hover:bg-mist has-checked:font-semibold">
                      <input type="radio" name="shippingMethod" value={method} checked={fields.shippingMethod === method} onChange={set("shippingMethod")} className="mt-1 size-4 shrink-0 accent-brand" />
                      <span className="min-w-0 flex-1">
                        {SHIPPING_LABEL[method]}
                        <span className="block text-[0.9375rem] font-normal text-ink-soft">Arrives {arrives[zone][method]}</span>
                      </span>
                      <span className="tabular-nums">{cost === 0 ? "Free" : formatPrice(cost)}</span>
                    </label>
                  );
                })}
              </div>
              {freeFromCents !== null && subtotalCents < freeFromCents && <p className="hint">Add {formatPrice(freeFromCents - subtotalCents)} more to your cart and standard delivery is free.</p>}
              {country && crossesCustoms(country) && <p className="hint">The parcel crosses a customs border. {countryName(country)} may charge import tax or duty when it arrives, which is paid there.</p>}
              {anyOnRequest && <p className="hint">One of your books is ordered from the publisher on request. The extra {SUPPLIER_WAIT} it takes are already counted above.</p>}
            </SlipLine>

            <SlipLine
              id="slip-payment"
              label="Payment"
              action={
                cards.length > 0 && (
                  <button type="button" onClick={() => setChoosingCard(true)} className="btn-text" aria-haspopup="dialog">
                    {savedCard ? "Change" : "Use a saved card"}
                    <span className="sr-only"> the card</span>
                  </button>
                )
              }
            >
              {cards.length > 0 && <input type="hidden" name="cardId" value={savedCard?.id ?? "new"} />}
              {savedCard ? (
                <p className="text-[0.9375rem] text-ink-soft">
                  <span className="block text-base font-semibold text-ink">
                    {brandName(savedCard.brand)} ending in {savedCard.last4}
                  </span>
                  <span className="block">Expires {savedCard.expires}</span>
                </p>
              ) : (
                <p className="flex gap-2.5 text-ink-soft">
                  <LockIcon className="mt-0.5 size-5 shrink-0 text-brand" />
                  <span>
                    {cards.length > 0
                      ? "A new card, typed on Stripe's secure page. You can save it there for next time."
                      : "By card, on Stripe's secure page. It shows the order once more before you confirm."}
                  </span>
                </p>
              )}
            </SlipLine>
          </div>

          {/* The foot of the slip: the sum, and the way on to the payment. */}
          <div className="border-t border-line bg-mist px-5 py-6 sm:px-8">
            <dl className="space-y-1.5 text-[0.9375rem]">
              <div className="flex justify-between text-ink-soft">
                <dt>Books</dt>
                <dd className="tabular-nums">{formatPrice(subtotalCents)}</dd>
              </div>
              <div className="flex justify-between text-ink-soft">
                <dt>Delivery</dt>
                <dd className="tabular-nums">{shippingCents === 0 ? "Free" : formatPrice(shippingCents)}</dd>
              </div>
              <div className="flex items-baseline justify-between border-t border-ink/15 pt-2.5">
                <dt className="text-lg font-bold">Total to pay</dt>
                <dd className="font-serif text-2xl font-semibold tabular-nums">{formatPrice(totalCents)}</dd>
              </div>
            </dl>
            <button type="submit" disabled={pending} className="btn btn-buy btn-block mt-5 min-h-12 text-base">
              <LockIcon />
              {pending ? "Opening the payment page…" : "Continue to payment"}
            </button>
            <p className="mt-3 text-center text-sm text-muted">
              {savedCard
                ? `Stripe's secure page opens with your ${brandName(savedCard.brand)} ending in ${savedCard.last4} ready. Nothing is charged until you confirm the payment there.`
                : "Nothing is charged until you confirm the payment on Stripe's page."}{" "}
              You have {RETURN_WINDOW_DAYS} days to return any book.
            </p>
          </div>
        </div>
      </form>

      {/* All the saved addresses, outside the form: picking one here only changes which one the form
          sends. */}
      {addresses.length > 0 && (
        <Modal open={choosingAddress} onClose={() => setChoosingAddress(false)} title="Choose a delivery address">
          <AddressChoice
            addresses={addresses}
            current={typingAddress ? "new" : fields.addressId}
            onCancel={() => setChoosingAddress(false)}
            onChoose={(addressId) => {
              setFields((current) => ({ ...current, addressId }));
              if (addressId === "new") setNewAddressPicked((times) => times + 1);
              setChoosingAddress(false);
            }}
          />
        </Modal>
      )}

      {/* The saved cards, outside the form for the same reason. */}
      {cards.length > 0 && (
        <Modal open={choosingCard} onClose={() => setChoosingCard(false)} title="Choose a card">
          <CardChoice
            cards={cards}
            current={savedCard?.id ?? "new"}
            onCancel={() => setChoosingCard(false)}
            onChoose={(cardId) => {
              setFields((current) => ({ ...current, cardId }));
              setChoosingCard(false);
            }}
          />
        </Modal>
      )}
    </>
  );
}

// The list in the card pop-up: every saved card (an expired one is shown, but can't be picked), and
// a new card, typed on Stripe's page. Nothing changes until "Use this card".
function CardChoice({ cards, current, onChoose, onCancel }: { cards: SavedCardView[]; current: string; onChoose: (cardId: string) => void; onCancel: () => void }) {
  const [choice, setChoice] = useState(current);
  return (
    <>
      <ModalBody>
        <fieldset className="space-y-2.5">
          <legend className="sr-only">The card you pay with</legend>
          {cards.map((card) => (
            <label key={card.id} className={`choice ${card.expired ? "cursor-not-allowed opacity-60" : ""}`}>
              <input type="radio" name="pay-with" value={card.id} checked={choice === card.id} disabled={card.expired} onChange={() => setChoice(card.id)} />
              <span className="min-w-0">
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1 font-semibold">
                  {brandName(card.brand)} ending in {card.last4}
                  {card.expired && <span className="tag tag-warn">Expired</span>}
                </span>
                <span className="block text-[0.9375rem] text-ink-soft">Expires {card.expires}</span>
              </span>
            </label>
          ))}
          <label className="choice">
            <input type="radio" name="pay-with" value="new" checked={choice === "new"} onChange={() => setChoice("new")} />
            <span>
              <span className="block font-semibold">A new card</span>
              <span className="block text-[0.9375rem] text-ink-soft">Typed on Stripe&apos;s secure page, where you can save it for next time.</span>
            </span>
          </label>
        </fieldset>
      </ModalBody>
      <ModalFooter>
        <button type="button" onClick={onCancel} className="btn btn-secondary">
          Cancel
        </button>
        <button type="button" onClick={() => onChoose(choice)} className="btn btn-primary">
          {choice === "new" ? "Use a new card" : "Use this card"}
        </button>
      </ModalFooter>
    </>
  );
}

// One line of the slip: what it is on the left, the details in the middle, and a way to change
// them on the right. On a phone the name and "Change" share the top row and the details go under.
function SlipLine({ id, label, action, children }: { id: string; label: string; action?: React.ReactNode; children: React.ReactNode }) {
  // Without a "Change", the details reach the right edge, where the prices and the total end.
  const areas = action
    ? "[grid-template-areas:'label_action'_'details_details'] sm:[grid-template-areas:'label_details_action']"
    : "[grid-template-areas:'label_label'_'details_details'] sm:[grid-template-areas:'label_details_details']";
  return (
    <section aria-labelledby={id} className={`grid grid-cols-[minmax(0,1fr)_auto] gap-x-6 gap-y-2 border-t border-line py-5 sm:grid-cols-[8.5rem_minmax(0,1fr)_auto] ${areas}`}>
      <h2 id={id} className="font-sans text-[0.9375rem] font-bold tracking-normal [grid-area:label] sm:pt-0.5">
        {label}
      </h2>
      <div className="min-w-0 [grid-area:details]">{children}</div>
      {action && <div className="justify-self-end [grid-area:action] sm:pt-0.5">{action}</div>}
    </section>
  );
}

// The list in the "Change" pop-up. Nothing changes until "Deliver here": arrow keys only move the
// choice (which would otherwise close the pop-up at the first press).
function AddressChoice({ addresses, current, onChoose, onCancel }: { addresses: SavedAddressView[]; current: string; onChoose: (addressId: string) => void; onCancel: () => void }) {
  const [choice, setChoice] = useState(current);
  return (
    <>
      <ModalBody>
        <fieldset className="space-y-2.5">
          <legend className="sr-only">Where your books go</legend>
          {addresses.map((address) => (
            <label key={address.id} className="choice">
              <input type="radio" name="delivery-address" value={address.id} checked={choice === address.id} onChange={() => setChoice(address.id)} />
              <span className="min-w-0">
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1 font-semibold">
                  {address.title}
                  {address.isDefault && <span className="tag tag-ok">Default</span>}
                </span>
                <span className="block text-[0.9375rem] text-ink-soft">{address.lines.join(", ")}</span>
              </span>
            </label>
          ))}
          <label className="choice">
            <input type="radio" name="delivery-address" value="new" checked={choice === "new"} onChange={() => setChoice("new")} />
            <span>
              <span className="block font-semibold">A different address</span>
              <span className="block text-[0.9375rem] text-ink-soft">You type it on the slip. It&apos;s added to your address book once the order is paid.</span>
            </span>
          </label>
        </fieldset>
      </ModalBody>
      <ModalFooter>
        <button type="button" onClick={onCancel} className="btn btn-secondary">
          Cancel
        </button>
        <button type="button" onClick={() => onChoose(choice)} className="btn btn-primary">
          {choice === "new" ? "Type a new address" : "Deliver here"}
        </button>
      </ModalFooter>
    </>
  );
}
