import type { ReactNode } from "react";

export function EmptyList({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-lg border border-dashed border-border-subtle px-3 py-4 text-center text-sm text-muted-foreground">
      {children}
    </p>
  );
}
