"use client";

// Opens the browser's print dialog, where "Save as PDF" is one of the printers.
export function PrintButton() {
  return (
    <button type="button" onClick={() => window.print()} className="btn btn-primary print:hidden">
      Print or save as PDF
    </button>
  );
}
