import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { SWRConfig } from "swr";
import { afterEach, expect, it, vi } from "vitest";
import { searchIndexAuthors } from "@/app/actions/author-card";
import { AuthorResults } from "@/components/authors/index-authors";
import type { Id } from "@/convex/_generated/dataModel";
import { PinSearchSource } from "@/lib/search/use-search-source";
import messages from "@/messages/en-GB.json";

vi.mock("@/app/actions/author-card", () => ({ searchIndexAuthors: vi.fn() }));
const { profileQuery } = vi.hoisted(() => ({ profileQuery: vi.fn() }));
vi.mock("convex/react", () => ({ usePaginatedQuery: profileQuery }));
vi.mock("@/lib/feature-flags/provider", () => ({ useDbFlags: () => [] }));
vi.mock("@/lib/workspaces/href", () => ({ useWorkspaceHref: () => (href: string) => href }));

const example = { id: "A1", name: "Example", works: 1, largest: 1, citations: 0, country: null, institution: null };
const answer = { authors: [{ ...example, id: "A2", name: "Ada" }], more: true };
const search = vi.mocked(searchIndexAuthors);
const profile = {
  _id: "ada" as Id<"authorProfiles">, _creationTime: 1, revision: 1, updatedAt: 1,
  name: "Ada Lovelace", headline: "Mathematician", openalex: "A2", photo: null,
  bio: "", affiliation: "", website: "", linkedin: "", orcid: "",
};
const firstPage = { page: [profile], continueCursor: "", isDone: true };

function directory(query: string, source: "openscholar" | "openalex" = "openscholar", creates = false) {
  return (
    <SWRConfig value={{ provider: () => new Map(), shouldRetryOnError: false }}>
      <NextIntlClientProvider locale="en-GB" messages={messages}>
        <PinSearchSource value={source}>
          <AuthorResults search={query} examples={[example]} firstPage={firstPage} creates={creates} />
        </PinSearchSource>
      </NextIntlClientProvider>
    </SWRConfig>
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  search.mockReset();
  profileQuery.mockReset();
});

async function firstSearch(creates = false) {
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  vi.stubGlobal("scrollTo", vi.fn());
  vi.useFakeTimers();
  profileQuery.mockReturnValue({ results: firstPage.page, status: "Exhausted" });
  search.mockResolvedValueOnce(answer);
  const view = render(directory("Ada", "openscholar", creates));
  await act(async () => { await vi.advanceTimersByTimeAsync(0); });
  return view;
}

it("holds the same author row, inert, through typing and the next request until the pasted ID answers", async () => {
  const { rerender } = await firstSearch();
  const row = screen.getByText("Ada");
  const next = Promise.withResolvers<typeof answer>();
  search.mockReturnValueOnce(next.promise);
  rerender(directory("A2"));
  expect(row.closest("[inert]")).not.toBeNull();
  await act(async () => { await vi.advanceTimersByTimeAsync(400); });
  expect(search).toHaveBeenLastCalledWith("A2", 1, "openscholar");
  expect(screen.getByText("Ada")).toBe(row);
  expect(screen.queryByText("Example")).toBeNull();
  expect(row.closest("[inert]")).not.toBeNull();
  await act(async () => next.resolve({ ...answer, more: false }));
  expect(screen.getByText("Ada")).toBe(row);
  expect(row.closest("[inert]")).toBeNull();
  expect(screen.queryByRole("button")).toBeNull();
});

it("drops previous results on a source change, reports a failed lookup and clears to interactive examples", async () => {
  const { rerender } = await firstSearch();
  expect(screen.getByText("Ada")).toBeTruthy();
  const next = Promise.withResolvers<typeof answer>();
  search.mockReturnValueOnce(next.promise);
  rerender(directory("Ada", "openalex"));
  expect(screen.queryByText("Ada")).toBeNull();
  expect(screen.getByText("Example").closest("[inert]")).not.toBeNull();
  await act(async () => next.reject(new Error("unavailable")));
  expect(screen.getByText(messages.authorPages.couldNotSearchAuthors)).toBeTruthy();
  expect(screen.queryByText("Ada")).toBeNull();
  rerender(directory("", "openalex"));
  expect(screen.getByText("Example").closest("[inert]")).toBeNull();
});

it("keeps matching profiles and suppresses their index duplicates during a new read, then clears instantly", async () => {
  const { rerender } = await firstSearch(true);
  const held = screen.getByText(profile.name);
  expect(screen.queryByText("Ada")).toBeNull();
  profileQuery.mockReturnValue({ status: "LoadingFirstPage", results: [] });
  const next = Promise.withResolvers<typeof answer>();
  search.mockReturnValueOnce(next.promise);
  rerender(directory("Other", "openscholar", true));
  await act(async () => { await vi.advanceTimersByTimeAsync(400); });
  expect(screen.getByText(profile.name)).toBe(held);
  expect(held.closest("[inert]")).not.toBeNull();
  expect(screen.queryByText("Ada")).toBeNull();
  expect(screen.queryByText("Example")).toBeNull();
  // The profile search can finish before the debounced index search.
  profileQuery.mockReturnValue({ status: "Exhausted", results: [] });
  rerender(directory("Other", "openscholar", true));
  expect(screen.queryByText(profile.name)).toBeNull();
  expect(screen.queryByText("Ada")).toBeNull();
  profileQuery.mockReturnValue({ status: "LoadingFirstPage", results: [] });
  rerender(directory("", "openscholar", true));
  await act(async () => next.resolve(answer));
  expect(screen.getByText(profile.name).closest("[inert]")).toBeNull();
  expect(screen.queryByText("Ada")).toBeNull();
  rerender(directory(""));
  expect(screen.queryByText(profile.name)).toBeNull();
  expect(screen.getByText("Example").closest("[inert]")).toBeNull();
});

it("appends another page, disables Show more while loading, and ends the hold on a new search error", async () => {
  const { rerender } = await firstSearch();
  const next = Promise.withResolvers<typeof answer>();
  search.mockReturnValueOnce(next.promise);
  const more = screen.getByRole("button", { name: messages.authorPages.showMore });
  await act(async () => { fireEvent.click(more); });
  expect(more.hasAttribute("disabled")).toBe(true);
  await act(async () => next.resolve({ authors: [{ ...example, name: "Adele" }], more: false }));
  expect(screen.getByText("Ada")).toBeTruthy();
  expect(screen.getByText("Adele")).toBeTruthy();
  const later = Promise.withResolvers<typeof answer>();
  search.mockReturnValueOnce(later.promise);
  rerender(directory("Other"));
  await act(async () => { await vi.advanceTimersByTimeAsync(400); });
  expect(screen.getByText("Adele").closest("[inert]")).not.toBeNull();
  await act(async () => later.reject(new Error("offline")));
  expect(screen.getByText(messages.authorPages.couldNotSearchAuthors)).toBeTruthy();
  expect(screen.queryByText("Adele")).toBeNull();
});

it("retries a failed author page without asking for the following page as well", async () => {
  await firstSearch();
  const more = screen.getByRole("button", { name: messages.authorPages.showMore });
  search.mockRejectedValueOnce(new Error("offline")).mockResolvedValue(answer);
  await act(async () => more.click());
  expect(screen.getByText(messages.authorPages.couldNotSearchAuthors)).toBeTruthy();
  await act(async () => more.click());
  expect(screen.queryByText(messages.authorPages.couldNotSearchAuthors)).toBeNull();
  expect(search.mock.calls.map(([, page]) => page)).toEqual([1, 2, 2]);
});
