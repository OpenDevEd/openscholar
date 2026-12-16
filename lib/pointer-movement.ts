import type { PointerEvent as ReactPointerEvent } from "react";

// WebKit sends pointermove after a scroll even when the mouse hasn't moved.
// Its movementX and movementY can be zero on real moves too. Compare viewport
// positions once per document, including moves that land between controls.
const stationary = new WeakSet<Event>();

export function trackMousePosition() {
  // WebKit also sends mouse moves at the last tap when a menu hides the scrollbar.
  // In a right-to-left page even the viewport coordinates can change underneath it.
  const noHover = window.matchMedia("(any-hover: none)");
  let x: number | undefined;
  let y: number | undefined;
  const move = (event: PointerEvent) => {
    if (event.pointerType !== "mouse") return;
    if ((event.clientX === x && event.clientY === y) || (!event.buttons && noHover.matches)) stationary.add(event);
    x = event.clientX;
    y = event.clientY;
  };
  const leave = () => { x = y = undefined; };
  document.addEventListener("pointermove", move, { capture: true, passive: true });
  document.addEventListener("pointerleave", leave);
  return () => {
    document.removeEventListener("pointermove", move, true);
    document.removeEventListener("pointerleave", leave);
  };
}

/** Keep a menu under a still pointer from moving keyboard focus or starting to scroll. */
export function preventStationaryHover(event: ReactPointerEvent) {
  if (stationary.has(event.nativeEvent)) event.preventDefault();
}

export function onPointerMovement(prepare: () => void) {
  return (event: ReactPointerEvent) => {
    if (!stationary.has(event.nativeEvent)) prepare();
  };
}
