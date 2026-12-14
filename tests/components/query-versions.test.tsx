import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, expect, it, vi } from "vitest";
import { HistoryItem } from "@/components/history-command-center/history-item";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { SearchResult } from "@/lib/types";
import messages from "@/messages/en-GB.json";

const subscriptions = vi.hoisted(() => vi.fn());
vi.mock("server-only", () => ({}));
vi.mock("@/components/providers/convex-provider", () => ({ useAuthReadiness: () => ({ phase: "ready" }) }));
vi.mock("@/lib/research/reads", () => ({ useResearchScope: () => ({ accountId: "alice" }) }));
vi.mock("@/lib/toast", () => ({ useAppToast: () => ({}) }));
vi.mock("convex/react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("convex/react")>()),
  useConvex: () => ({}),
  usePaginatedQuery: (_: unknown, args: unknown) => {
    subscriptions(args);
    return {
      results: ["New", "Earlier"].map((text) => ({ text, timestamp: "2026-09-01T00:00:00Z" })),
      status: "Exhausted",
    };
  },
}));

afterEach(cleanup);

function row(queryHistoryCount: number) {
  const item = { id: "search", query: "New", count: 2, createdAt: "2026-09-01T00:00:00Z", queryHistoryCount } as SearchResult;
  return (
    <NextIntlClientProvider locale="en-GB" messages={messages}>
      <TooltipProvider><HistoryItem item={item} viewMode="list-detail" onSearchClick={vi.fn()} choosing /></TooltipProvider>
    </NextIntlClientProvider>
  );
}

it("keeps one history subscription through Escape and releases it when focus leaves", async () => {
  render(row(2));
  const button = screen.getByRole("button", { name: "Query history" });
  expect(subscriptions).toHaveBeenLastCalledWith("skip");
  subscriptions.mockClear();
  act(() => button.focus());
  fireEvent.click(button);
  const list = await screen.findByRole("dialog");
  expect(list).toHaveTextContent("Earlier");
  expect(subscriptions).toHaveBeenCalledWith({ accountId: "alice", id: "search", kind: "query" });
  fireEvent.keyDown(list, { key: "Escape" });
  await waitFor(() => expect(button).toHaveFocus());
  // WebKit's default mouse press blurs even the button being pressed.
  if (fireEvent.mouseDown(button, { button: 0 })) act(() => button.blur());
  fireEvent.mouseUp(button);
  fireEvent.click(button);
  fireEvent.keyDown(await screen.findByRole("dialog"), { key: "Escape" });
  await waitFor(() => expect(button).toHaveFocus());
  expect(subscriptions).not.toHaveBeenCalledWith("skip");
  act(() => button.blur());
  expect(subscriptions).toHaveBeenLastCalledWith("skip");
});

it("stays closed if the last earlier version disappears and another arrives", async () => {
  const { rerender } = render(row(2));
  fireEvent.click(screen.getByRole("button", { name: "Query history" }));
  await screen.findByRole("dialog");
  rerender(row(1));
  expect(screen.queryByRole("button", { name: "Query history" })).toBeNull();
  subscriptions.mockClear();
  rerender(row(2));
  expect(screen.getByRole("button", { name: "Query history" })).toHaveAttribute("aria-expanded", "false");
  expect(subscriptions).toHaveBeenLastCalledWith("skip");
});
