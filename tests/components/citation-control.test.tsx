import { readFile } from "node:fs/promises";
import { DecompressionStream } from "node:stream/web";
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { SWRConfig } from "swr";
import { afterEach, expect, it, vi } from "vitest";
import { CitationControl, useCopyCitation } from "@/components/citation-control";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { CitationData } from "@/lib/citations/formats";
import { loadCitationStyles } from "@/lib/citations/styles";
import { useCitationStyle } from "@/lib/citations/use-citation-style";
import type { PaperResult } from "@/lib/types";
import messages from "@/messages/en-GB.json";

vi.mock("@/lib/toast/use-app-toast", () => ({ useAppToast: () => ({ clipboard: { copyFailed: vi.fn() } }) }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderCite(id: string) {
  vi.stubGlobal("scrollTo", vi.fn());
  const paper = { id, title: "Learning in groups", publication_year: 2025, doi: "10.1234/" + id } as PaperResult;
  const enrich = vi.fn(async (_url: string, init: RequestInit) => Response.json({
    ...JSON.parse(String(init.body)) as CitationData, author: [{ given: "Jane", family: "Adler" }],
  }));
  vi.stubGlobal("fetch", enrich);
  render(
    <SWRConfig value={{ provider: () => new Map() }}>
      <NextIntlClientProvider locale="en-GB" messages={messages}>
        <TooltipProvider><CitationControl paper={paper} /></TooltipProvider>
      </NextIntlClientProvider>
    </SWRConfig>,
  );
  return { cite: screen.getByRole("button", { name: messages.citation.cite }), enrich };
}

it("doesn't read a publisher when a new card appears under a stationary pointer", () => {
  const { cite, enrich } = renderCite("W53292");
  fireEvent.pointerEnter(cite);
  fireEvent.pointerLeave(cite);
  fireEvent.pointerEnter(cite);
  expect(enrich).not.toHaveBeenCalled();
  fireEvent.pointerMove(cite);
  fireEvent.pointerMove(cite);
  expect(enrich).toHaveBeenCalledTimes(1);
  expect(enrich).toHaveBeenCalledWith("/api/citations/metadata", expect.objectContaining({ method: "POST" }));
  expect(JSON.parse(String(enrich.mock.calls[0][1].body))).toMatchObject({ id: "W53292", DOI: "10.1234/W53292" });
});

it.each(["touch", "pen"])("starts the publisher read on %s contact before the click", pointerType => {
  const { cite, enrich } = renderCite(pointerType === "touch" ? "W53293" : "W53294");
  fireEvent.pointerDown(cite, { pointerType, button: 0 });
  expect(enrich).toHaveBeenCalledTimes(1);
});

it("ignores the same mouse position reported again as a card scrolls into view", () => {
  const { cite, enrich } = renderCite("W53296");
  const at = { pointerType: "mouse", clientX: 68, clientY: 124 };
  fireEvent.pointerMove(document.body, at);
  fireEvent.pointerEnter(cite, at);
  fireEvent.pointerMove(cite, at);
  expect(enrich).not.toHaveBeenCalled();
  fireEvent.pointerMove(cite, { ...at, clientY: 125 });
  expect(enrich).toHaveBeenCalledTimes(1);
});

it("prepares on the first mouse movement even when the browser reports zero movementX and movementY", () => {
  const { cite, enrich } = renderCite("W53297");
  fireEvent.pointerMove(cite, { pointerType: "mouse", clientX: 12, clientY: 52, movementX: 0, movementY: 0 });
  expect(enrich).toHaveBeenCalledTimes(1);
});

it("prepares the citation for keyboard focus", () => {
  const { cite, enrich } = renderCite("W53295");
  fireEvent.focus(cite);
  expect(enrich).toHaveBeenCalledTimes(1);
});

it("keeps the publisher's citation when the reader returns to Cite without fetching the same DOI again", async () => {
  const { cite, enrich } = renderCite("W53291");
  for (let visit = 0; visit < 2; visit++) {
    fireEvent.pointerEnter(cite);
    fireEvent.pointerMove(cite);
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
