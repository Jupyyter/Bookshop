"use client";

import { useEffect, useId, useRef } from "react";
import { ChevronRightIcon, CloseIcon } from "@/components/icons";

// A pop-up in the style of the order review at the checkout: a title bar that stays at the top,
// the content, and a bar of buttons that stays at the bottom while the middle scrolls. It closes
// with Escape, the × button or a click on the dimmed page around it (not while `busy`). While it is
// open the page behind it doesn't scroll (see html:has(dialog[open]) in globals.css).
//
// One pop-up can hold several steps (all addresses → change one): the caller changes the title and
// the content, and passes `onBack` to show an arrow at the top left that returns to the step before.
//
//   <Modal open={open} onClose={…} title="Add an address">
//     <form …>
//       <ModalBody>…fields…</ModalBody>
//       <ModalFooter>…buttons…</ModalFooter>
//     </form>
//   </Modal>

type Props = {
  open: boolean;
  onClose: () => void;
  title: string;
  onBack?: () => void; // shows the back arrow
  busy?: boolean;
  className?: string; // a fixed height, say, for a pop-up whose content changes while it is open
  children: React.ReactNode;
};

export function Modal({ open, onClose, title, onBack, busy = false, className = "", children }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  // The browser's own <dialog> does the hard parts: it keeps focus inside, hides the rest of the
  // page from screen readers and gives the focus back to the button that opened it.
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open && !element.open) element.showModal();
    if (!open && element.open) element.close();
  }, [open]);

  return (
    <dialog
      ref={dialog}
      className={`modal ${className}`}
      aria-labelledby={titleId}
      onClose={() => open && onClose()}
      onCancel={(event) => busy && event.preventDefault()}
      // A click on the dimmed background (which is the dialog element itself) closes it.
      onClick={(event) => event.target === dialog.current && !busy && onClose()}
    >
      <div className="sticky top-0 z-10 flex items-center gap-2 border-b border-line bg-paper px-5 py-3 sm:px-7">
        {onBack && (
          <button type="button" onClick={onBack} disabled={busy} className="-ml-2 grid size-11 shrink-0 cursor-pointer place-items-center rounded-md hover:bg-mist" aria-label="Back">
            <ChevronRightIcon className="size-6 rotate-180" />
          </button>
        )}
        <h2 id={titleId} className="mr-auto text-xl sm:text-2xl">
          {title}
        </h2>
        <button type="button" onClick={onClose} disabled={busy} className="-mr-2 grid size-11 cursor-pointer place-items-center rounded-md hover:bg-mist" aria-label="Close">
          <CloseIcon className="size-6" />
        </button>
      </div>
      {/* Only drawn while open, so every opening starts fresh (no half-typed form from last time). */}
      {open && children}
    </dialog>
  );
}

export function ModalBody({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <div className={`space-y-4 px-5 py-5 sm:px-7 ${className}`}>{children}</div>;
}

// mt-auto: in a pop-up taller than its content, the buttons still sit at the very bottom.
export function ModalFooter({ children, note }: { children: React.ReactNode; note?: React.ReactNode }) {
  return (
    <div className="sticky bottom-0 mt-auto border-t border-line bg-paper px-5 py-4 sm:px-7">
      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">{children}</div>
      {note && <p className="mt-3 text-sm text-muted sm:text-right">{note}</p>}
    </div>
  );
}
