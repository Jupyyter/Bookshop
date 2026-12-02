import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { GoogleButton, SignUpForm } from "@/components/auth-forms";
import { googleSignInEnabled } from "@/lib/auth";
import { getCurrentUser, safeNextPath } from "@/lib/session";
import { AccountBenefits } from "@/components/account-benefits";

export const metadata: Metadata = { title: "Create an account" };

type SearchParams = PageProps<"/sign-up">["searchParams"];

export default function SignUpPage({ searchParams }: PageProps<"/sign-up">) {
  return (
    <main className="wrap page">
      <div className="grid gap-x-16 gap-y-10 lg:grid-cols-[minmax(0,28rem)_minmax(0,1fr)] lg:items-start">
        <div>
          <h1 className="page-title">Create an account</h1>
          <p className="lead">Follow your orders from any device, keep a wishlist, and save your addresses and cards for a faster checkout. Buying without an account works too.</p>
          <Suspense fallback={null}>
            <SignUpContent searchParams={searchParams} />
          </Suspense>
        </div>
        <AccountBenefits />
      </div>
    </main>
  );
}

async function SignUpContent({ searchParams }: { searchParams: SearchParams }) {
  const next = safeNextPath((await searchParams).next);
  if (await getCurrentUser()) redirect(next);
  return (
    <>
      {googleSignInEnabled && <GoogleButton next={next} />}
      <SignUpForm next={next} />
    </>
  );
}
