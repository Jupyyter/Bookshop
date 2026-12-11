"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef, useState } from "react";
import { type CheckoutState, startCheckout } from "@/app/actions/checkout";
import { AddressFields } from "@/components/address-fields";
import { BookCover } from "@/components/book-cover";
import { CloseIcon, LockIcon } from "@/components/icons";
import type { ShippingMethod } from "@/db/schema";
import { addressLabelLines, countryName, crossesCustoms, type DeliveryZone, deliveryZoneOf } from "@/lib/countries";
import { DELIVERY, formatPrice, SHIPPING_LABEL, shippingCentsFor, SUPPLIER_WAIT } from "@/lib/pricing";
import { RETURN_WINDOW_DAYS } from "@/lib/return-rules";

// The checkout: one form (contact, address, delivery), and before anything is paid, a pop-up that
// shows the whole order to check. Only "Pay" inside that pop-up sends the form to the server.

export type CheckoutLineView = { id: string; title: string; author: string; coverUrl: string | null; isbn: string | null; quantity: number; unitPriceCents: number; lineTotalCents: number; onRequest: boolean };
export type SavedAddressView = { id: string; title: string; name: string; lines: string[]; phone: string | null; country: string };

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
};

type Props = {
  lines: CheckoutLineView[];
  subtotalCents: number;
  accountEmail: string | null; // null for a guest
  addresses: SavedAddressView[];
  arrives: Record<DeliveryZone, Record<ShippingMethod, string>>; // "by Wednesday 2 December", or "at about 06:41" at the demo speed
  initial: CheckoutFields;
  leftPayment: boolean; // came back from Stripe's page without paying
};

export function CheckoutForm({ lines, subtotalCents, accountEmail, addresses, arrives, initial, leftPayment }: Props) {
  const [state, formAction, pending] = useActionState<CheckoutState, FormData>(startCheckout, null);
  // The fields are kept in React state (not just in the page), so the pop-up can show them and
  // nothing typed is lost if the server sends the form back with a problem.
  const [fields, setFields] = useState<CheckoutFields>(initial);
  const form = useRef<HTMLFormElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const problem = useRef<HTMLParagraphElement>(null);

  const set = (name: keyof CheckoutFields) => (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setFields((current) => ({ ...current, [name]: event.target.value }));

  // The server answered with a problem: close the pop-up and bring the message into view.
  useEffect(() => {
    if (!state) return;
    dialog.current?.close();
    problem.current?.focus();
  }, [state]);

  const typingAddress = addresses.length === 0 || fields.addressId === "new";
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

  // What the pop-up shows under "Deliver to".
  const deliverTo = typingAddress
    ? {
        name: fields.fullName,
        lines: addressLabelLines({ line1: fields.line1, line2: fields.line2, city: fields.city, state: fields.region, postal_code: fields.postalCode, country: fields.country }),
        phone: fields.phone,
      }
    : { name: savedAddress?.name ?? "", lines: savedAddress?.lines ?? [], phone: savedAddress?.phone ?? "" };

  return (
    <form
      ref={form}
      action={formAction}
      // The form can only be sent from inside the pop-up. Any other way of submitting it (the
      // button below, or Enter in a field) opens the pop-up instead, once the browser has checked
      // that the required fields are filled in.
      onSubmit={(event) => {
        if (dialog.current?.open) return;
        event.preventDefault();
        dialog.current?.showModal();
      }}
      className="mt-6 grid gap-x-10 gap-y-8 lg:grid-cols-[minmax(0,1fr)_23rem] lg:items-start"
    >
      <div className="space-y-6">
        {leftPayment && !state && <p className="notice notice-warn">You came back without paying, so no order was placed. Your cart and the details below are as you left them.</p>}
        {state?.error && (
          <p ref={problem} tabIndex={-1} role="alert" className="notice notice-error font-medium">
            {state.error}{" "}
            {state.error.includes("cart") && (
              <Link href="/cart" className="link">
                Go to your cart
              </Link>
            )}
          </p>
        )}

        <Step number={1} title="Contact">
          {accountEmail ? (
            <p className="text-ink-soft">
              Your order confirmation and tracking link go to <strong className="text-ink">{accountEmail}</strong>.
            </p>
          ) : (
            <>
              <Field label="Email" error={errors.email} hint="For your order confirmation and tracking link.">
                <input name="email" type="email" value={fields.email} onChange={set("email")} required autoComplete="email" maxLength={254} className="field" aria-invalid={Boolean(errors.email)} />
              </Field>
              <p className="hint">
                Have an account?{" "}
                <Link href="/sign-in?next=/checkout" className="link">
                  Sign in
                </Link>{" "}
                to use your saved addresses and cards.
              </p>
            </>
          )}
        </Step>

        <Step number={2} title="Delivery address">
          {addresses.length > 0 && (
            <div className="space-y-2.5">
              {addresses.map((address) => (
                <label key={address.id} className="choice">
                  <input type="radio" name="addressId" value={address.id} checked={fields.addressId === address.id} onChange={set("addressId")} />
                  <span>
                    <span className="block font-semibold">{address.title}</span>
                    <span className="block text-[0.9375rem] text-ink-soft">{address.lines.join(", ")}</span>
                  </span>
                </label>
              ))}
              <label className="choice">
                <input type="radio" name="addressId" value="new" checked={fields.addressId === "new"} onChange={set("addressId")} />
                <span>
                  <span className="block font-semibold">A different address</span>
                  <span className="block text-[0.9375rem] text-ink-soft">It&apos;s added to your address book once the order is paid.</span>
                </span>
              </label>
            </div>
          )}

          {typingAddress && (
            <div className={addresses.length > 0 ? "mt-5" : ""}>
              {addresses.length === 0 && <input type="hidden" name="addressId" value="new" />}
              <AddressFields values={fields} onChange={(name, value) => setFields((current) => ({ ...current, [name]: value }))} errors={errors} />
            </div>
          )}
        </Step>

        <Step number={3} title="Delivery method">
          {country && <p className="-mt-2 mb-3 text-[0.9375rem] text-ink-soft">To {countryName(country)}</p>}
          <div className="space-y-2.5">
            {(["standard", "express"] as const).map((method) => {
              const cost = shippingCentsFor(method, subtotalCents, country);
              return (
                <label key={method} className="choice">
                  <input type="radio" name="shippingMethod" value={method} checked={fields.shippingMethod === method} onChange={set("shippingMethod")} />
                  <span className="flex flex-1 flex-wrap items-baseline justify-between gap-x-4">
                    <span>
                      <span className="block font-semibold">{SHIPPING_LABEL[method]}</span>
                      <span className="block text-[0.9375rem] text-ink-soft">Arrives {arrives[zone][method]}</span>
                    </span>
                    <span className="font-bold">{cost === 0 ? "Free" : formatPrice(cost)}</span>
                  </span>
                </label>
              );
            })}
          </div>
          {freeFromCents !== null && subtotalCents < freeFromCents && (
            <p className="hint">
              Add {formatPrice(freeFromCents - subtotalCents)} more to your cart and standard delivery is free.
            </p>
          )}
          {country && crossesCustoms(country) && (
            <p className="hint">The parcel crosses a customs border. {countryName(country)} may charge import tax or duty when it arrives, which is paid there.</p>
          )}
          {anyOnRequest && <p className="hint">One of your books is ordered from the publisher on request. The extra {SUPPLIER_WAIT} it takes are already counted above.</p>}
        </Step>

        <Step number={4} title="Payment">
          <p className="flex gap-3 text-ink-soft">
            <LockIcon className="mt-0.5 size-5 text-brand" />
            <span>
              By card, on Stripe&apos;s secure payment page. You&apos;ll see your whole order to check first, and nothing is charged until you confirm the payment there.
            </span>
          </p>
        </Step>
      </div>

      {/* The summary stays in view on a wide screen while the form scrolls. */}
      <aside className="panel lg:sticky lg:top-[calc(var(--header-bar)+1.5rem)]" aria-label="Order summary">
        <h2 className="section-title">Your order</h2>
        <ul className="mt-4 space-y-3">
          {lines.map((line) => (
            <li key={line.id} className="flex gap-3 text-[0.9375rem]">
              <span className="w-11 shrink-0">
                <BookCover id={line.id} title={line.title} src={line.coverUrl} isbn={line.isbn} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="line-clamp-2 leading-snug font-semibold">{line.title}</span>
                <span className="text-muted">Quantity {line.quantity}</span>
              </span>
              <span className="font-semibold tabular-nums">{formatPrice(line.lineTotalCents)}</span>
            </li>
          ))}
        </ul>
        <Totals subtotalCents={subtotalCents} shippingCents={shippingCents} totalCents={totalCents} />
        <button type="submit" className="btn btn-buy btn-block mt-5 min-h-12 text-base">
          Review your order
        </button>
        <p className="mt-3 text-center text-sm text-muted">
          <Link href="/cart" className="link">
            Edit your cart
          </Link>
        </p>
      </aside>

      {/* ---------- the pop-up: the whole order, to check before paying ---------- */}
      <dialog
        ref={dialog}
        className="modal"
        aria-labelledby="review-title"
        // A click on the dimmed background (which is the dialog element itself) closes it.
        onClick={(event) => {
          if (event.target === dialog.current && !pending) dialog.current?.close();
        }}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between gap-4 border-b border-line bg-paper px-5 py-3 sm:px-7">
          <h2 id="review-title" className="text-xl sm:text-2xl">
            Check your order
          </h2>
          <button type="button" onClick={() => dialog.current?.close()} disabled={pending} className="-mr-2 grid size-11 cursor-pointer place-items-center rounded-md hover:bg-mist" aria-label="Close and go back to the form">
            <CloseIcon className="size-6" />
          </button>
        </div>

        <div className="space-y-6 px-5 py-5 sm:px-7">
          <section aria-labelledby="review-books">
            <h3 id="review-books" className="font-sans text-base font-bold tracking-normal">
              {bookCount === 1 ? "1 book" : `${bookCount} books`}
            </h3>
            <ul className="mt-3 divide-y divide-line border-y border-line">
              {lines.map((line) => (
                <li key={line.id} className="flex gap-4 py-3">
                  <span className="w-14 shrink-0">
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
                  <span className="font-bold tabular-nums">{formatPrice(line.lineTotalCents)}</span>
                </li>
              ))}
            </ul>
          </section>

          <div className="grid gap-6 sm:grid-cols-2">
            <section aria-labelledby="review-address">
              <h3 id="review-address" className="font-sans text-base font-bold tracking-normal">
                Deliver to
              </h3>
              <p className="mt-1.5 text-[0.9375rem] text-ink-soft">
                <strong className="block text-ink">{deliverTo.name}</strong>
                {deliverTo.lines.map((line) => (
                  <span key={line} className="block">
                    {line}
                  </span>
                ))}
                {deliverTo.phone && <span className="block">Phone {deliverTo.phone}</span>}
              </p>
            </section>
            <section aria-labelledby="review-delivery">
              <h3 id="review-delivery" className="font-sans text-base font-bold tracking-normal">
                Delivery
              </h3>
              <p className="mt-1.5 text-[0.9375rem] text-ink-soft">
                <strong className="block text-ink">{SHIPPING_LABEL[fields.shippingMethod]}</strong>
                Arrives {arrives[zone][fields.shippingMethod]}, tracked all the way.
              </p>
            </section>
            <section aria-labelledby="review-contact">
              <h3 id="review-contact" className="font-sans text-base font-bold tracking-normal">
                Confirmation sent to
              </h3>
              <p className="mt-1.5 text-[0.9375rem] break-all text-ink-soft">{accountEmail ?? fields.email}</p>
            </section>
            <section aria-labelledby="review-payment">
              <h3 id="review-payment" className="font-sans text-base font-bold tracking-normal">
                Payment
              </h3>
              <p className="mt-1.5 text-[0.9375rem] text-ink-soft">Card, entered on Stripe&apos;s secure page in the next step.</p>
            </section>
          </div>

          <div className="panel-quiet">
            <Totals subtotalCents={subtotalCents} shippingCents={shippingCents} totalCents={totalCents} />
          </div>
        </div>

        <div className="sticky bottom-0 border-t border-line bg-paper px-5 py-4 sm:px-7">
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <button type="button" onClick={() => dialog.current?.close()} disabled={pending} className="btn btn-secondary">
              Change something
            </button>
            <button type="submit" disabled={pending} className="btn btn-buy min-h-12 px-8 text-base">
              <LockIcon />
              {pending ? "Opening the payment page…" : `Pay ${formatPrice(totalCents)}`}
            </button>
          </div>
          <p className="mt-3 text-sm text-muted sm:text-right">
            Your order is placed only when the payment goes through. Until then your cart stays as it is. You have {RETURN_WINDOW_DAYS} days to return any book.
          </p>
        </div>
      </dialog>
    </form>
  );
}

// ---------- small pieces ----------

function Step({ number, title, children }: { number: number; title: string; children: React.ReactNode }) {
  return (
    <section className="panel" aria-labelledby={`step-${number}`}>
      <h2 id={`step-${number}`} className="section-title mb-4 flex items-center gap-3">
        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-ink font-sans text-base font-bold text-white">{number}</span>
        {title}
      </h2>
      {children}
    </section>
  );
}

function Field({ label, error, hint, className = "", children }: { label: string; error?: string; hint?: string; className?: string; children: React.ReactNode }) {
  return (
    <label className={`block ${className}`}>
      <span className="label">{label}</span>
      {children}
      {error ? <span className="field-error block">{error}</span> : hint ? <span className="hint block">{hint}</span> : null}
    </label>
  );
}

function Totals({ subtotalCents, shippingCents, totalCents }: { subtotalCents: number; shippingCents: number; totalCents: number }) {
  return (
    <dl className="mt-4 space-y-1.5 border-t border-line pt-4 text-[0.9375rem] first:mt-0 first:border-0 first:pt-0">
      <div className="flex justify-between text-ink-soft">
        <dt>Books</dt>
        <dd className="tabular-nums">{formatPrice(subtotalCents)}</dd>
      </div>
      <div className="flex justify-between text-ink-soft">
        <dt>Delivery</dt>
        <dd className="tabular-nums">{shippingCents === 0 ? "Free" : formatPrice(shippingCents)}</dd>
      </div>
      <div className="flex justify-between border-t border-line pt-2 text-lg font-bold">
        <dt>Total to pay</dt>
        <dd className="tabular-nums">{formatPrice(totalCents)}</dd>
      </div>
    </dl>
  );
}
