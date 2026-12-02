"use client";

import { type CSSProperties, useEffect, useRef, useState } from "react";
import { coverSources } from "@/lib/covers";

// A book's cover: the real picture, from wherever it can be found.
//
// The pictures live on other companies' servers, so one address is never trusted: each book has a
// short list of places its cover might be (lib/covers.ts), and when one fails the next is tried.
// Only when every one of them has failed does the book get a plain printed cover with its title and
// author, so a page never shows a broken-image icon.

// The cloth colours of the plain covers. A book always gets the same one (picked from its number).
const CLOTHS = ["#0b5d66", "#1f3a5f", "#7a2e3a", "#2f5d3a", "#80510f", "#5b3a6e", "#3b4a54", "#96402a"];
export const clothFor = (id: string) => CLOTHS[Number(id.slice(-4)) % CLOTHS.length];

type Props = {
  id: string;
  title: string;
  author?: string;
  src: string | null;
  isbn?: string | null; // lets Open Library be tried when the usual servers have nothing
  alt?: string; // leave empty when the title is written right next to the cover
  eager?: boolean; // load at once (the big cover on a book's page) instead of when scrolled near
  className?: string;
};

export function BookCover({ id, title, author, src, isbn, alt = "", eager = false, className = "" }: Props) {
  const sources = coverSources(src, isbn);
  // Which address in the list is being tried. It is remembered together with the cover it belongs
  // to, so when this spot on the page is reused for another book the count starts again from zero.
  const [progress, setProgress] = useState({ src, attempt: 0 });
  const attempt = progress.src === src ? progress.attempt : 0;
  const image = useRef<HTMLImageElement>(null);
  const tryNext = () => setProgress({ src, attempt: attempt + 1 });

  // A picture can fail before this component starts listening (the HTML arrives first, the
  // JavaScript a moment later). Such a picture is "complete" but has no width: move on from it.
  useEffect(() => {
    const img = image.current;
    if (img && img.complete && img.naturalWidth === 0) setProgress({ src, attempt: attempt + 1 });
  }, [attempt, src]);

  const current = sources[attempt];
  const cloth = clothFor(id);

  return (
    <span className={`cover ${className}`}>
      {current ? (
        // A plain <img>, not next/image: these files are on someone else's server in sizes we don't
        // know, and resizing forty thousand of them through our own server would be the slower path.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={current} // a fresh element for each address, so a failed one leaves nothing behind
          ref={image}
          src={current}
          alt={alt}
          loading={eager ? "eager" : "lazy"}
          decoding="async"
          referrerPolicy="no-referrer" // the other site doesn't need to know which page showed the cover
          onError={tryNext}
          // Some servers answer a missing picture with a one-pixel dot instead of an error.
          onLoad={(event) => {
            if (event.currentTarget.naturalWidth < 20) tryNext();
          }}
        />
      ) : (
        <span className="cover-plain" style={{ "--cloth": cloth } as CSSProperties} role={alt ? "img" : undefined} aria-label={alt || undefined} aria-hidden={alt ? undefined : true}>
          <span className="cover-plain-title">{title}</span>
          {author && <span className="cover-plain-author">{author}</span>}
        </span>
      )}
    </span>
  );
}
