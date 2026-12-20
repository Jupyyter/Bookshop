"use server";

import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import type Stripe from "stripe";
import { db } from "@/db";
import { checkouts, type ShippingMethod } from "@/db/schema";
import { type AddressErrors, findAddress, parseAddressForm, toStripeAddress } from "@/lib/addresses";
import { getCurrentCartId, readCartLines } from "@/lib/cart";
import { retireOpenCheckouts } from "@/lib/orders";
import { CURRENCY, SHIPPING_LABEL, shippingCentsFor } from "@/lib/pricing";
import { getOrCreateStripeCustomerId, offerOnPaymentPage } from "@/lib/saved-cards";
import { getCurrentUser } from "@/lib/session";
import { getStripe } from "@/lib/stripe";
import { viewerTimeZone } from "@/lib/visitor";

export type CheckoutState = {
  error?: string; // shown at the top of the checkout
  fieldErrors?: AddressErrors & { email?: string }; // shown under the field they belong to
} | null;

// "Continue to payment" on the checkout slip. Everything is checked and priced again here, on the server: the
// browser only showed a form, and nothing it sends decides what anyone pays.
//
// No order is created here. What gets saved is a snapshot of this checkout; it becomes an order
// only when Stripe confirms the payment (see fulfillCheckout in lib/orders.ts). If the buyer never
// pays, the snapshot is discarded and the cart is still exactly as it was.
export async function startCheckout(_previous: CheckoutState, form: FormData): Promise<CheckoutState> {
  const siteUrl = process.env.SITE_URL;
  if (!siteUrl) throw new Error("SITE_URL is not set. Add it to .env.local.");

  const user = await getCurrentUser(); // null when buying as a guest
  const cartId = await getCurrentCartId();
  const lines = await readCartLines(); // today's prices and stock, straight from the database
  if (!cartId || lines.length === 0) return { error: "Your cart is empty." };
  if (lines.some((line) => line.problem)) {
    return { error: "Something in your cart changed while you were here: a book sold out or fewer copies are left. Go back to your cart to see what." };
  }

  // 1. Who to send the confirmation to.
  const email = user ? user.email : String(form.get("email") ?? "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 254) {
    return { error: "Check the highlighted fields.", fieldErrors: { email: "Enter the email address for your order confirmation." } };
  }

  // 2. Where to deliver: one of the account's saved addresses, or the one typed into the form.
  let shipping: { name: string; phone: string | null; address: Stripe.Address };
  const addressChoice = String(form.get("addressId") ?? "new");
  if (user && addressChoice !== "new") {
    const saved = await findAddress(user.id, addressChoice); // looked up together with its owner
    if (!saved) return { error: "That address is no longer in your address book. Choose another one." };
    shipping = { name: saved.fullName, phone: saved.phone, address: toStripeAddress(saved) };
  } else {
    const parsed = parseAddressForm(form);
    if ("errors" in parsed) return { error: "Check the highlighted fields.", fieldErrors: parsed.errors };
    shipping = { name: parsed.data.fullName, phone: parsed.data.phone, address: toStripeAddress(parsed.data) };
  }

  // 3. How, and what it all costs.
  const shippingMethod: ShippingMethod = form.get("shippingMethod") === "express" ? "express" : "standard";
  const subtotalCents = lines.reduce((sum, line) => sum + line.lineTotalCents, 0);
  const shippingCents = shippingCentsFor(shippingMethod, subtotalCents, shipping.address.country);

  // 4. Close any payment page opened earlier for this cart, so only this one can be paid.
  if ((await retireOpenCheckouts(cartId)) === "paid") {
    return { error: "A payment you started earlier has just gone through, so that order is placed. Look at your orders before paying again." };
  }

  // 5. Save the snapshot: titles and prices exactly as they are right now.
  const [checkout] = await db
    .insert(checkouts)
    .values({
      cartId,
      userId: user?.id ?? null,
      email,
      lines: lines.map((line) => ({ bookId: line.book.id, title: line.book.title, unitPriceCents: line.book.priceCents, quantity: line.quantity })),
      currency: CURRENCY,
      subtotalCents,
      shippingCents,
      totalCents: subtotalCents + shippingCents,
      shippingMethod,
      shippingName: shipping.name,
      shippingPhone: shipping.phone,
      shippingAddress: shipping.address,
      timeZone: await viewerTimeZone(),
    })
    .returning({ id: checkouts.id });

  // 6. Ask Stripe for a payment page for exactly these lines.
  let paymentPageUrl: string;
  let sessionId: string | null = null;
  try {
    // Signed in: pay as this account's Stripe customer. That's what lets Stripe offer the cards saved
    // before, and save a new one if you tick the box. Guests just get their email filled in.
    const customer = user ? await getOrCreateStripeCustomerId(user) : undefined;

    // The card picked on the checkout (or "new") is the one Stripe's page starts with. (No choice
    // was offered if the checkout couldn't list the cards: then the page offers what it would anyway.)
    const cardChoice = form.get("cardId");
    if (customer && typeof cardChoice === "string" && !(await offerOnPaymentPage(customer, cardChoice))) {
      await db.delete(checkouts).where(eq(checkouts.id, checkout.id));
      return { error: "That card is no longer saved to your account. Choose another one." };
    }

    const lineItems: Stripe.Checkout.SessionCreateParams.LineItem[] = lines.map((line) => ({
      quantity: line.quantity,
      price_data: {
        currency: CURRENCY,
        unit_amount: line.book.priceCents,
        product_data: { name: line.book.title, images: line.book.coverUrl ? [line.book.coverUrl] : undefined },
      },
    }));
    // Delivery is one more line of the bill, so the total on Stripe's page is the total we showed.
    if (shippingCents > 0) {
      lineItems.push({ quantity: 1, price_data: { currency: CURRENCY, unit_amount: shippingCents, product_data: { name: SHIPPING_LABEL[shippingMethod] } } });
    }

    const session = await getStripe().checkout.sessions.create(
      {
        mode: "payment",
        line_items: lineItems,
        customer,
        customer_email: customer ? undefined : email,
        // Show "save my card" on the payment page, and let saved cards be removed there too. The saved
        // card it offers is the one picked on the checkout (offerOnPaymentPage, above).
        saved_payment_method_options: customer ? { payment_method_save: "enabled", payment_method_remove: "enabled" } : undefined,
        // No Link (Stripe's own "Save my information for faster checkout"): the shop keeps cards itself,
        // and two different "save" boxes on one page only confuse.
        wallet_options: { link: { display: "never" } },
        // The address was already given at the checkout; it travels with the payment for the bank's records.
        payment_intent_data: {
          shipping: {
            name: shipping.name,
            phone: shipping.phone ?? undefined,
            address: {
              line1: shipping.address.line1 ?? "",
              line2: shipping.address.line2 ?? undefined,
              city: shipping.address.city ?? undefined,
              state: shipping.address.state ?? undefined,
              postal_code: shipping.address.postal_code ?? undefined,
              country: shipping.address.country ?? undefined,
            },
          },
        },
        // Only our own ID goes to Stripe. The webhook uses it to find the snapshot.
        client_reference_id: checkout.id,
        metadata: { checkoutId: checkout.id },
        success_url: `${siteUrl}/checkout/success?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${siteUrl}/checkout?left=payment`,
        expires_at: Math.floor(Date.now() / 1000) + 60 * 60, // the payment page stays open for 1 hour
      },
      { idempotencyKey: checkout.id }, // if this request is retried, Stripe returns the same page instead of a new one
    );

    sessionId = session.id;
    await db.update(checkouts).set({ stripeSessionId: session.id }).where(eq(checkouts.id, checkout.id));
    if (!session.url) throw new Error("Stripe did not return a payment page URL.");
    paymentPageUrl = session.url;
  } catch (error) {
    console.error("Could not create a Stripe Checkout Session:", error);
    // If the page was created but we failed right after, close it: a page with no snapshot behind
    // it must never be payable.
    if (sessionId) await getStripe().checkout.sessions.expire(sessionId).catch(() => {});
    await db.delete(checkouts).where(eq(checkouts.id, checkout.id));
    return { error: "We couldn't open the payment page. Nothing was charged and your cart is unchanged. Try again in a minute." };
  }

  // 7. Send the browser to Stripe. redirect() works by throwing, so it must stay outside try/catch.
  redirect(paymentPageUrl);
}
