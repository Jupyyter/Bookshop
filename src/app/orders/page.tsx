import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { OrderRows } from "@/components/order-rows";
import { findGuestCartId } from "@/lib/guest-cart";
import { listOrdersForCart, listOrdersForUser } from "@/lib/orders";
import { getCurrentUser } from "@/lib/session";
import { viewerTimeZone } from "@/lib/visitor";

export const metadata: Metadata = { title: "Your orders", robots: { index: false } };

export default function OrdersPage() {
  return (
    <main className="wrap page">
      <h1 className="page-title">Your orders</h1>
      <Suspense fallback={<div className="skeleton mt-6 h-48" />}>
        <OrderList />
      </Suspense>
    </main>
  );
}

async function OrderList() {
  await connection();

  // Signed in: every order of the account, from any device. Signed out: the orders placed from
  // this browser, plus a nudge to sign in.
  const user = await getCurrentUser();
  if (user) redirect("/account"); // an account's orders are a section of the account page
  const guestCartId = user ? null : await findGuestCartId();
  const orders = user ? await listOrdersForUser(user) : guestCartId ? await listOrdersForCart(guestCartId) : [];

  return (
    <>
      {!user && (
        <p className="notice mt-5">
          <Link href="/sign-in?next=/orders" className="link font-semibold">
            Sign in
          </Link>{" "}
          to see all your orders on any device. Orders you placed as a guest show up too, once you sign in with the same email.
        </p>
      )}

      {orders.length === 0 ? (
        <div className="mt-6">
          <p className="lead">{user ? "You haven't ordered anything yet." : "No orders have been placed from this browser yet."} An order appears here as soon as it is paid.</p>
          <Link href="/c/bestsellers" className="btn btn-primary mt-6">
            Browse the bestsellers
          </Link>
        </div>
      ) : (
        <OrderRows orders={orders} timeZone={await viewerTimeZone()} />
      )}
    </>
  );
}
