"use client";

import { startTransition, useActionState, useEffect, useState, useTransition } from "react";
import { type AddressFormState, deleteAddress, saveAddress, setDefaultAddress } from "@/app/actions/addresses";
import { AccountPanel, AddButton } from "@/components/account-panel";
import { type AddressFieldValues, AddressFields } from "@/components/address-fields";
import { Modal, ModalBody, ModalFooter } from "@/components/modal";

// The address book on the account page: one address (the default, when there is one), "See all"
// for the rest, and everything else in ONE pop-up whose steps follow each other: the whole list,
// then changing or deleting one of them, with the arrow at the top left going back to the list.

export type SavedAddress = AddressFieldValues & { id: string; label: string; isDefault: boolean; lines: string[] };

type Props = { addresses: SavedAddress[]; max: number; defaultCountry: string; className?: string };

type Step =
  | { step: "all" }
  | { step: "add"; fromList: boolean }
  | { step: "edit"; address: SavedAddress; fromList: boolean }
  | { step: "delete"; address: SavedAddress; fromList: boolean };

const SHOWN = 1; // on the page itself; the others are one click away, under "See all"

export function AddressBook({ addresses, max, defaultCountry, className }: Props) {
  const [view, setView] = useState<Step | null>(null);
  const close = () => setView(null);
  const back = view && view.step !== "all" && view.fromList ? () => setView({ step: "all" }) : undefined;
  const done = back ?? close; // after saving or deleting: back to the list if that's where it started
  const room = addresses.length < max;

  // What a card's buttons open; `fromList` remembers whether the list was showing first.
  const open = (fromList: boolean) => ({
    edit: (address: SavedAddress) => setView({ step: "edit", address, fromList }),
    remove: (address: SavedAddress) => setView({ step: "delete", address, fromList }),
  });

  const title =
    view?.step === "all"
      ? "Your addresses"
      : view?.step === "add"
        ? "Add an address"
        : view?.step === "edit"
          ? "Change this address"
          : "Delete this address?";

  return (
    <AccountPanel
      id="addresses"
      title="Addresses"
      count={addresses.length}
      className={className}
      actions={
        <>
          {addresses.length > SHOWN && (
            <button type="button" onClick={() => setView({ step: "all" })} className="btn-text" aria-haspopup="dialog">
              See all {addresses.length}
            </button>
          )}
          {room && <AddButton label="Add" onClick={() => setView({ step: "add", fromList: false })} />}
        </>
      }
    >
      {addresses.length === 0 ? (
        <p className="text-[0.9375rem] text-muted">No saved addresses yet. Add one, or type it at your next checkout: it&apos;s saved once the order is paid.</p>
      ) : (
        <ul className="grid gap-2">
          {addresses.slice(0, SHOWN).map((address) => (
            <AddressCard key={address.id} address={address} {...open(false)} />
          ))}
        </ul>
      )}

      <Modal open={view !== null} onClose={close} onBack={back} title={title}>
        {view?.step === "all" && (
          <>
            <ModalBody>
              <ul className="grid gap-3 sm:grid-cols-2">
                {addresses.map((address) => (
                  <AddressCard key={address.id} address={address} {...open(true)} />
                ))}
              </ul>
            </ModalBody>
            <ModalFooter>
              <button type="button" onClick={close} className="btn btn-secondary">
                Close
              </button>
              {room && <AddButton label="Add an address" onClick={() => setView({ step: "add", fromList: true })} />}
            </ModalFooter>
          </>
        )}
        {(view?.step === "add" || view?.step === "edit") && (
          <AddressForm address={view.step === "edit" ? view.address : null} defaultCountry={defaultCountry} first={addresses.length === 0} onDone={done} />
        )}
        {view?.step === "delete" && <DeleteConfirmation address={view.address} onDone={done} />}
      </Modal>
    </AccountPanel>
  );
}

function AddressCard({ address, edit, remove }: { address: SavedAddress; edit: (address: SavedAddress) => void; remove: (address: SavedAddress) => void }) {
  return (
    <li className="flex flex-col rounded-md border border-line p-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-sans text-[0.9375rem] font-bold tracking-normal">{address.label || address.fullName}</h3>
        {address.isDefault && <span className="tag tag-ok">Default</span>}
      </div>
      <p className="mt-0.5 line-clamp-2 flex-1 text-sm text-ink-soft" title={address.lines.join(", ")}>
        {address.label && <>{address.fullName}, </>}
        {address.lines.join(", ")}
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
        <button type="button" onClick={() => edit(address)} className="btn-text">
          Edit
        </button>
        {!address.isDefault && (
          <form action={setDefaultAddress}>
            <input type="hidden" name="id" value={address.id} />
            <button className="btn-text">Make default</button>
          </form>
        )}
        <button type="button" onClick={() => remove(address)} className="btn-text">
          Delete
        </button>
      </div>
    </li>
  );
}

function AddressForm({ address, defaultCountry, first, onDone }: { address: SavedAddress | null; defaultCountry: string; first: boolean; onDone: () => void }) {
  const [state, action, pending] = useActionState<AddressFormState, FormData>(saveAddress, null);
  const [values, setValues] = useState<AddressFieldValues>(
    address ?? { country: defaultCountry, fullName: "", line1: "", line2: "", city: "", region: "", postalCode: "", phone: "" },
  );

  useEffect(() => {
    if (state?.saved) onDone();
  }, [state, onDone]);

  // Sent through onSubmit (instead of <form action>) so React doesn't clear the form afterwards:
  // after a mistake, everything typed is still there.
  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    startTransition(() => action(form));
  }

  return (
    <form onSubmit={submit}>
      <ModalBody>
        {address && <input type="hidden" name="id" value={address.id} />}
        <AddressFields values={values} onChange={(name, value) => setValues((current) => ({ ...current, [name]: value }))} errors={state?.errors} />
        <div className="grid gap-4 sm:grid-cols-2 sm:items-end">
          <label className="block">
            <span className="label">Label (optional)</span>
            <input name="label" defaultValue={address?.label ?? ""} maxLength={40} placeholder="Home, Work…" className="field" aria-invalid={Boolean(state?.errors?.label)} />
            {state?.errors?.label && <span className="field-error block">{state.errors.label}</span>}
          </label>
          {first ? (
            <input type="hidden" name="isDefault" value="on" />
          ) : (
            <label className="flex min-h-11 cursor-pointer items-center gap-2.5">
              <input type="checkbox" name="isDefault" defaultChecked={address?.isDefault} className="size-[1.125rem] accent-brand" />
              <span>My default address</span>
            </label>
          )}
        </div>
        {state?.error && (
          <p role="alert" className="notice notice-error font-medium">
            {state.error}
          </p>
        )}
      </ModalBody>
      <ModalFooter note={first ? "Your first address becomes your default: it's chosen for you at the checkout." : undefined}>
        <button type="button" onClick={onDone} disabled={pending} className="btn btn-secondary">
          Cancel
        </button>
        <button type="submit" disabled={pending} className="btn btn-primary">
          {pending ? "Saving…" : address ? "Save changes" : "Save address"}
        </button>
      </ModalFooter>
    </form>
  );
}

function DeleteConfirmation({ address, onDone }: { address: SavedAddress; onDone: () => void }) {
  const [pending, start] = useTransition();
  return (
    <form
      action={(form) =>
        start(async () => {
          await deleteAddress(form);
          onDone();
        })
      }
    >
      <ModalBody>
        <input type="hidden" name="id" value={address.id} />
        <p className="text-ink-soft">
          <strong className="block text-ink">{address.fullName}</strong>
          {address.lines.join(", ")}
        </p>
        {address.isDefault && <p className="notice">This is your default address. Your newest other address becomes the default instead.</p>}
      </ModalBody>
      <ModalFooter note="Orders already sent to it are not affected.">
        <button type="button" onClick={onDone} disabled={pending} className="btn btn-secondary">
          Keep it
        </button>
        <button type="submit" disabled={pending} className="btn btn-danger">
          {pending ? "Deleting…" : "Delete address"}
        </button>
      </ModalFooter>
    </form>
  );
}
