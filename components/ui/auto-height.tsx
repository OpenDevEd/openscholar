"use client";

import { EASE } from "@/lib/motion";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { motion, useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils";

/**
 * Takes its content's height as a slide: content that arrives or leaves after the first frame moves
 * what's below smoothly instead of in one frame. It clips to its height while it slides, leaving
 * room for its rows' focus rings.
 */
export function AutoHeight({ className, children }: { className?: string; children: ReactNode }) {
  const inner = useRef<HTMLDivElement>(null);
  // Empty sections already have a known height. Starting at auto would let fast content
  // appear in full before Motion finished measuring the empty frame for its first slide.
  const [height, setHeight] = useState<number | "auto">(children == null || children === false ? 0 : "auto");
  const reduceMotion = useReducedMotion();
  // A ResizeObserver: the content's height is the outside system.
  useLayoutEffect(() => {
    const element = inner.current;
    if (!element) return;
    // Measured before the first paint, so content that changes before the observer first reports slides too.
    setHeight(element.offsetHeight);
    const observer = new ResizeObserver(() => setHeight(element.offsetHeight));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return (
    <motion.div className={cn("overflow-clip [overflow-clip-margin:4px]", className)} initial={false} animate={{ height }} transition={reduceMotion ? { duration: 0 } : { duration: 0.3, ease: EASE }}>
      {/* flow-root keeps its content's margins inside, so the height measured is the height laid out: a first child's
          mt-6 left out of offsetHeight cut 24px off the activate step's foot. */}
      <div ref={inner} className="flow-root">
        {children}
      </div>
    </motion.div>
  );
}
