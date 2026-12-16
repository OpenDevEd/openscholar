"use client";

// MOCK (mock/model-checks-settled-papers): a layer the data hooks read through while a screening shows a reviewer
// checking its settled papers, which nothing on the server does yet. Outside that mock it is null and changes nothing.
// The provider is components/screening/check-mock.tsx.

import { createContext, useContext } from "react";
import type { FunctionReference } from "convex/server";

export type CheckMockLayer = {
  /** Bumps whenever what the layer shows changes, so a list built on it is read again. */
  version: string;
  /** The query to read in place of this one, for a list the mock narrows itself (a result the mock moves papers into). */
  swap: (name: string, args: Record<string, unknown>) => { query: FunctionReference<"query">; args: Record<string, unknown> } | null;
  /** A read as the mock shows it. The same object comes back for the same read, so lists built on it hold still. */
  patch: (name: string, args: Record<string, unknown>, data: unknown) => unknown;
};

export const CheckMockContext = createContext<CheckMockLayer | null>(null);
export const useCheckMockLayer = () => useContext(CheckMockContext);
