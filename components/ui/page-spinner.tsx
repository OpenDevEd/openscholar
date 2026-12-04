import type { ReactNode } from "react";

/** The page-sized spinner a page shows while what it needs is read; anything given sits under it. */
export function PageSpinner({ children }: { children?: ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center" aria-busy="true">
      <div className="h-8 w-8 animate-spin rounded-full border-b-2 border-foreground" />
      {children}
    </div>
  );
}
