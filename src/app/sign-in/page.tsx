import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { GoogleButton, Notice, SignInForm } from "@/components/auth-forms";
import { googleSignInEnabled } from "@/lib/auth";
import { getCurrentUser, safeNextPath } from "@/lib/session";
import { AccountBenefits } from "@/components/account-benefits";

export const metadata: Metadata = { title: "Sign in" };

type SearchParams = PageProps<"/sign-in">["searchParams"];

export default function SignInPage({ searchParams }: PageProps<"/sign-in">) {
  return (
    <main className="wrap page">
      <div className="grid gap-x-16 gap-y-10 lg:grid-cols-[minmax(0,28rem)_minmax(0,1fr)] lg:items-start">
        <div>
          <h1 className="page-title">Sign in</h1>
          <p className="lead">With your email address or your username.</p>
          <Suspense fallback={null}>
            <SignInContent searchParams={searchParams} />
          </Suspense>
        </div>
        <AccountBenefits />
      </div>
    </main>
  );
}

async function SignInContent({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const next = safeNextPath(params.next);
  if (await getCurrentUser()) redirect(next); // already signed in

  return (
    <>
      {params.reset && (
        <div className="mt-6">
          <Notice>Your password was changed. Sign in with the new one.</Notice>
        </div>
      )}
      {typeof params.error === "string" && (
        <div className="mt-6">
          <Notice>{errorMessage(params.error)}</Notice>
        </div>
      )}
      {googleSignInEnabled && <GoogleButton next={next} />}
      <SignInForm next={next} />
    </>
  );
}

// Messages for the ?error=… that lands here: from our own expired-link redirect, or from Better Auth
// when signing in with Google didn't work out.
function errorMessage(code: string): string {
  switch (code) {
    case "invalid_link":
      return "That link has expired or was already used. Sign in and we'll email you a fresh one.";
    case "account_not_linked":
      return "There's already an account with this email, but it hasn't been confirmed yet. Open the confirmation link we emailed you, then Google sign-in will work too.";
    case "email_not_verified":
      return "Google hasn't confirmed that this email address is yours, so we've emailed you a link to confirm it. Open it and you're signed in.";
    case "access_denied":
      return "Google sign-in was cancelled.";
    default:
      return "Signing in with Google didn't work. Try again, or sign in with your email or username.";
  }
}
