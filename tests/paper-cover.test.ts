import sharp from "sharp";
import { afterEach, expect, it, vi } from "vitest";

const page = vi.hoisted(() => ({ title: "" }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/papers/paper-page-data", () => ({
  readPaperPage: async (id: string) => ({ id, paper: { id, title: page.title, display_name: page.title, publication_year: 2024 }, detail: {} }),
}));

import { GET } from "@/app/papers/[id]/cover.png/route";

const draw = async (title: string) => {
  page.title = title;
  const response = await GET(new Request("https://openscholar.ai/papers/W1/cover.png"), { params: Promise.resolve({ id: "W1" }) });
  const { data, info } = await sharp(Buffer.from(await response.arrayBuffer())).greyscale().raw().toBuffer({ resolveWithObject: true });
  const lit = (from: number, to: number) => data.subarray(from * info.width, to * info.width).some((value) => value > 200);
  return { width: info.width, height: info.height, title: lit(130, 500) };
};

afterEach(() => vi.unstubAllGlobals());

// Next 16.5's image library failed on all of these with the response already sent, so the picture was cut off at 0 bytes.
it.each([
  ["Arabic", "تأثير التعلم الإلكتروني على تحصيل الطلاب"],
  ["Persian", "بررسی تأثیر آموزش الکترونیکی بر یادگیری"],
  ["Urdu", "پاکستان میں تعلیم کے مسائل اور ان کا حل"],
  ["Pashto", "په افغانستان کې د ښوونې او روزنې ستونزې"],
  ["English and Arabic", "The concept of العدل in education"],
])("draws a picture for a paper with a title in %s, with no font fetched", async (_language, title) => {
  const fetched = vi.fn(async () => new Response("", { status: 500 }));
  vi.stubGlobal("fetch", fetched);
  expect(await draw(title)).toEqual({ width: 1200, height: 630, title: true });
  expect(fetched).not.toHaveBeenCalled();
});

it("is kept for 30 days, or not at all for a report, whatever the image library says", async () => {
  page.title = "Using thematic analysis in psychology";
  const kept = async (id: string) => (await GET(new Request("https://openscholar.ai/papers/x/cover.png"), { params: Promise.resolve({ id }) })).headers.get("cache-control");
  expect(await kept("W1")).toBe("public, max-age=2592000");
  expect(await kept("R1")).toBe("no-store");
});

it("sets a mixed title in the direction of its first letter", async () => {
  /** How much of the title's left end is lit: a W fills it, and an alef is one thin stroke. */
  const ink = async (title: string) => {
    page.title = title;
    const response = await GET(new Request("https://openscholar.ai/papers/W1/cover.png"), { params: Promise.resolve({ id: "W1" }) });
    const band = await sharp(Buffer.from(await response.arrayBuffer())).extract({ left: 72, top: 200, width: 60, height: 230 }).greyscale().raw().toBuffer();
    return band.filter((value) => value > 200).length;
  };
  const latin = await ink("WWWW");
  expect(await ink("ا WWWW")).toBeGreaterThan(latin * 0.8);
  expect(await ink("WWWW ا")).toBeGreaterThan(latin * 0.8);
});
