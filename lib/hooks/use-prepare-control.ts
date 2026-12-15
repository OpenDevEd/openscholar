"use client";

import { useRef, type MouseEvent, type PointerEvent } from "react";
import { onPointerMovement } from "@/lib/pointer-movement";

/** An expanding list or a closing dialog can put a button under a still pointer.
 * Arm once on real movement, without restarting a hover timer on every pixel. */
function usePreparation(prepare?: () => void, release?: () => void) {
  const active = useRef(false);
  function start() {
    if (active.current || !prepare) return;
    active.current = true;
    prepare();
  }
  function stop() {
    if (!active.current) return;
    active.current = false;
    release?.();
  }
  return { start, stop };
}

export function usePointerApproach(prepare: () => void, release: () => void) {
  const { start, stop } = usePreparation(prepare, release);
  return { onPointerMove: onPointerMovement(start), onPointerLeave: stop };
}

/** Buttons can also start work on a press or keyboard focus. */
export function usePrepareControl(prepare?: () => void, release?: () => void) {
  const { start, stop } = usePreparation(prepare, release);
  const contact = useRef(false);
  function reset() {
    contact.current = false;
    stop();
  }
  return {
    onPointerMove: onPointerMovement(start),
    onPointerDown(event: PointerEvent) {
      if (event.button !== 0) return;
      contact.current = event.pointerType === "touch" || event.pointerType === "pen";
      start();
    },
    onFocus: start,
    onPointerLeave(event: PointerEvent) {
      // Touch and pen can leave between pointerup and click. A focused
      // button also keeps its subscription when the mouse moves away.
      if (!contact.current && event.currentTarget !== document.activeElement) stop();
    },
    onClick(event: MouseEvent) {
      if (contact.current && event.currentTarget !== document.activeElement) stop();
      contact.current = false;
    },
    onPointerCancel: reset,
    onBlur: reset,
  };
}
