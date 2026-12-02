"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState } from "react";
import { authClient } from "@/lib/auth-client";

// The account forms. Each one calls Better Auth from the browser (authClient → /api/auth/*),
// where Better Auth checks the request's origin and limits repeated attempts.

// After an action, React clears the form. Returning what was typed (never passwords) and using it as
// defaultValue puts it back, so a typo in the password doesn't also wipe the email.
type FormState = { error?: string; done?: boolean; email?: string; username?: string; login?: string } | null;
type AuthError = { status: number; code?: string; message?: string };

function describe(error: AuthError): string {
  if (error.status === 429) return "Too many attempts. Wait a minute, then try again.";
  return error.message || "Something went wrong. Please try again.";
}

const text = (form: FormData, name: string) => String(form.get(name) ?? "").trim();

// ---------- small building blocks ----------

function Field(props: { label: string; name: string; type?: string; autoComplete?: string; minLength?: number; maxLength?: number; pattern?: string; title?: string; defaultValue?: string; hint?: string }) {
  const { label, hint, type = "text", maxLength, ...input } = props;
  return (
    <label className="block">
      <span className="label">{label}</span>
      <input {...input} type={type} required maxLength={maxLength ?? (type === "password" ? 128 : 254)} className="field" />
      {hint && <span className="hint block">{hint}</span>}
    </label>
  );
}

function Submit({ pending, label, pendingLabel }: { pending: boolean; label: string; pendingLabel: string }) {
  return (
    <button type="submit" disabled={pending} className="btn btn-primary btn-block">
      {pending ? pendingLabel : label}
    </button>
  );
}

function ErrorMessage({ state }: { state: FormState }) {
  if (!state?.error) return null;
  return (
    <p role="alert" className="notice notice-error font-medium">
      {state.error}
    </p>
  );
}

export function Notice({ children }: { children: React.ReactNode }) {
  return <p className="notice">{children}</p>;
}

// ---------- sign in ----------

export function SignInForm({ next }: { next: string }) {
  const router = useRouter();
  const [state, action, pending] = useActionState<FormState, FormData>(async (_previous, form) => {
    const login = text(form, "login");
    const password = String(form.get("password"));
    // An "@" means an email address; anything else is a username.
    const { error } = login.includes("@")
      ? await authClient.signIn.email({ email: login, password, callbackURL: next }) // callbackURL: where the "confirm your email" link leads, if one gets sent now
      : await authClient.signIn.username({ username: login, password, callbackURL: next });
    if (error) {
      if (error.status === 403) return { login, error: "Confirm your email address first. We've just sent you a new link." };
      if (error.status === 401 || error.code === "INVALID_USERNAME_OR_PASSWORD" || error.code === "INVALID_USERNAME") {
        return { login, error: "That email or username and password don't match an account." };
      }
      return { login, error: describe(error) };
    }
    router.push(next);
    router.refresh(); // re-render server parts (like the header) now that you're signed in
    return { done: true };
  }, null);

  return (
    <form action={action} className="mt-6 space-y-4">
      <Field label="Email or username" name="login" autoComplete="username" defaultValue={state?.login} />
      <Field label="Password" name="password" type="password" autoComplete="current-password" />
      <ErrorMessage state={state} />
      <Submit pending={pending} label="Sign in" pendingLabel="Signing in…" />
      <p className="flex flex-wrap justify-between gap-x-6 gap-y-2 text-[0.9375rem]">
        <Link href="/forgot-password" className="link">
          Forgot your password?
        </Link>
        <Link href={`/sign-up${next !== "/account" ? `?next=${encodeURIComponent(next)}` : ""}`} className="link">
          Create an account
        </Link>
      </p>
    </form>
  );
}

// ---------- sign up ----------

export function SignUpForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(async (_previous, form) => {
    const email = text(form, "email");
    const username = text(form, "username");
    const password = String(form.get("password"));
    if (password !== String(form.get("confirm"))) return { username, email, error: "The two passwords don't match. Type them again." };

    const { error } = await authClient.signUp.email({
      username,
      name: username, // the name the shop greets you with; there is no separate "full name" to fill in
      email,
      password,
      callbackURL: next, // the confirmation link signs you in and lands here
    });
    if (error) {
      const message =
        error.code === "USERNAME_IS_ALREADY_TAKEN"
          ? "That username is taken. Try another one."
          : error.code === "INVALID_USERNAME" || error.code === "USERNAME_TOO_SHORT" || error.code === "USERNAME_TOO_LONG"
            ? "Usernames are 3 to 30 characters: letters, numbers, spaces, dots, hyphens and underscores."
            : describe(error);
      return { username, email, error: message };
    }
    return { done: true, email };
  }, null);

  if (state?.done) {
    return (
      <div className="panel mt-6 space-y-3">
        <h2 className="section-title">Check your email</h2>
        <p className="text-ink-soft">
          We sent a link to <strong className="text-ink">{state.email}</strong>. Open it to confirm your address and finish creating your account. The link works for 24 hours.
        </p>
        <p className="text-[0.9375rem] text-muted">Nothing arrived? Look in your spam folder. If this email already has an account, we sent you a note about that instead.</p>
      </div>
    );
  }

  return (
    <form action={action} className="mt-6 space-y-4">
      <Field
        label="Username"
        name="username"
        autoComplete="username"
        minLength={3}
        maxLength={30}
        defaultValue={state?.username}
        hint="3 to 30 characters: letters, numbers, spaces, dots, hyphens or underscores. You can sign in with it instead of your email."
      />
      <Field label="Email" name="email" type="email" autoComplete="email" defaultValue={state?.email} />
      <Field label="Password" name="password" type="password" autoComplete="new-password" minLength={8} hint="At least 8 characters." />
      <Field label="Password again" name="confirm" type="password" autoComplete="new-password" minLength={8} />
      <ErrorMessage state={state} />
      <Submit pending={pending} label="Create account" pendingLabel="Creating your account…" />
      <p className="text-[0.9375rem]">
        Already have an account?{" "}
        <Link href={`/sign-in${next !== "/account" ? `?next=${encodeURIComponent(next)}` : ""}`} className="link">
          Sign in
        </Link>
      </p>
    </form>
  );
}

// ---------- forgot / reset password ----------

export function ForgotPasswordForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(async (_previous, form) => {
    const email = text(form, "email");
    const { error } = await authClient.requestPasswordReset({ email, redirectTo: "/reset-password" });
    if (error) return { email, error: describe(error) };
    return { done: true, email };
  }, null);

  if (state?.done) {
    return (
      <p className="notice notice-ok mt-6">
        If there&apos;s an account for <strong>{state.email}</strong>, a link to choose a new password is on its way. It works for 1 hour.
      </p>
    );
  }

  return (
    <form action={action} className="mt-6 space-y-4">
      <Field label="Email" name="email" type="email" autoComplete="email" defaultValue={state?.email} />
      <ErrorMessage state={state} />
      <Submit pending={pending} label="Send me a link" pendingLabel="Sending…" />
    </form>
  );
}

export function ResetPasswordForm({ token }: { token: string }) {
  const router = useRouter();
  const [state, action, pending] = useActionState<FormState, FormData>(async (_previous, form) => {
    const newPassword = String(form.get("password"));
    if (newPassword !== String(form.get("confirm"))) return { error: "The two passwords don't match." };
    const { error } = await authClient.resetPassword({ newPassword, token });
    if (error) {
      if (error.status === 400 && error.code === "INVALID_TOKEN") {
        return { error: "This link has expired or was already used. Ask for a new one." };
      }
      return { error: describe(error) };
    }
    router.push("/sign-in?reset=1");
    return { done: true };
  }, null);

  return (
    <form action={action} className="mt-6 space-y-4">
      <Field label="New password" name="password" type="password" autoComplete="new-password" minLength={8} hint="At least 8 characters." />
      <Field label="New password again" name="confirm" type="password" autoComplete="new-password" minLength={8} />
      <ErrorMessage state={state} />
      <Submit pending={pending} label="Save new password" pendingLabel="Saving…" />
    </form>
  );
}

// ---------- signed-in extras ----------

export function SignOutButton() {
  const router = useRouter();
  const [, action, pending] = useActionState<FormState>(async () => {
    await authClient.signOut();
    router.push("/");
    router.refresh();
    return null;
  }, null);

  return (
    <form action={action}>
      <button type="submit" disabled={pending} className="btn btn-secondary">
        {pending ? "Signing out…" : "Sign out"}
      </button>
    </form>
  );
}

// ---------- Google ----------

function GoogleLogo() {
  // Google's "G" mark, using the SVG markup Google publishes in its sign-in branding guidelines
  // (https://developers.google.com/identity/branding-guidelines). To be certain it is pixel-exact,
  // replace it with the file from Google's downloadable kit.
  return (
    <svg viewBox="0 0 48 48" className="size-5" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}

// Sends the browser to Google. Google sends it back to /api/auth/callback/google, where Better Auth
// signs you in (creating the account the first time) and then forwards you to `next`.
export function GoogleButton({ next }: { next: string }) {
  const [state, action, pending] = useActionState<FormState>(async () => {
    const { error } = await authClient.signIn.social({
      provider: "google",
      callbackURL: next,
      errorCallbackURL: "/sign-in", // if anything goes wrong, come back here with ?error=…
    });
    if (error) return { error: describe(error) };
    return null; // the browser is already on its way to Google
  }, null);

  return (
    <form action={action} className="mt-6">
      <button type="submit" disabled={pending} className="btn btn-secondary btn-block gap-3">
        <GoogleLogo />
        {pending ? "Opening Google…" : "Continue with Google"}
      </button>
      <ErrorMessage state={state} />
      <div className="mt-6 flex items-center gap-3 text-sm text-muted">
        <span className="h-px flex-1 bg-line" />
        or
        <span className="h-px flex-1 bg-line" />
      </div>
    </form>
  );
}

// On the account page: add Google as a second way into an existing account.
export function ConnectGoogleButton() {
  const [state, action, pending] = useActionState<FormState>(async () => {
    const { error } = await authClient.linkSocial({
      provider: "google",
      callbackURL: "/account",
      errorCallbackURL: "/account",
    });
    if (error) return { error: describe(error) };
    return null;
  }, null);

  return (
    <form action={action}>
      <button type="submit" disabled={pending} className="btn btn-secondary gap-3">
        <GoogleLogo />
        {pending ? "Opening Google…" : "Connect Google"}
      </button>
      <ErrorMessage state={state} />
    </form>
  );
}
