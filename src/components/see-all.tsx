"use client";

import { useState } from "react";
import { Modal, ModalBody } from "@/components/modal";

// "See all 7": opens the whole list (made on the server and passed in) in a pop-up.
export function SeeAll({ count, title, children }: { count: number; title: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="btn-text" aria-haspopup="dialog">
        See all {count}
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title={title}>
        <ModalBody>{children}</ModalBody>
      </Modal>
    </>
  );
}
