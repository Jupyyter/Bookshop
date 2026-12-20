import { eq } from "drizzle-orm";
import { db } from "@/db";
import { stripeCustomers } from "@/db/schema";
import type { User } from "@/lib/auth";
import { getStripe } from "@/lib/stripe";

// Saved cards live at Stripe, never in our database. Card numbers are something we must not store
// (that would bring heavy security rules, called PCI DSS, onto the shop). Stripe keeps them on a
// "customer" object; we only keep the customer's ID next to the account.

export async function findStripeCustomerId(userId: string): Promise<string | null> {
  const [row] = await db
    .select({ id: stripeCustomers.stripeCustomerId })
    .from(stripeCustomers)
    .where(eq(stripeCustomers.userId, userId));
  return row?.id ?? null;
}

export async function getOrCreateStripeCustomerId(user: User): Promise<string> {
  const existing = await findStripeCustomerId(user.id);
  if (existing) return existing;

  // The idempotency key makes Stripe return the SAME customer if two requests race to create one.
  const customer = await getStripe().customers.create(
    { email: user.email, name: user.name, metadata: { userId: user.id } },
    { idempotencyKey: `customer-for-${user.id}` },
  );
  await db.insert(stripeCustomers).values({ userId: user.id, stripeCustomerId: customer.id }).onConflictDoNothing();
  return (await findStripeCustomerId(user.id)) ?? customer.id;
}

export type SavedCard = { id: string; brand: string; last4: string; expMonth: number; expYear: number };

// The cards this account chose to keep, newest first. Every one of them was saved by the buyer (on
// the account page, or by ticking "save" on Stripe's payment page). Some are marked "limited" at any
// given time only because of offerOnPaymentPage below; they are listed all the same.
export async function listSavedCards(userId: string): Promise<SavedCard[]> {
  const customerId = await findStripeCustomerId(userId);
  if (!customerId) return [];

  const { data } = await getStripe().customers.listPaymentMethods(customerId, { type: "card", limit: 20 });
  return data
    .filter((method) => method.card)
    .map((method) => ({
      id: method.id,
      brand: method.card!.brand,
      last4: method.card!.last4,
      expMonth: method.card!.exp_month,
      expYear: method.card!.exp_year,
    }));
}

// Stripe's payment page can't be told which saved card to start with: it offers the cards marked
// allow_redisplay "always" (Stripe's word for "the buyer agreed to see this card again") and fills
// in the newest of them. So before the page opens, the card picked on the checkout becomes the only
// one marked "always", and the others "limited": they stay saved and usable, the page just doesn't
// offer them this time. With "new", none is offered and the page starts with an empty card form.
// Returns false if the card isn't one of this customer's (its ID came from the browser).
export async function offerOnPaymentPage(customerId: string, cardId: string): Promise<boolean> {
  const stripe = getStripe();
  const { data } = await stripe.customers.listPaymentMethods(customerId, { type: "card", limit: 100 });
  if (cardId !== "new" && !data.some((method) => method.id === cardId)) return false;

  await Promise.all(
    data.map((method) => {
      const wanted = method.id === cardId ? "always" : "limited";
      return method.allow_redisplay === wanted ? null : stripe.paymentMethods.update(method.id, { allow_redisplay: wanted });
    }),
  );
  return true;
}
