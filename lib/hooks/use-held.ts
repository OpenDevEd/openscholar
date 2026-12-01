"use client";

import { useState } from "react";

/**
 * The last answer a query gave, kept while its next one is read, so what it fills stays up (dimmed by its owner
 * while `fresh` is false) and never empties between two answers.
 */
export function useHeld<T>(data: T | undefined) {
  const [held, setHeld] = useState(data);
  if (data !== undefined && data !== held) setHeld(data);
  return { value: data ?? held, fresh: data !== undefined };
}
