import { readFile } from "node:fs/promises";
import { DecompressionStream } from "node:stream/web";
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { SWRConfig } from "swr";
import { afterEach, expect, it, vi } from "vitest";
import { enrichPaperCitationMetadata } from "@/app/actions/citations";
import { CitationControl, useCopyCitation } from "@/components/citation-control";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { CitationData } from "@/lib/citations/formats";
import { loadCitationStyles } from "@/lib/citations/styles";
import { useCitationStyle } from "@/lib/citations/use-citation-style";
import type { PaperResult } from "@/lib/types";
import messages from "@/messages/en-GB.json";

vi.mock("@/app/actions/citations", () => ({ enrichPaperCitationMetadata: vi.fn() }));
vi.mock("@/lib/toast/use-app-toast", () => ({ useAppToast: () => ({ clipboard: { copyFailed: vi.fn() } }) }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("keeps the publisher's citation when the reader returns to Cite without fetching the same DOI again", async () => {
  vi.stubGlobal("scrollTo", vi.fn());
  const paper = { id: "W53291", title: "Learning in groups", publication_year: 2025, doi: "10.1234/group" } as PaperResult;
  const enrich = vi.mocked(enrichPaperCitationMetadata);
  enrich.mockImplementation(async (data) => ({
    ...(data as CitationData), author: [{ given: "Jane", family: "Adler" }],
  }));
  render(
    <SWRConfig value={{ provider: () => new Map() }}>
      <NextIntlClientProvider locale="en-GB" messages={messages}>
        <TooltipProvider><CitationControl paper={paper} /></TooltipProvider>
      </NextIntlClientProvider>
    </SWRConfig>,
  );
  const cite = screen.getByRole("button", { name: messages.citation.cite });
  for (let visit = 0; visit < 2; visit++) {
    fireEvent.pointerEnter(cite);
    fireEvent.click(cite);
    await waitFor(() => expect(screen.getByRole("dialog")).toHaveTextContent("Adler"));
    expect(screen.getByRole("button", { name: messages.citation.copy })).toBeEnabled();
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  }
  expect(enrich).toHaveBeenCalledTimes(1);
});

it("can copy from focus mode on the next attempt after a style download fails", async () => {
  const paper = { id: "W63321", title: "Measuring change", publication_year: 2025 } as PaperResult;
  const writeText = vi.fn();
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  vi.stubGlobal("DecompressionStream", DecompressionStream);
  vi.stubGlobal("fetch", vi.fn(async (asset: string) => new Response(await readFile(`public${asset}`)))
    .mockResolvedValueOnce(new Response(null, { status: 503 })));
  const ieee = (await loadCitationStyles()).find((style) => style.id === "ieee")!;
  const { result: choice } = renderHook(useCitationStyle);
  const original = choice.current.style!;
  try {
    act(() => choice.current.setStyle(ieee));
    await waitFor(() => expect(choice.current.style?.id).toBe(ieee.id));
    const { result: copy } = renderHook(useCopyCitation, {
      wrapper: ({ children }) => <NextIntlClientProvider locale="en-GB" messages={messages}>{children}</NextIntlClientProvider>,
    });
    await copy.current(paper);
    expect(writeText).not.toHaveBeenCalled();
    await copy.current(paper);
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining(paper.title!));
  } finally {
    act(() => choice.current.setStyle(original));
  }
});
