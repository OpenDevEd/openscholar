import { afterEach, expect, it, vi } from "vitest";
import { POST } from "@/app/api/citations/metadata/route";

const paper = { id: "W123", "citation-key": "os_W123", type: "article", title: "Learning in groups", DOI: "10.1234/education" };

function lookup(body: string, headers?: Record<string, string>) {
  return POST(new Request("https://example.org/api/citations/metadata", {
    method: "POST",
    headers: { "content-type": "application/json; charset=utf-8", ...headers },
    body,
  }));
}

afterEach(() => vi.unstubAllGlobals());

it("fetches the publisher record independently and never caches the submitted paper in the browser", async () => {
  const publisher = vi.fn(async () => Response.json({ DOI: paper.DOI, publisher: "Example Press", title: paper.title }));
  vi.stubGlobal("fetch", publisher);
  const response = await lookup(JSON.stringify(paper), { "sec-fetch-site": "same-origin" });
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(await response.json()).toEqual({ ...paper, publisher: "Example Press" });
  expect(publisher).toHaveBeenCalledWith("https://doi.org/10.1234%2Feducation", expect.objectContaining({ next: { revalidate: 86400 } }));
});

it("uses the local citation if a publisher fails and keeps a report's own metadata", async () => {
  const publisher = vi.fn(async () => new Response(null, { status: 503 }));
  vi.stubGlobal("fetch", publisher);
  const report = { ...paper, id: "R100000", "citation-key": "os_R100000" };
  for (const record of [paper, report]) {
    const response = await lookup(JSON.stringify(record));
    expect(await response.json()).toEqual(record);
  }
  expect(publisher).toHaveBeenCalledTimes(1);
});

it("rejects invalid, cross-site and oversized input before calling a publisher", async () => {
  const publisher = vi.fn();
  vi.stubGlobal("fetch", publisher);
  const input = JSON.stringify(paper);
  expect((await lookup("{")).status).toBe(400);
  expect((await lookup(JSON.stringify({ DOI: paper.DOI }))).status).toBe(400);
  expect((await lookup(input, { "content-type": "text/plain" })).status).toBe(415);
  expect((await lookup(input, { "sec-fetch-site": "cross-site" })).status).toBe(403);
  expect((await lookup(input, { "content-length": "1048577" })).status).toBe(413);
  expect((await lookup(" ".repeat(1024 * 1024) + input)).status).toBe(413);
  expect(publisher).not.toHaveBeenCalled();
});
