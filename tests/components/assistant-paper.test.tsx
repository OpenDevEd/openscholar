import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, expect, it, vi } from "vitest";
import { ReplyBody } from "@/components/assistant/reply-body";
import { renderWithTooltip } from "../helpers/render-with-tooltip";
import messages from "@/messages/en-GB.json";

const { readWork, push } = vi.hoisted(() => ({ readWork: vi.fn(), push: vi.fn() }));
vi.mock("@/app/actions/topics", () => ({ readWork }));
vi.mock("@/lib/workspaces/url", () => ({}));
vi.mock("@/lib/workspaces/href", () => ({ useWorkspaceRouter: () => ({ push }) }));
vi.mock("@/lib/research/reads", () => ({ useRatedPapers: (papers: unknown[]) => ({ papers, loading: false }) }));
vi.mock("@/lib/library/download-handlers", () => ({ downloadLibraryItem: vi.fn(), downloadLibraryEssentialItem: vi.fn() }));
vi.mock("@/components/ui/focus-mode", () => ({
  FocusMode: ({ papers, isOpen, onClose }: { papers: { id: string }[]; isOpen: boolean; onClose: () => void }) =>
    isOpen ? <button onClick={onClose}>{papers[0].id}</button> : null,
}));

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

function chip(id: string) {
  const source = id.startsWith("OS") ? "openscholar.ai" : "openalex.org";
  renderWithTooltip(
    <NextIntlClientProvider messages={messages} locale="en-GB">
      <ReplyBody text={`[Read](https://${source}/${id})`} isAnimating={false} parseIncompleteMarkdown={false} />
    </NextIntlClientProvider>,
  );
  return screen.getByRole("link", { name: /Read/ });
}

it("ignores a mouse move that repeats the pointer's position after scrolling", () => {
  const link = chip("W581");
  const mouse = { pointerType: "mouse", clientX: 91, clientY: 53 };
  fireEvent.pointerMove(document.body, mouse);
  fireEvent.pointerEnter(link, mouse);
  fireEvent.pointerMove(link, mouse);
  expect(readWork).not.toHaveBeenCalled();
});

it("opens the paper already requested on hover and reads afresh on the next click", async () => {
  const first = Promise.withResolvers<{ id: string }>();
  readWork.mockReturnValueOnce(first.promise).mockResolvedValue({ id: "second" });
  const link = chip("W101");
  expect(link.getAttribute("href")).toBe("/papers/W101");
  fireEvent.pointerEnter(link);
  fireEvent.pointerMove(link);
  fireEvent.pointerMove(link);
  expect(readWork).toHaveBeenCalledWith("W101");
  fireEvent.click(link);
  await act(async () => first.resolve({ id: "first" }));
  fireEvent.pointerLeave(link);
  fireEvent.click(await screen.findByRole("button", { name: "first" }));
  // The sheet sliding away exposes the link under a stationary mouse.
  fireEvent.pointerEnter(link);
  expect(readWork).toHaveBeenCalledTimes(1);
  fireEvent.click(link);
  await screen.findByRole("button", { name: "second" });
  expect(readWork).toHaveBeenCalledTimes(2);
  expect(push).not.toHaveBeenCalled();
});

it("opens from the keyboard with one request, even if activated twice while it loads", async () => {
  const read = Promise.withResolvers<{ id: string }>();
  readWork.mockReturnValue(read.promise);
  const link = chip("W103");
  fireEvent.click(link);
  fireEvent.click(link);
  await act(async () => read.resolve({ id: "loaded" }));
  await screen.findByRole("button", { name: "loaded" });
  expect(readWork).toHaveBeenCalledTimes(1);
});

it.each(["touch", "pen"])("opens with the %s read even though the pointer leaves before the click", async pointerType => {
  const first = Promise.withResolvers<{ id: string }>();
  readWork.mockReturnValue(first.promise);
  const link = chip("OS123");
  const tap = { pointerType };
  fireEvent.pointerEnter(link, tap);
  fireEvent.pointerDown(link, tap);
  expect(readWork).toHaveBeenCalledWith("OS123");
  fireEvent.pointerMove(link, tap);
  fireEvent.pointerUp(link, tap);
  fireEvent.pointerLeave(link, tap);
  fireEvent.click(link, { detail: 1 });
  await act(async () => first.resolve({ id: "tapped" }));
  await screen.findByRole("button", { name: "tapped" });
  expect(readWork).toHaveBeenCalledTimes(1);
});

it("keeps a mouse hover through a context menu and a new-tab click", async () => {
  readWork.mockResolvedValue({ id: "kept" });
  const link = chip("W103");
  fireEvent.pointerMove(link, { pointerType: "mouse" });
  fireEvent.contextMenu(link);
  fireEvent.pointerMove(link, { pointerType: "mouse" });
  // Keep the browser's new-tab action local to this test.
  const modified = new MouseEvent("click", { bubbles: true, cancelable: true, metaKey: true });
  const preventNewTab = vi.fn((event: Event) => {
    expect(event.defaultPrevented).toBe(false);
    event.preventDefault();
  });
  document.addEventListener("click", preventNewTab, { once: true });
  fireEvent(link, modified);
  expect(preventNewTab).toHaveBeenCalledOnce();
  expect(screen.queryByRole("button")).toBeNull();
  fireEvent.click(link);
  await screen.findByRole("button", { name: "kept" });
  expect(readWork).toHaveBeenCalledTimes(1);
});

it.each(["keyboard", "tap"])("starts fresh on a later %s when the previous tap had no click", async next => {
  readWork.mockResolvedValueOnce({ id: "old" }).mockResolvedValue({ id: "new" });
  const link = chip("W103");
  const tap = { pointerType: "touch" };
  fireEvent.pointerDown(link, tap);
  fireEvent.pointerUp(link, tap);
  fireEvent.pointerLeave(link, tap);
  if (next === "tap") fireEvent.pointerDown(link, tap);
  fireEvent.click(link, { detail: next === "tap" ? 1 : 0 });
  await screen.findByRole("button", { name: "new" });
  expect(readWork).toHaveBeenCalledTimes(2);
});

it("discards reads when the mouse leaves or a scroll cancels a tap", async () => {
  readWork.mockResolvedValueOnce({ id: "hover" }).mockResolvedValueOnce({ id: "cancelled" }).mockResolvedValue({ id: "current" });
  const link = chip("W103");
  fireEvent.pointerEnter(link);
  fireEvent.pointerMove(link);
  fireEvent.pointerLeave(link, { pointerType: "mouse" });
  fireEvent.pointerEnter(link, { pointerType: "touch" });
  fireEvent.pointerDown(link, { pointerType: "touch" });
  fireEvent.pointerCancel(link, { pointerType: "touch" });
  fireEvent.pointerLeave(link, { pointerType: "touch" });
  fireEvent.click(link);
  await screen.findByRole("button", { name: "current" });
  expect(readWork).toHaveBeenCalledTimes(3);
});

it("retries a failed hover on click and falls back to the paper page after a failed click", async () => {
  readWork.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce({ id: "retry" }).mockResolvedValue(null);
  const link = chip("W102");
  await act(async () => {
    fireEvent.pointerEnter(link);
    fireEvent.pointerMove(link);
  });
  fireEvent.click(link);
  fireEvent.click(await screen.findByRole("button", { name: "retry" }));
  fireEvent.click(link);
  await waitFor(() => expect(push).toHaveBeenCalledWith("/papers/W102"));
  expect(readWork).toHaveBeenCalledTimes(3);
});
