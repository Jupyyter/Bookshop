"use client";

import Link from "next/link";
import { startTransition, useActionState, useState } from "react";
import { type StartReturnState, startReturn } from "@/app/actions/returns";
import { ReturnIcon } from "@/components/icons";
import { Modal, ModalBody, ModalFooter } from "@/components/modal";
import { formatPrice } from "@/lib/pricing";
import { RETURN_REASON_LABELS, RETURN_REASONS, type ReturnReason, refundFor } from "@/lib/return-rules";

type Line = { bookId: string; title: string; unitPriceCents: number; left: number };
type Props = { orderId: string; lines: Line[]; shippingCents: number };

// "Return books" on an order's page: the return form in a pop-up, so starting a return doesn't
// leave the order. (The same form also has a page of its own, /orders/…/return, for links.)
// It is an after-sales action, not something to do with an order, so it looks like a link and
// sits in the order's help box, apart from the order's own buttons.
export function ReturnButton({ deadline, ...props }: Props & { deadline: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="link inline-flex cursor-pointer items-center gap-1.5 font-semibold" aria-haspopup="dialog">
        <ReturnIcon className="size-4" />
        Return books
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Return books">
        <ReturnForm {...props} intro={`Returns are free until ${deadline}. Choose what you're sending back and our driver collects it from your address.`} onCancel={() => setOpen(false)} />
      </Modal>
    </>
  );
}

export function ReturnForm({ orderId, lines, shippingCents, intro, onCancel }: Props & { intro?: string; onCancel?: () => void }) {
  const [state, action, pending] = useActionState<StartReturnState, FormData>(startReturn, null);
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [reason, setReason] = useState<ReturnReason | "">("");

  // The same rule the server uses (from return-rules.ts), so the amount shown is the amount paid back.
  const chosen = lines.map((line) => ({ ...line, quantity: quantities[line.bookId] ?? 0 })).filter((line) => line.quantity > 0);
  const everything = chosen.reduce((sum, line) => sum + line.quantity, 0) === lines.reduce((sum, line) => sum + line.left, 0);
  const refund = reason ? refundFor({ lines: chosen, reason, returnsEverythingLeft: everything, shippingCents }) : null;

  // onSubmit instead of <form action>, so a mistake doesn't clear what was chosen.
  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    startTransition(() => action(form));
  }

  const fields = (
    <>
      <input type="hidden" name="orderId" value={orderId} />

      <fieldset>
        <legend className="section-title">Which books?</legend>
        <ul className="mt-3 divide-y divide-line border-y border-line">
          {lines.map((line) => (
            <li key={line.bookId} className="flex items-center justify-between gap-4 py-3">
              <span>
                <span className="block font-semibold">{line.title}</span>
                <span className="text-sm text-muted">
                  {formatPrice(line.unitPriceCents)} each, {line.left} can be returned
                </span>
              </span>
              <select
                name={`qty-${line.bookId}`}
                value={quantities[line.bookId] ?? 0}
                onChange={(event) => setQuantities({ ...quantities, [line.bookId]: Number(event.target.value) })}
                aria-label={`How many copies of ${line.title} to return`}
                className="field w-20"
              >
                {Array.from({ length: line.left + 1 }, (_, n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </li>
          ))}
        </ul>
      </fieldset>

      <fieldset>
        <legend className="section-title">Why are you returning them?</legend>
        <div className="mt-3 space-y-2.5">
          {RETURN_REASONS.map((value) => (
            <label key={value} className="choice py-3">
              <input type="radio" name="reason" value={value} checked={reason === value} onChange={() => setReason(value)} required />
              {RETURN_REASON_LABELS[value]}
            </label>
          ))}
        </div>
        <label className="mt-5 block">
          <span className="label">Anything else we should know? (optional)</span>
          <textarea name="note" maxLength={500} rows={3} className="field" />
        </label>
      </fieldset>

      <div className="panel-quiet">
        {refund && chosen.length > 0 ? (
          <>
            <p className="text-lg">
              You&apos;ll get back <strong>{formatPrice(refund.totalCents)}</strong>
            </p>
            <p className="mt-1 text-[0.9375rem] text-ink-soft">
              {refund.shippingCents > 0
                ? `That includes the ${formatPrice(refund.shippingCents)} you paid for delivery, because the mistake was ours.`
                : "Delivery is refunded when everything comes back because it arrived damaged or was the wrong book."}{" "}
              The money goes back to the card you paid with once the books reach us.
            </p>
          </>
        ) : (
          <p className="text-ink-soft">Choose the books and a reason to see how much you&apos;ll get back.</p>
        )}
      </div>

      {state?.error && (
        <p role="alert" className="notice notice-error font-medium">
          {state.error}
        </p>
      )}
    </>
  );
  const submitButton = (
    <button type="submit" disabled={pending || chosen.length === 0 || !reason} className="btn btn-primary">
      {pending ? "Starting your return…" : "Start the return"}
    </button>
  );

  if (onCancel) {
    // In the pop-up: the form scrolls between the title bar and the buttons, like every pop-up here.
    return (
      <form onSubmit={submit}>
        <ModalBody className="space-y-7">
          {intro && <p className="text-ink-soft">{intro}</p>}
          {fields}
        </ModalBody>
        <ModalFooter>
          <button type="button" onClick={onCancel} disabled={pending} className="btn btn-secondary">
            Cancel
          </button>
          {submitButton}
        </ModalFooter>
      </form>
    );
  }

  return (
    <form onSubmit={submit} className="mt-8 space-y-8">
      {fields}
      <div className="flex flex-wrap items-center gap-4">
        {submitButton}
        <Link href={`/orders/${orderId}`} className="btn btn-secondary">
          Cancel
        </Link>
      </div>
    </form>
  );
}
