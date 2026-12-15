import type { QueryHistory } from "@/lib/hooks/use-query-history";

export type CommandCenterMode = "search" | "adjust";

export interface ModeProps {
  history: QueryHistory;
  isLoading?: boolean;
  isValidating?: boolean;
}
