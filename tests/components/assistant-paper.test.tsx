import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, expect, it, vi } from "vitest";
import { ReplyBody } from "@/components/assistant/reply-body";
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
  render(
    <NextIntlClientProvider messages={messages} locale="en-GB">
      <ReplyBody text={`[Read](https://openalex.org/${id})`} isAnimating={false} parseIncompleteMarkdown={false} />
    </NextIntlClientProvider>,
  );
  return screen.getByRole("link", { name: /Read/ });
}

it("opens the paper already requested on hover and reads afresh on the next click", async () => {
  const first = Promise.withResolvers<{ id: string }>();
  readWork.mockReturnValueOnce(first.promise).mockResolvedValue({ id: "second" });
  const link = chip("W101");
  expect(link.getAttribute("href")).toBe("/papers/W101");
  fireEvent.pointerEnter(link);
  expect(readWork).toHaveBeenCalledWith("W101");
  fireEvent.click(link);
  await act(async () => first.resolve({ id: "first" }));
  fireEvent.click(await screen.findByRole("button", { name: "first" }));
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

it("retries a failed hover on click and falls back to the paper page after a failed click", async () => {
  readWork.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce({ id: "retry" }).mockResolvedValue(null);
  const link = chip("W102");
  await act(async () => { fireEvent.pointerEnter(link); });
  fireEvent.click(link);
  fireEvent.click(await screen.findByRole("button", { name: "retry" }));
  fireEvent.click(link);
  await waitFor(() => expect(push).toHaveBeenCalledWith("/papers/W102"));
  expect(readWork).toHaveBeenCalledTimes(3);
});
