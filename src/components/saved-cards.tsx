"use client";

import { Elements, PaymentElement, useElements, useStripe } from "@stripe/react-stripe-js";
import { loadStripe, type Stripe } from "@stripe/stripe-js";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState, useTransition } from "react";
import { addCard, finishCardSetup, removeCard, startCardSetup } from "@/app/actions/cards";
import { AccountPanel, AddButton } from "@/components/account-panel";
import { LockIcon } from "@/components/icons";
import { Modal, ModalBody, ModalFooter } from "@/components/modal";

// "Saved cards" on the account page. Adding a card happens in a pop-up with Stripe's card form
// (the Payment Element): the card number is typed into a frame that belongs to Stripe, so it goes
// straight to Stripe and never reaches the shop. That needs the publishable key
// (NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY); without it, "Add a card" opens Stripe's own page instead.

export type CardView = { id: string; brand: string; last4: string; expMonth: number; expYear: number };

// "visa" → "Visa", "amex" → "American Express": how Stripe names a brand, the way people write it.
const BRANDS: Record<string, string> = { amex: "American Express", diners: "Diners Club", jcb: "JCB", mastercard: "Mastercard", unionpay: "UnionPay", visa: "Visa" };
const brandName = (brand: string) => BRANDS[brand] ?? brand.charAt(0).toUpperCase() + brand.slice(1);

// Stripe's script is loaded once, the first time a card form opens.
let stripeScript: Promise<Stripe | null> | null = null;

type Step = { step: "all" } | { step: "add"; fromList: boolean } | { step: "remove"; card: CardView; fromList: boolean };
const SHOWN = 1; // on the page itself; the others are one click away, under "See all"

// The first card, "See all" for the rest, and one pop-up whose steps follow each other (the whole
// list, then adding or removing a card), with an arrow at the top left back to the list.
export function SavedCards({ cards, publishableKey, justSaved, className }: { cards: CardView[]; publishableKey: string | null; justSaved: boolean; className?: string }) {
  const [view, setView] = useState<Step | null>(null);
  const close = () => setView(null);
  const back = view && view.step !== "all" && view.fromList ? () => setView({ step: "all" }) : undefined;
  const done = back ?? close;
  const remove = (fromList: boolean) => (card: CardView) => setView({ step: "remove", card, fromList });
  // With the publishable key, a card is added in the pop-up; without it, on Stripe's own page.
  const addButton = (fromList: boolean) =>
    publishableKey ? <AddButton label={fromList ? "Add a card" : "Add"} onClick={() => setView({ step: "add", fromList })} /> : <RedirectToStripe label={fromList ? "Add a card" : "Add"} />;

  return (
    <AccountPanel
      id="cards"
      title="Saved cards"
      count={cards.length}
      className={className}
      actions={
        <>
          {cards.length > SHOWN && (
            <button type="button" onClick={() => setView({ step: "all" })} className="btn-text" aria-haspopup="dialog">
              See all {cards.length}
            </button>
          )}
          {addButton(false)}
        </>
      }
    >
      {justSaved && (
        <p role="status" className="notice notice-ok mb-3 py-2 text-sm">
          Your card is saved.
        </p>
      )}
      {cards.length === 0 ? (
        <p className="text-[0.9375rem] text-muted">No saved cards yet. Add one, or tick the box on the payment page next time you pay. Stripe keeps them: we never see a full card number.</p>
      ) : (
        <CardList cards={cards.slice(0, SHOWN)} remove={remove(false)} />
      )}

      <Modal open={view !== null} onClose={close} onBack={back} title={view?.step === "all" ? "Your saved cards" : view?.step === "add" ? "Add a card" : "Remove this card?"}>
        {view?.step === "all" && (
          <>
            <ModalBody>
              <CardList cards={cards} remove={remove(true)} />
            </ModalBody>
            <ModalFooter>
              <button type="button" onClick={close} className="btn btn-secondary">
                Close
              </button>
              {addButton(true)}
            </ModalFooter>
          </>
        )}
        {view?.step === "add" && publishableKey && <CardSetup publishableKey={publishableKey} onDone={done} />}
        {view?.step === "remove" && <RemoveConfirmation card={view.card} onDone={done} />}
      </Modal>
    </AccountPanel>
  );
}

function CardList({ cards, remove }: { cards: CardView[]; remove: (card: CardView) => void }) {
  return (
    <ul className="divide-y divide-line">
      {cards.map((card) => (
        <li key={card.id} className="flex items-center justify-between gap-4 py-2.5 first:pt-0 last:pb-0">
          <div>
            <p className="font-semibold">
              {brandName(card.brand)} ending in {card.last4}
            </p>
            <p className="text-sm text-muted">
              Expires {String(card.expMonth).padStart(2, "0")}/{String(card.expYear).slice(-2)}
            </p>
          </div>
          <button type="button" onClick={() => remove(card)} className="btn-text">
            Remove
          </button>
        </li>
      ))}
    </ul>
  );
}

// No publishable key: the server opens Stripe's page for saving a card, which comes back here.
function RedirectToStripe({ label }: { label: string }) {
  const [state, action, pending] = useActionState<{ error: string } | null>(() => addCard(), null);
  return (
    <form action={action}>
      <AddButton type="submit" label={pending ? "Opening Stripe…" : label} disabled={pending} />
      {state?.error && (
        <p role="alert" className="mt-2 text-sm font-medium text-sale">
          {state.error}
        </p>
      )}
    </form>
  );
}

function CardSetup({ publishableKey, onDone }: { publishableKey: string; onDone: () => void }) {
  const [setup, setSetup] = useState<{ clientSecret: string } | { error: string } | null>(null);

  useEffect(() => {
    let current = true;
    stripeScript ??= loadStripe(publishableKey);
    startCardSetup().then((result) => current && setSetup(result));
    return () => {
      current = false;
    };
  }, [publishableKey]);

  if (!setup) {
    return (
      <ModalBody>
        <div className="skeleton h-44" aria-label="Opening the card form" />
      </ModalBody>
    );
  }
  if ("error" in setup) {
    return (
      <>
        <ModalBody>
          <p role="alert" className="notice notice-error font-medium">
            {setup.error}
          </p>
        </ModalBody>
        <ModalFooter>
          <button type="button" onClick={onDone} className="btn btn-secondary">
            Close
          </button>
        </ModalFooter>
      </>
    );
  }
  return (
    <Elements
      stripe={stripeScript}
      options={{
        clientSecret: setup.clientSecret,
        // Stripe draws the fields; these make them look like the rest of the shop.
        appearance: {
          theme: "stripe",
          variables: { colorPrimary: "#0b5d66", colorText: "#13242c", colorDanger: "#b42318", fontFamily: "system-ui, sans-serif", borderRadius: "6px", fontSizeBase: "16px" },
        },
      }}
    >
      <CardForm onDone={onDone} />
    </Elements>
  );
}

function CardForm({ onDone }: { onDone: () => void }) {
  const stripe = useStripe();
  const elements = useElements();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [ready, setReady] = useState(false);

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!stripe || !elements) return;
    setError(null);
    start(async () => {
      // Stripe checks the card (asking the bank for 3-D Secure if it wants to). Nothing is charged.
      const result = await stripe.confirmSetup({
        elements,
        redirect: "if_required",
        confirmParams: { return_url: `${window.location.origin}/account?card=saved#cards` },
      });
      if (result.error) {
        setError(result.error.message ?? "The card couldn't be saved. Check the details and try again.");
        return;
      }
      await finishCardSetup(result.setupIntent.id);
      router.refresh();
      onDone();
    });
  }

  return (
    <form onSubmit={submit}>
      <ModalBody>
        <PaymentElement onReady={() => setReady(true)} options={{ layout: "tabs" }} />
        {error && (
          <p role="alert" className="notice notice-error font-medium">
            {error}
          </p>
        )}
      </ModalBody>
      <ModalFooter
        note={
          <span className="inline-flex items-center gap-1.5">
            <LockIcon className="size-4" />
            The card number goes straight to Stripe. Nothing is charged now.
          </span>
        }
      >
        <button type="button" onClick={onDone} disabled={pending} className="btn btn-secondary">
          Cancel
        </button>
        <button type="submit" disabled={!stripe || !ready || pending} className="btn btn-primary">
          {pending ? "Saving…" : "Save card"}
        </button>
      </ModalFooter>
    </form>
  );
}

function RemoveConfirmation({ card, onDone }: { card: CardView; onDone: () => void }) {
  const [pending, start] = useTransition();
  return (
    <form
      action={(form) =>
        start(async () => {
          await removeCard(form);
          onDone();
        })
      }
    >
      <ModalBody>
        <input type="hidden" name="cardId" value={card.id} />
        <p className="text-ink-soft">
          <strong className="text-ink">
            {brandName(card.brand)} ending in {card.last4}
          </strong>{" "}
          won&apos;t be offered on the payment page anymore. You can add it again at any time.
        </p>
      </ModalBody>
      <ModalFooter>
        <button type="button" onClick={onDone} disabled={pending} className="btn btn-secondary">
          Keep it
        </button>
        <button type="submit" disabled={pending} className="btn btn-danger">
          {pending ? "Removing…" : "Remove card"}
        </button>
      </ModalFooter>
    </form>
  );
}
