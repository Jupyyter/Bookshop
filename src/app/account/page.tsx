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
import { googleSignInEnabled } from "@/lib/auth";
import { formatDate } from "@/lib/dates";
import { listOrdersForUser, orderNumber } from "@/lib/orders";
import { formatPrice } from "@/lib/pricing";
import { listReturnsForUser, processDueRefunds, returnProgress } from "@/lib/returns";
import { listSavedCards } from "@/lib/saved-cards";
import { getCurrentUser } from "@/lib/session";
import { SITE_NAME } from "@/lib/site";
import { guessCountry, viewerTimeZone } from "@/lib/visitor";

export const metadata: Metadata = { title: "Your account", robots: { index: false } };

type Props = PageProps<"/account">;

// Everything about the account on one page, as boxes side by side: who you are, your latest orders
// and returns, a couple of addresses and cards. "See all" opens the rest in a pop-up, and adding or
// changing something happens in a pop-up too; only an order's or a return's own page (with its
// tracking) is somewhere else.
const PREVIEW = 3; // orders and returns shown before "See all"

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

  const [orders, savedAddresses, returns, signInMethods, timeZone, country] = await Promise.all([
    listOrdersForUser(user),
    listAddresses(user.id),
    listReturnsForUser(user.id),
    // How this account can sign in: "credential" is a password, "google" is Google.
    db.select({ providerId: accounts.providerId }).from(accounts).where(eq(accounts.userId, user.id)),
    viewerTimeZone(),
    guessCountry(),
  ]);
  const displayName = user.displayUsername || user.username || user.name;
  const publishableKey = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY ?? "";

  const returnRows = (list: typeof returns) => (
    <ul className="divide-y divide-line">
      {list.map((ret) => {
        const progress = returnProgress(ret);
        return (
          <li key={ret.id}>
            <Link href={`/account/returns/${ret.id}`} className="group block py-2 text-[0.9375rem]">
              <span className="flex items-baseline justify-between gap-3">
                <span className="font-semibold whitespace-nowrap group-hover:underline">Return {ret.returnCode}</span>
                <span className="font-bold tabular-nums">{formatPrice(ret.refundCents)}</span>
              </span>
              <span className="mt-0.5 flex items-center justify-between gap-3">
                <span className="min-w-0 truncate text-sm text-muted">
                  {formatDate(ret.createdAt, timeZone)}, order {orderNumber(ret.orderId)}
                </span>
                <span className={`tag shrink-0 ${progress.step === 3 ? "tag-ok" : ""}`}>{progress.label}</span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="page-title">Hello, {displayName}</h1>
        <SignOutButton />
      </div>

      {typeof error === "string" && (
        <div className="mt-4">
          <Notice>{linkErrorMessage(error)}</Notice>
        </div>
      )}

      {/* All five boxes side by side on a wide window; three, then two, per row as it narrows;
          one column on a phone. */}
      <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        <AccountPanel id="info" title="Account information">
          <AccountDetails
            username={user.displayUsername || user.username || null}
            email={user.email}
            memberSince={formatDate(user.createdAt, timeZone)}
            hasPassword={signInMethods.some((method) => method.providerId === "credential")}
            hasGoogle={signInMethods.some((method) => method.providerId === "google")}
            googleEnabled={googleSignInEnabled}
          />
        </AccountPanel>

        <AccountPanel
          id="orders"
          title="Orders"
          count={orders.length}
          actions={
            orders.length > PREVIEW && (
              <SeeAll count={orders.length} title="Your orders">
                <OrderRows orders={orders} timeZone={timeZone} compact />
              </SeeAll>
            )
          }
        >
          {orders.length === 0 ? (
            <p className="text-[0.9375rem] text-muted">
              Nothing ordered yet.{" "}
              <Link href="/c/bestsellers" className="link">
                Browse the bestsellers
              </Link>
            </p>
          ) : (
            <OrderRows orders={orders.slice(0, PREVIEW)} timeZone={timeZone} compact />
          )}
        </AccountPanel>

        <AccountPanel
          id="returns"
          title="Returns"
          count={returns.length}
          actions={
            returns.length > PREVIEW && (
              <SeeAll count={returns.length} title="Your returns">
                {returnRows(returns)}
              </SeeAll>
            )
          }
        >
          {returns.length === 0 ? (
            <p className="text-[0.9375rem] text-muted">Nothing returned. To send books back, open a delivered order and press Return books.</p>
          ) : (
            returnRows(returns.slice(0, PREVIEW))
          )}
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

// "Connect Google" comes back here with ?error=… when it didn't work.
function linkErrorMessage(code: string): string {
  switch (code) {
    case "email_doesn't_match":
      return "That Google account uses a different email than this account, so it wasn't connected.";
    case "account_already_linked_to_different_user":
      return `That Google account is already connected to a different ${SITE_NAME} account.`;
    case "access_denied":
      return "Connecting Google was cancelled.";
    default:
      return "Connecting Google didn't work. Try again in a minute.";
  }
}
