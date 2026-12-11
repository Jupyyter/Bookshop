import { eq } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { after, connection } from "next/server";
import { Suspense } from "react";
import { AccountDetails } from "@/components/account-details";
import { AccountPanel } from "@/components/account-panel";
import { AddressBook } from "@/components/address-book";
import { Notice, SignOutButton } from "@/components/auth-forms";
import { OrderRows } from "@/components/order-rows";
import { SavedCards } from "@/components/saved-cards";
import { SeeAll } from "@/components/see-all";
import { db } from "@/db";
import { accounts, MAX_ADDRESSES } from "@/db/schema";
import { addressLines, listAddresses } from "@/lib/addresses";
import { formatDate } from "@/lib/dates";
import { listOrdersForUser } from "@/lib/orders";
import { processDueRefunds } from "@/lib/returns";
import { listSavedCards } from "@/lib/saved-cards";
import { getCurrentUser } from "@/lib/session";
import { guessCountry, viewerTimeZone } from "@/lib/visitor";

export const metadata: Metadata = { title: "Your account", robots: { index: false } };

type Props = PageProps<"/account">;

// Everything about the account on one page. The orders take the wide column: each with its covers
// and where it stands, returns and refunds included (a return belongs to its order and is followed
// on the order's page). Beside them, narrower: who you are, the addresses and the saved cards.
// "See all" opens the rest of the orders in a pop-up; adding or changing something happens in a
// pop-up too.
const PREVIEW = 5; // orders shown before "See all"

export default function AccountPage({ searchParams }: Props) {
  return (
    <main className="wrap page">
      <Suspense fallback={<div className="skeleton h-96" />}>
        <AccountContent searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function AccountContent({ searchParams }: Pick<Props, "searchParams">) {
  await connection();

  const { error, card } = await searchParams;
  const user = await getCurrentUser();
  if (!user) {
    // The "confirm your email" link lands here. If its token was bad, Better Auth adds ?error=…
    redirect(error ? "/sign-in?error=invalid_link" : "/sign-in?next=/account");
  }
  after(processDueRefunds); // once this page is sent: refund any returns whose books have arrived

  const [orders, savedAddresses, signInMethods, timeZone, country] = await Promise.all([
    listOrdersForUser(user),
    listAddresses(user.id),
    // How this account can sign in: "credential" is a password (an account made with Google has none).
    db.select({ providerId: accounts.providerId }).from(accounts).where(eq(accounts.userId, user.id)),
    viewerTimeZone(),
    guessCountry(),
  ]);
  const displayName = user.displayUsername || user.username || user.name;
  const publishableKey = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY ?? "";

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="page-title">Hello, {displayName}</h1>
          <p className="lead">Your orders, addresses and cards, all in one place.</p>
        </div>
        <SignOutButton />
      </div>

      {typeof error === "string" && (
        <div className="mt-4">
          <Notice>That link has expired or was already used. Nothing has changed on your account.</Notice>
        </div>
      )}

      {/* Wide: the orders on the left, the smaller boxes stacked on the right. Narrow: one column,
          orders first. */}
      <div className="mt-8 grid grid-cols-[minmax(0,1fr)] items-start gap-5 lg:grid-cols-[minmax(0,1fr)_21rem] xl:grid-cols-[minmax(0,1fr)_23rem]">
        <section id="orders" aria-labelledby="orders-title" className="panel p-4 sm:p-6">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-line pb-3">
            <h2 id="orders-title" className="text-xl sm:text-2xl">
              Orders and returns
              {orders.length > 0 && <span className="ml-2 font-sans text-sm font-semibold text-muted">{orders.length}</span>}
            </h2>
            <p className="text-sm text-muted">Open an order to follow it, see what was in it or send books back.</p>
          </div>
          {orders.length === 0 ? (
            <div className="py-8">
              <p className="text-ink-soft">Nothing ordered yet. Your orders appear here as soon as they&apos;re paid, with their tracking and any returns.</p>
              <Link href="/c/bestsellers" className="btn btn-primary mt-5">
                Browse the bestsellers
              </Link>
            </div>
          ) : (
            <>
              <OrderRows orders={orders.slice(0, PREVIEW)} timeZone={timeZone} />
              {orders.length > PREVIEW && (
                <div className="border-t border-line pt-3">
                  <SeeAll count={orders.length} title="Your orders">
                    <OrderRows orders={orders} timeZone={timeZone} />
                  </SeeAll>
                </div>
              )}
            </>
          )}
        </section>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1">
          <AccountPanel id="info" title="Account information">
            <AccountDetails
              username={user.displayUsername || user.username || null}
              email={user.email}
              memberSince={formatDate(user.createdAt, timeZone)}
              hasPassword={signInMethods.some((method) => method.providerId === "credential")}
            />
          </AccountPanel>

          <AddressBook
            max={MAX_ADDRESSES}
            defaultCountry={country}
            addresses={savedAddresses.map((address) => ({
              id: address.id,
              label: address.label ?? "",
              isDefault: address.isDefault,
              lines: addressLines(address),
              country: address.country,
              fullName: address.fullName,
              line1: address.line1,
              line2: address.line2 ?? "",
              city: address.city,
              region: address.region ?? "",
              postalCode: address.postalCode ?? "",
              phone: address.phone ?? "",
            }))}
          />

          {/* The cards come from Stripe, which can take a moment: the rest of the page doesn't wait. */}
          <Suspense
            fallback={
              <AccountPanel id="cards" title="Saved cards">
                <div className="skeleton h-16" />
              </AccountPanel>
            }
          >
            <Cards userId={user.id} publishableKey={publishableKey.startsWith("pk_test_") ? publishableKey : null} justSaved={card === "saved"} />
          </Suspense>
        </div>
      </div>
    </>
  );
}

async function Cards({ userId, publishableKey, justSaved }: { userId: string; publishableKey: string | null; justSaved: boolean }) {
  let cards: Awaited<ReturnType<typeof listSavedCards>> = [];
  let unavailable = false;
  try {
    cards = await listSavedCards(userId);
  } catch (error) {
    console.error("Could not list the saved cards:", error);
    unavailable = true;
  }
  if (unavailable) {
    return (
      <AccountPanel id="cards" title="Saved cards">
        <p className="text-[0.9375rem] text-warn">Your saved cards can&apos;t be shown right now. Try again in a minute.</p>
      </AccountPanel>
    );
  }
  return <SavedCards cards={cards} publishableKey={publishableKey} justSaved={justSaved} />;
}
