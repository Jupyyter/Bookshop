"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState } from "react";
import { ConnectGoogleButton } from "@/components/auth-forms";
import { CheckIcon } from "@/components/icons";
import { Modal, ModalBody, ModalFooter } from "@/components/modal";
import { authClient } from "@/lib/auth-client";

// "Account information" on the account page: who you are and how you sign in, with pop-ups to
// change the username and the password. Both go through Better Auth from the browser, like
// signing in does, so its checks and rate limits apply.

type Props = {
  username: string | null;
  email: string;
  memberSince: string;
  hasPassword: boolean;
  hasGoogle: boolean;
  googleEnabled: boolean;
};

export function AccountDetails({ username, email, memberSince, hasPassword, hasGoogle, googleEnabled }: Props) {
  const [open, setOpen] = useState<"username" | "password" | null>(null);
  const close = () => setOpen(null);

  return (
    <>
      <dl className="divide-y divide-line text-[0.9375rem]">
        <Row term="Username" action={<ChangeButton label="Change username" onClick={() => setOpen("username")} />}>
          {username ?? <span className="text-muted">Not chosen yet</span>}
        </Row>
        <Row term="Email">
          <span title={email}>{email}</span>
        </Row>
        <Row term="Password" action={hasPassword ? <ChangeButton label="Change password" onClick={() => setOpen("password")} /> : null}>
          {hasPassword ? <span aria-label="Set, hidden">••••••••••</span> : <span className="text-muted">None (Google)</span>}
        </Row>
        <Row term="Google">
          {hasGoogle ? (
            <span className="tag tag-ok">
              <CheckIcon className="size-4" />
              Connected
            </span>
          ) : (
            <span className="text-muted">Not connected</span>
          )}
        </Row>
        {!hasGoogle && googleEnabled && (
          <div className="py-1.5">
            <ConnectGoogleButton />
          </div>
        )}
        <Row term="With us since">{memberSince}</Row>
      </dl>

      <Modal open={open === "username"} onClose={close} title="Change your username">
        <UsernameForm current={username ?? ""} onDone={close} />
      </Modal>
      <Modal open={open === "password"} onClose={close} title="Change your password">
        <PasswordForm onDone={close} />
      </Modal>
    </>
  );
}

// The name small above the value, so a row fits the narrow box; "Change" on the right.
function Row({ term, action, children }: { term: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex items-end justify-between gap-3 py-1.5 first:pt-0 last:pb-0">
      <div className="min-w-0">
        <dt className="text-xs text-muted">{term}</dt>
        <dd className="truncate text-ink">{children}</dd>
      </div>
      {action && <dd className="shrink-0">{action}</dd>}
    </div>
  );
}

// "Change", read out as "Change username" or "Change password".
function ChangeButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="btn-text" aria-label={label} aria-haspopup="dialog">
      Change
    </button>
  );
}

type FormState = { error?: string; done?: boolean; value?: string } | null;

function UsernameForm({ current, onDone }: { current: string; onDone: () => void }) {
  const router = useRouter();
  const [state, action, pending] = useActionState<FormState, FormData>(async (_previous, form) => {
    const username = String(form.get("username") ?? "").trim();
    if (username.toLowerCase() === current.toLowerCase() && username === current) return { done: true };
    const { error } = await authClient.updateUser({ username, displayUsername: username });
    if (error) {
      const message =
        error.code === "USERNAME_IS_ALREADY_TAKEN"
          ? "That username is taken. Try another one."
          : error.code === "INVALID_USERNAME" || error.code === "USERNAME_TOO_SHORT" || error.code === "USERNAME_TOO_LONG"
            ? "Usernames are 3 to 30 characters: letters, numbers, spaces, dots, hyphens and underscores."
            : error.status === 429
              ? "Too many attempts. Wait a minute, then try again."
              : error.message || "Something went wrong. Please try again.";
      return { error: message, value: username };
    }
    router.refresh(); // the header and this page show the new name
    return { done: true };
  }, null);

  useEffect(() => {
    if (state?.done) onDone();
  }, [state, onDone]);

  return (
    <form action={action}>
      <ModalBody>
        <label className="block">
          <span className="label">New username</span>
          <input
            name="username"
            defaultValue={state?.value ?? current}
            required
            minLength={3}
            maxLength={30}
            autoComplete="username"
            className="field"
            aria-invalid={Boolean(state?.error)}
          />
          <span className="hint block">3 to 30 characters: letters, numbers, spaces, dots, hyphens or underscores. You sign in with it (or your email) from now on.</span>
        </label>
        {state?.error && (
          <p role="alert" className="notice notice-error font-medium">
            {state.error}
          </p>
        )}
      </ModalBody>
      <ModalFooter>
        <button type="button" onClick={onDone} disabled={pending} className="btn btn-secondary">
          Cancel
        </button>
        <button type="submit" disabled={pending} className="btn btn-primary">
          {pending ? "Saving…" : "Save username"}
        </button>
      </ModalFooter>
    </form>
  );
}

function PasswordForm({ onDone }: { onDone: () => void }) {
  const [state, action, pending] = useActionState<FormState, FormData>(async (_previous, form) => {
    const newPassword = String(form.get("password"));
    if (newPassword !== String(form.get("confirm"))) return { error: "The two new passwords don't match." };
    const { error } = await authClient.changePassword({
      currentPassword: String(form.get("current")),
      newPassword,
      revokeOtherSessions: true, // sign out every other device, in case someone else knew the old password
    });
    if (error) {
      if (error.code === "INVALID_PASSWORD") return { error: "Your current password is wrong." };
      if (error.status === 429) return { error: "Too many attempts. Wait a minute, then try again." };
      return { error: error.message || "Something went wrong. Please try again." };
    }
    return { done: true };
  }, null);

  if (state?.done) {
    return (
      <>
        <ModalBody>
          <p role="status" className="notice notice-ok">
            Password changed. Every other device you were signed in on has been signed out.
          </p>
        </ModalBody>
        <ModalFooter>
          <button type="button" onClick={onDone} className="btn btn-primary">
            Done
          </button>
        </ModalFooter>
      </>
    );
  }

  const field = (name: string, label: string, autoComplete: string, hint?: string) => (
    <label className="block">
      <span className="label">{label}</span>
      <input name={name} type="password" required minLength={name === "current" ? 1 : 8} maxLength={128} autoComplete={autoComplete} className="field" />
      {hint && <span className="hint block">{hint}</span>}
    </label>
  );

  return (
    <form action={action}>
      <ModalBody>
        {field("current", "Current password", "current-password")}
        {field("password", "New password", "new-password", "At least 8 characters.")}
        {field("confirm", "New password again", "new-password")}
        {state?.error && (
          <p role="alert" className="notice notice-error font-medium">
            {state.error}
          </p>
        )}
      </ModalBody>
      <ModalFooter note="Changing it signs you out on every other device.">
        <button type="button" onClick={onDone} disabled={pending} className="btn btn-secondary">
          Cancel
        </button>
        <button type="submit" disabled={pending} className="btn btn-primary">
          {pending ? "Saving…" : "Change password"}
        </button>
      </ModalFooter>
    </form>
  );
}
