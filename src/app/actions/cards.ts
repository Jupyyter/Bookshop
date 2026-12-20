"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { CURRENCY } from "@/lib/pricing";
import { findStripeCustomerId, getOrCreateStripeCustomerId } from "@/lib/saved-cards";
import { getCurrentUser } from "@/lib/session";
import { getStripe } from "@/lib/stripe";

const CARD_ID = /^pm_[A-Za-z0-9]+$/;

const SETUP_ID = /^seti_[A-Za-z0-9]+$/;

// The card form inside the account page's pop-up (Stripe's Payment Element). Step 1: a
// SetupIntent, Stripe's "about to save a card for this customer, nothing is charged". The form in
// the browser sends the card number straight to Stripe with its secret; it never passes through here.
export async function startCardSetup(): Promise<{ clientSecret: string } | { error: string }> {
  const user = await getCurrentUser();
  if (!user) return { error: "Sign in again to add a card." };
  try {
    const intent = await getStripe().setupIntents.create({
      customer: await getOrCreateStripeCustomerId(user),
      allowed_payment_method_types: ["card"],
      usage: "off_session",
    });
    if (intent.client_secret) return { clientSecret: intent.client_secret };
  } catch (error) {
    console.error("Could not start saving a card:", error);
  }
  return { error: "The card form didn't open. Try again in a minute." };
}

// Step 2, once Stripe has confirmed the card: mark it as one to offer on the payment page (on its own,
// Stripe only offers saved cards marked "always"; the payment page asks for every saved card anyway,
// see actions/checkout.ts). The ID comes from the browser, so it is checked to belong to this
// account's customer first.
export async function finishCardSetup(setupIntentId: string): Promise<void> {
  const user = await getCurrentUser();
  if (!user || !SETUP_ID.test(setupIntentId)) return;
  const customerId = await findStripeCustomerId(user.id);
  if (!customerId) return;
  try {
    const intent = await getStripe().setupIntents.retrieve(setupIntentId);
    const owner = typeof intent.customer === "string" ? intent.customer : intent.customer?.id;
    const card = typeof intent.payment_method === "string" ? intent.payment_method : intent.payment_method?.id;
    if (owner !== customerId || intent.status !== "succeeded" || !card) return;
    await getStripe().paymentMethods.update(card, { allow_redisplay: "always" });
  } catch (error) {
    console.error("Could not finish saving the card:", error);
  }
  refresh();
}

// Without a publishable key there is no card form to show on the page, so this opens Stripe's own
// page that only saves a card (Checkout in "setup" mode: nothing is charged).
export async function addCard(): Promise<{ error: string }> {
  const user = await getCurrentUser();
  if (!user) redirect("/sign-in?next=/account");
  const siteUrl = process.env.SITE_URL;
  if (!siteUrl) throw new Error("SITE_URL is not set. Add it to .env.local.");

  let url: string | null;
  try {
    const session = await getStripe().checkout.sessions.create({
      mode: "setup",
      customer: await getOrCreateStripeCustomerId(user),
      currency: CURRENCY,
      allowed_payment_method_types: ["card"],
      // This page only saves a card to the account, so no Link box ("Save my information for faster
      // checkout") on it: that would save the card a second time, with Stripe instead of with us.
      wallet_options: { link: { display: "never" } },
      success_url: `${siteUrl}/account?card=saved#cards`,
      cancel_url: `${siteUrl}/account#cards`,
    });
    url = session.url;
  } catch (error) {
    console.error("Could not open Stripe's add-card page:", error);
    return { error: "Could not open the card page. Try again in a minute." };
  }
  if (!url) return { error: "Could not open the card page. Try again in a minute." };
  redirect(url); // outside try/catch, because redirect() works by throwing
}

export async function removeCard(formData: FormData): Promise<void> {
  const user = await getCurrentUser();
  if (!user) redirect("/sign-in?next=/account");

  const cardId = String(formData.get("cardId") ?? "");
  if (!CARD_ID.test(cardId)) return;

  // The card ID came from the browser, so it could be anyone's. Only remove it if it belongs to
  // THIS account's Stripe customer.
  const customerId = await findStripeCustomerId(user.id);
  if (!customerId) return;
  try {
    const card = await getStripe().paymentMethods.retrieve(cardId);
    const owner = typeof card.customer === "string" ? card.customer : card.customer?.id;
    if (owner !== customerId) return;
    await getStripe().paymentMethods.detach(cardId);
  } catch (error) {
    console.error("Could not remove the card:", error); // e.g. it was already removed in another tab
  }
  refresh();
}
