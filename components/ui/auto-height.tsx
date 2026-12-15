"use client";

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { SLIDE_TIMING } from "@/lib/motion";
import { cn } from "@/lib/utils";

/**
 * Takes its content's height as a slide: content that arrives or leaves after the first frame moves
 * what's below smoothly instead of in one frame. It clips to its height while it slides, leaving
 * room for its rows' focus rings.
 */
export function AutoHeight({ className, children }: { className?: string; children: ReactNode }) {
  const inner = useRef<HTMLDivElement>(null);
  // An empty section slides open even when the reply beats the first observation.
  // Filled sections take their natural height until the browser measures them.
  const [startsEmpty] = useState(children == null || children === false);
  // A ResizeObserver reports changes to the content before paint. CSS slides the wrapper
  // to each new height. With reduced motion it always takes the content's natural height.
  useLayoutEffect(() => {
    const element = inner.current;
    const wrapper = element?.parentElement;
    if (!element || !wrapper) return;
    const observer = new ResizeObserver(([entry]) => {
      wrapper.style.height = `${Math.round(entry.contentRect.height)}px`;
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return (
    <div className={cn(
      "overflow-clip [overflow-clip-margin:4px] transition-[height] motion-reduce:h-auto!",
      SLIDE_TIMING,
      startsEmpty && "h-0",
      className,
    )}>
      {/* Keep child margins inside the measured height. A first child's mt-6 used to clip the last 24px. */}
      <div ref={inner} className="flow-root">
        {children}
      </div>
    </div>
  );
}
