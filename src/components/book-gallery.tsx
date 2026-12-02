"use client";

import { type CSSProperties, useState } from "react";
import { BookCover, clothFor } from "@/components/book-cover";
import { ean13Bars, isbn13 } from "@/lib/barcode";

// The pictures of a book on its page: the front cover, the back and the spine, with small versions
// underneath to choose between them. Only the front is a photo. The back and the spine are drawn
// from what the shop knows about the book (its blurb, publisher, ISBN and page count), so the
// caption says so when one of them is showing.

type Props = {
  id: string;
  title: string;
  author: string;
  coverUrl: string | null;
  isbn: string | null;
  blurb: string | null;
  publisher: string | null;
  pages: number | null;
  format: string;
  sticker?: React.ReactNode; // the discount sticker, on the front only
};

type Side = "front" | "back" | "spine";
const SIDES: { side: Side; label: string }[] = [
  { side: "front", label: "Front" },
  { side: "back", label: "Back" },
  { side: "spine", label: "Spine" },
];

export function BookGallery(props: Props) {
  const [side, setSide] = useState<Side>("front");

  return (
    <div>
      <div className="relative aspect-[2/3] w-full">
        {side === "front" && (
          <>
            {props.sticker}
            <BookCover id={props.id} title={props.title} author={props.author} src={props.coverUrl} isbn={props.isbn} alt={`Front cover of ${props.title}`} eager className="shadow-lift" />
          </>
        )}
        {side === "back" && <BackCover {...props} />}
        {side === "spine" && <Spine {...props} />}
      </div>

      <div className="mt-4 flex items-end justify-center gap-3" role="group" aria-label="Show the book from another side">
        {SIDES.map(({ side: value, label }) => (
          <button
            key={value}
            type="button"
            onClick={() => setSide(value)}
            aria-pressed={side === value}
            className={`group flex w-16 cursor-pointer flex-col items-center gap-1.5 rounded-md p-1.5 text-xs font-semibold ${side === value ? "bg-brand-tint text-ink" : "text-ink-soft hover:bg-mist"}`}
          >
            <span className={`block h-[4.5rem] w-full rounded-[3px] ring-2 ${side === value ? "ring-brand" : "ring-transparent"}`}>
              {value === "front" && <BookCover id={props.id} title={props.title} src={props.coverUrl} isbn={props.isbn} className="h-full" />}
              {value === "back" && <span className="block h-full rounded-[3px] p-[18%]" style={{ background: clothFor(props.id) }} aria-hidden="true"><span className="block h-1 w-full rounded bg-white/60" /><span className="mt-1 block h-1 w-4/5 rounded bg-white/45" /><span className="mt-1 block h-1 w-full rounded bg-white/45" /><span className="mt-[60%] ml-auto block h-2.5 w-1/2 bg-white" /></span>}
              {value === "spine" && <span className="mx-auto block h-full w-3 rounded-[2px]" style={{ background: clothFor(props.id) }} aria-hidden="true" />}
            </span>
            {label}
          </button>
        ))}
      </div>
      {side !== "front" && <p className="mt-2 text-center text-xs text-muted">Drawn from the book&apos;s details; the printed {side} may look different.</p>}
    </div>
  );
}

// The back: the blurb, the publisher and the barcode of the ISBN, on the book's cloth colour.
function BackCover({ id, title, blurb, publisher, isbn }: Props) {
  const code = isbn13(isbn);
  const bars = code ? ean13Bars(code) : null;
  return (
    <div
      role="img"
      aria-label={`Back cover of ${title}${publisher ? `, published by ${publisher}` : ""}`}
      className="cover-plain rounded-[3px] shadow-lift"
      style={{ "--cloth": clothFor(id) } as CSSProperties}
    >
      {blurb && <p className="line-clamp-[12] font-serif text-[clamp(0.6rem,4.6cqw,0.95rem)] leading-relaxed text-white/90">{blurb}</p>}
      <div className="mt-auto flex items-end justify-between gap-3 pt-4">
        <span className="max-w-[45%] text-[clamp(0.55rem,3.4cqw,0.8rem)] font-semibold tracking-wide text-white/85">{publisher}</span>
        {bars && code && <Barcode bars={bars} code={code} />}
      </div>
    </div>
  );
}

function Barcode({ bars, code }: { bars: string; code: string }) {
  // 95 bars plus room on the left for the first digit; the guard bars at both ends and in the
  // middle run longer, down between the printed digit groups, as on a real barcode.
  const guards = new Set([0, 1, 2, 45, 46, 47, 48, 49, 92, 93, 94]);
  return (
    <svg viewBox="-9 0 106 62" className="w-[48%] shrink-0 bg-white p-[3%]" aria-hidden="true">
      {[...bars].map((bar, index) =>
        bar === "1" ? <rect key={index} x={index} y={0} width={1} height={guards.has(index) ? 54 : 49} fill="#13242c" /> : null,
      )}
      <g fill="#13242c" fontSize="8" fontFamily="ui-monospace, monospace" textAnchor="middle">
        <text x={-5} y={60}>
          {code[0]}
        </text>
        <text x={24} y={60} textLength={38} lengthAdjust="spacing">
          {code.slice(1, 7)}
        </text>
        <text x={70} y={60} textLength={38} lengthAdjust="spacing">
          {code.slice(7)}
        </text>
      </g>
    </svg>
  );
}

// The spine at its real proportions: a paperback page is about 0.065 mm thick, a hardcover's boards
// add a few millimetres, and the book is about 198 mm tall. Title and author run from top to bottom.
function Spine({ id, title, author, pages, format, publisher }: Props) {
  const thickness = format === "Box set" ? 60 : (pages ?? 250) * 0.065 + (format === "Hardcover" ? 5 : 0.6);
  const ratio = Math.min(0.3, Math.max(0.035, thickness / 198));
  return (
    <div className="flex h-full items-center justify-center">
      <div
        role="img"
        aria-label={`Spine of ${title}`}
        className="relative flex h-full flex-col items-center justify-between overflow-hidden rounded-[3px] py-[4%] text-white shadow-lift [container-type:size]"
        style={{ width: `${ratio * 150}%`, background: clothFor(id) }}
      >
        <span className="line-clamp-1 max-h-[62%] font-serif text-[min(46cqw,1.05rem)] font-semibold [writing-mode:vertical-rl]">{title}</span>
        <span className="line-clamp-1 max-h-[24%] text-[min(32cqw,0.75rem)] text-white/85 [writing-mode:vertical-rl]">{author}</span>
        <span className="text-[min(26cqw,0.6rem)] font-bold tracking-wide text-white/70 [writing-mode:vertical-rl]">{publisher?.split(/\s+/)[0]}</span>
      </div>
    </div>
  );
}
