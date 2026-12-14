import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { NuqsTestingAdapter } from "nuqs/adapters/testing";
import { SWRConfig } from "swr";
import { afterEach, expect, it, vi } from "vitest";
import { readTopicPublications } from "@/app/actions/topic-publications";
import { TopicLibraryResults, useTopicLibraryResults } from "@/components/topics/topic-library-results";
import type { TopicPublicationPage } from "@/lib/topics/publications";
import messages from "@/messages/en-GB.json";

vi.mock("@/app/actions/topic-publications", () => ({ readTopicPublications: vi.fn() }));

const read = vi.mocked(readTopicPublications);
function page(nextCursor: string | null): TopicPublicationPage {
  return { papers: [], nextCursor, unavailableCount: 0, updating: false, complete: !nextCursor };
}

function Results({ first }: { first: TopicPublicationPage | null }) {
  const state = useTopicLibraryResults("T123", first);
  return <TopicLibraryResults state={state} />;
}

function show(first: TopicPublicationPage | null = null) {
  render(
    <NextIntlClientProvider locale="en-GB" messages={messages}>
      <NuqsTestingAdapter>
        <SWRConfig value={{ provider: () => new Map(), shouldRetryOnError: false, dedupingInterval: 0 }}>
          <Results first={first} />
        </SWRConfig>
      </NuqsTestingAdapter>
    </NextIntlClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  read.mockReset();
});

it("updates the server page on arrival, then continues through empty pages without rereading it", async () => {
  read.mockImplementation(async (_id, _query, cursor) => page(cursor === null ? "a" : cursor === "a" ? "b" : null));
  show(page(null));
  const more = await screen.findByRole("button", { name: "Show more" });
  fireEvent.click(more);
  await waitFor(() => expect(read).toHaveBeenCalledWith("T123", "", "a"));
  await waitFor(() => expect(more.hasAttribute("disabled")).toBe(false));
  fireEvent.click(more);
  await waitFor(() => expect(screen.queryByRole("button", { name: "Show more" })).toBeNull());
  expect(read.mock.calls).toEqual([["T123", "", null], ["T123", "", "a"], ["T123", "", "b"]]);
});

it.each(["failure", "unavailable"])("retries a first-page %s once from the start", async kind => {
  if (kind === "failure") read.mockRejectedValueOnce(new Error("Request failed"));
  else read.mockResolvedValueOnce({ ...page("a"), unavailableCount: 1 });
  read.mockResolvedValue(page(null));
  show();
  fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
  await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  expect(read.mock.calls).toEqual([["T123", "", null], ["T123", "", null]]);
});

it.each([{ updating: true }, { unavailableCount: 1 }])("rechecks a partial page when appending with %o", async partial => {
  read.mockResolvedValueOnce({ ...page("old"), ...partial }).mockResolvedValueOnce(page("new")).mockResolvedValue(page(null));
  show();
  fireEvent.click(await screen.findByRole("button", { name: "Show more" }));
  await waitFor(() => expect(screen.queryByRole("button", { name: "Show more" })).toBeNull());
  expect(read.mock.calls.map(([, , cursor]) => cursor)).toEqual([null, null, "new"]);
  expect(screen.queryByRole("alert")).toBeNull();
});

it("allows another attempt at the same page after an error", async () => {
  read.mockResolvedValueOnce(page("a")).mockRejectedValueOnce(new Error("Unavailable")).mockResolvedValue(page("b"));
  show();
  fireEvent.click(await screen.findByRole("button", { name: "Show more" }));
  await screen.findByRole("alert");
  fireEvent.click(screen.getByRole("button", { name: "Show more" }));
  await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  expect(read.mock.calls.map(([, , cursor]) => cursor)).toEqual([null, "a", "a"]);
});
