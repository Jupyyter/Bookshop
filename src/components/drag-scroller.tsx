"use client";

import { type ElementType, useCallback, useEffect, useId, useRef, useState } from "react";
import { ChevronRightIcon } from "@/components/icons";

// A row that scrolls sideways (a shelf of books, the ranking on the home page), made easy to move
// with a mouse:
//   - press anywhere on the row and drag it, like a sheet of paper; let go and it glides to a stop
//     and settles on the nearest book;
//   - round arrow buttons at both ends, shown on hover, move it by about a screen at a time.
// Fingers and touchpads keep the browser's own scrolling, and the row still scrolls with the arrow
// keys once it has the keyboard focus. A drag never counts as a click, so letting go over a book
// doesn't open it; a plain click still does.

type Props = {
  as?: ElementType; // the row's own element: "div", "ul", "ol"
  className?: string; // the row's classes (".shelf" draws the board)
  startAt?: string; // a selector: when the page opens, the row is scrolled to show that item in its middle
  children: React.ReactNode;
} & Omit<React.HTMLAttributes<HTMLElement>, "className" | "children">;

const DRAG_THRESHOLD = 6; // pixels the pointer moves before a press becomes a drag
const FRICTION = 0.94; // how much of its speed the glide keeps every 1/60 s

export function DragScroller({ as: Tag = "div", className = "", startAt, children, ...rest }: Props) {
  const row = useRef<HTMLElement>(null);
  const id = useId();
  const [ends, setEnds] = useState({ start: true, end: true });
  const [arrowTop, setArrowTop] = useState<number | null>(null);

  // Which arrows make sense right now, and where they sit: halfway down the first cover, or level
  // with the road of a route (route-timeline.tsx).
  const measure = useCallback(() => {
    const element = row.current;
    if (!element) return;
    const max = element.scrollWidth - element.clientWidth;
    const start = element.scrollLeft <= 2;
    const end = element.scrollLeft >= max - 2;
    setEnds({ start, end });
    // Also on the row itself, for styles that fade out an edge with more beyond it.
    element.dataset.atStart = String(start);
    element.dataset.atEnd = String(end);
    const anchor = element.querySelector<HTMLElement>(".cover, .route-stop");
    if (anchor) {
      const top = anchor.getBoundingClientRect().top - element.getBoundingClientRect().top;
      setArrowTop(top + (anchor.classList.contains("route-stop") ? 12 : anchor.offsetHeight / 2));
    }
  }, []);

  // Where the row starts: at `startAt` when given (the parcel's current stop), otherwise at the
  // beginning. Only the row moves, never the page.
  useEffect(() => {
    const element = row.current;
    const target = startAt ? element?.querySelector<HTMLElement>(startAt) : null;
    if (!element || !target) return;
    const offset = target.getBoundingClientRect().left - element.getBoundingClientRect().left + element.scrollLeft;
    element.scrollLeft = Math.max(0, offset - (element.clientWidth - target.offsetWidth) / 2);
  }, [startAt]);

  useEffect(() => {
    const element = row.current;
    if (!element) return;
    measure();
    let frame = 0;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    element.addEventListener("scroll", onScroll, { passive: true });
    const resize = new ResizeObserver(onScroll);
    resize.observe(element);
    return () => {
      cancelAnimationFrame(frame);
      element.removeEventListener("scroll", onScroll);
      resize.disconnect();
    };
  }, [measure]);

  // Dragging with the mouse. Everything lives in refs and plain listeners: a drag updates the
  // scroll position sixty times a second, which must not re-render anything.
  useEffect(() => {
    const element = row.current;
    if (!element) return;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

    let pointerId: number | null = null;
    let startX = 0;
    let startScroll = 0;
    let dragging = false;
    let justDragged = false;
    let samples: { x: number; t: number }[] = [];
    let glide = 0;

    const stopGlide = () => {
      cancelAnimationFrame(glide);
      glide = 0;
    };
    const settle = () => element.classList.remove("is-dragging"); // snapping comes back: the row settles on a book

    function onPointerDown(event: PointerEvent) {
      if (event.pointerType !== "mouse" || event.button !== 0) return; // touch and pens scroll natively
      stopGlide();
      settle();
      pointerId = event.pointerId;
      startX = event.clientX;
      startScroll = element!.scrollLeft;
      dragging = false;
      samples = [{ x: event.clientX, t: event.timeStamp }];
    }

    function onPointerMove(event: PointerEvent) {
      if (event.pointerId !== pointerId) return;
      const dx = event.clientX - startX;
      if (!dragging) {
        if (Math.abs(dx) < DRAG_THRESHOLD) return;
        dragging = true;
        element!.setPointerCapture(event.pointerId);
        element!.classList.add("is-dragging"); // no snapping, no text selection, a "grabbing" hand
        window.getSelection()?.removeAllRanges(); // what the first few pixels may have selected
      }
      element!.scrollLeft = startScroll - dx;
      samples.push({ x: event.clientX, t: event.timeStamp });
      if (samples.length > 6) samples.shift();
    }

    function onPointerUp(event: PointerEvent) {
      if (event.pointerId !== pointerId) return;
      pointerId = null;
      if (!dragging) return; // a plain click: let it through
      dragging = false;
      justDragged = true; // the click that follows this release is swallowed below
      setTimeout(() => (justDragged = false), 0);

      // Speed over the last moments of the drag, in pixels per millisecond.
      const first = samples.find((sample) => event.timeStamp - sample.t < 80) ?? samples[0];
      const elapsed = event.timeStamp - first.t;
      let speed = elapsed > 0 ? (event.clientX - first.x) / elapsed : 0;
      if (reduceMotion.matches || Math.abs(speed) < 0.05) {
        settle();
        return;
      }
      let last = performance.now();
      const step = (now: number) => {
        const dt = Math.min(now - last, 32);
        last = now;
        element!.scrollLeft -= speed * dt;
        speed *= Math.pow(FRICTION, dt / 16.7);
        const atEdge = element!.scrollLeft <= 0 || element!.scrollLeft >= element!.scrollWidth - element!.clientWidth;
        if (Math.abs(speed) < 0.03 || atEdge) {
          glide = 0;
          settle();
          return;
        }
        glide = requestAnimationFrame(step);
      };
      glide = requestAnimationFrame(step);
    }

    // A drag that ends over a book must not open it.
    function onClick(event: MouseEvent) {
      if (!justDragged) return;
      event.preventDefault();
      event.stopPropagation();
      justDragged = false;
    }
    // Links and pictures can be dragged out of the page by default; here the drag moves the row.
    const onDragStart = (event: DragEvent) => event.preventDefault();
    // Scrolling with the wheel or a touchpad stops a glide at once.
    const onWheel = () => {
      if (glide) {
        stopGlide();
        settle();
      }
    };

    element.addEventListener("pointerdown", onPointerDown);
    element.addEventListener("pointermove", onPointerMove);
    element.addEventListener("pointerup", onPointerUp);
    element.addEventListener("pointercancel", onPointerUp);
    element.addEventListener("click", onClick, true);
    element.addEventListener("dragstart", onDragStart);
    element.addEventListener("wheel", onWheel, { passive: true });
    return () => {
      stopGlide();
      element.removeEventListener("pointerdown", onPointerDown);
      element.removeEventListener("pointermove", onPointerMove);
      element.removeEventListener("pointerup", onPointerUp);
      element.removeEventListener("pointercancel", onPointerUp);
      element.removeEventListener("click", onClick, true);
      element.removeEventListener("dragstart", onDragStart);
      element.removeEventListener("wheel", onWheel);
    };
  }, []);

  // The arrows: about a screen's worth at a time, keeping one book of the old view in sight.
  function page(direction: 1 | -1) {
    const element = row.current;
    if (!element) return;
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    element.scrollBy({ left: direction * Math.max(element.clientWidth * 0.8, 200), behavior: smooth ? "smooth" : "auto" });
  }

  const scrollable = !(ends.start && ends.end);

  return (
    <div className="scroller">
      <Tag ref={row} id={id} className={`scroller-row ${className}`} {...rest}>
        {children}
      </Tag>
      {/* For the mouse only: the keyboard already scrolls the row with the arrow keys, so these
          stay out of the Tab order and out of what screen readers read. */}
      {scrollable && (
        <>
          <button
            type="button"
            tabIndex={-1}
            aria-hidden="true"
            aria-controls={id}
            onClick={() => page(-1)}
            disabled={ends.start}
            className="scroller-arrow left-0 -translate-x-1/3"
            style={arrowTop !== null ? { top: arrowTop } : undefined}
          >
            <ChevronRightIcon className="size-5 rotate-180" />
          </button>
          <button
            type="button"
            tabIndex={-1}
            aria-hidden="true"
            aria-controls={id}
            onClick={() => page(1)}
            disabled={ends.end}
            className="scroller-arrow right-0 translate-x-1/3"
            style={arrowTop !== null ? { top: arrowTop } : undefined}
          >
            <ChevronRightIcon className="size-5" />
          </button>
        </>
      )}
    </div>
  );
}
