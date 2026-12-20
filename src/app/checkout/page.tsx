import { desc, eq } from "drizzle-orm";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { type CheckoutFields, CheckoutForm } from "@/components/checkout-form";
import { db } from "@/db";
import { checkouts } from "@/db/schema";
import { addressLines, listAddresses } from "@/lib/addresses";
import { authorLine } from "@/lib/books";
import { getCurrentCartId, readCartLines } from "@/lib/cart";
import type { DeliveryZone } from "@/lib/countries";
import { estimatedArrival } from "@/lib/courier";
import { when } from "@/lib/dates";
import { listSavedCards } from "@/lib/saved-cards";
import { getCurrentUser } from "@/lib/session";
import { guessCountry, viewerTimeZone } from "@/lib/visitor";

export const metadata: Metadata = { title: "Checkout", robots: { index: false } };

type Props = PageProps<"/checkout">;

export default function CheckoutPage({ searchParams }: Props) {
  return (
    // One slip down the middle of the page (checkout-form.tsx), like the receipt.
    <main className="wrap page">
      <div className="mx-auto max-w-3xl">
        <h1 className="page-title">Checkout</h1>
        <Suspense fallback={<div className="skeleton mt-6 h-[40rem] rounded-lg" />}>
          <Checkout searchParams={searchParams} />
        </Suspense>
      </div>
    </main>
  );
}

async function Checkout({ searchParams }: Pick<Props, "searchParams">) {
  const [{ left }, lines, user, cartId, timeZone, country] = await Promise.all([
    searchParams,
    readCartLines(),
    getCurrentUser(),
    getCurrentCartId(),
    viewerTimeZone(),
    guessCountry(),
  ]);
  // Nothing to pay for, or something that has to be sorted out first: the cart page explains it.
  if (lines.length === 0 || lines.some((line) => line.problem)) redirect("/cart");

  const [saved, cards] = await Promise.all([
    user ? listAddresses(user.id) : [],
    // The account's saved cards, to pay with one of them right on the checkout. If Stripe can't be
    // reached just now, the checkout simply offers Stripe's payment page instead.
    user
      ? listSavedCards(user.id).catch((error) => {
          console.error("Could not list the saved cards:", error);
          return [];
        })
      : [],
  ]);
  const waitsForSupplier = lines.some((line) => line.book.availability !== "in_stock");
  const now = new Date();
  // A card works until the end of the month printed on it.
  const expired = (card: { expMonth: number; expYear: number }) => card.expYear * 12 + card.expMonth < now.getFullYear() * 12 + now.getMonth() + 1;

  // Coming back from Stripe without paying: fill the form in again from what was entered before,
  // so nobody has to type their address twice. (The snapshot belongs to this very cart.)
  const [previous] = cartId ? await db.select().from(checkouts).where(eq(checkouts.cartId, cartId)).orderBy(desc(checkouts.createdAt)).limit(1) : [];
  const defaultAddress = saved.find((address) => address.isDefault) ?? saved[0];
  const initial: CheckoutFields = {
    email: user ? "" : (previous?.email ?? ""),
    addressId: defaultAddress?.id ?? "new",
    fullName: "",
    phone: "",
    line1: "",
    line2: "",
    city: "",
    region: "",
    postalCode: "",
    country,
    shippingMethod: previous?.shippingMethod ?? "standard",
    // Stripe lists the newest card first: the one most likely meant, unless it has expired.
    cardId: cards.find((card) => !expired(card))?.id ?? "new",
  };
  if (previous) {
    const address = previous.shippingAddress;
    // If it was one of the saved addresses, tick that one; otherwise put it back in the fields.
    const sameSaved = saved.find((candidate) => candidate.line1 === address.line1 && candidate.postalCode === address.postal_code && candidate.fullName === previous.shippingName);
    if (sameSaved) initial.addressId = sameSaved.id;
    else {
      Object.assign(initial, {
        addressId: "new",
        fullName: previous.shippingName,
        phone: previous.shippingPhone ?? "",
        line1: address.line1 ?? "",
        line2: address.line2 ?? "",
        city: address.city ?? "",
        region: address.state ?? "",
        postalCode: address.postal_code ?? "",
        country: address.country ?? country,
      });
    }
  }

  return (
    <CheckoutForm
      lines={lines.map((line) => ({
        id: line.book.id,
        title: line.book.title,
        author: authorLine(line.book.authors),
        coverUrl: line.book.coverUrl,
        isbn: line.book.isbn,
        quantity: line.quantity,
        unitPriceCents: line.book.priceCents,
        lineTotalCents: line.lineTotalCents,
        onRequest: line.book.availability === "supplier",
      }))}
      subtotalCents={lines.reduce((sum, line) => sum + line.lineTotalCents, 0)}
      accountEmail={user?.email ?? null}
      addresses={saved.map((address) => ({
        id: address.id,
        title: address.label ? `${address.label}: ${address.fullName}` : address.fullName,
        name: address.fullName,
        lines: addressLines(address),
        phone: address.phone,
        country: address.country,
        isDefault: address.isDefault,
      }))}
      cards={cards.map((card) => ({
        id: card.id,
        brand: card.brand,
        last4: card.last4,
        expires: `${String(card.expMonth).padStart(2, "0")}/${String(card.expYear).slice(-2)}`,
        expired: expired(card),
      }))}
      // The arrival day for each zone and method: the form picks the one for the chosen country.
      arrives={Object.fromEntries(
        (["home", "europe", "world"] as const).map((zone) => [
          zone,
          {
            standard: when(estimatedArrival(zone, "standard", waitsForSupplier, now), "by", timeZone),
            express: when(estimatedArrival(zone, "express", waitsForSupplier, now), "by", timeZone),
          },
        ]),
      ) as Record<DeliveryZone, Record<"standard" | "express", string>>}
      initial={initial}
      leftPayment={left === "payment"}
    />
  );
}
