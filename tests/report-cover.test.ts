import { PDFDocument, rgb } from "@cantoo/pdf-lib";
import { loadImage, createCanvas } from "@napi-rs/canvas";
import { expect, test } from "vitest";
import { firstPage } from "@/convex/reports/cover";
import { COVER_WIDTH } from "@/lib/papers/cover";

test("the server draws a PDF's first page as a picture of the cover's width, in the page's own shape and colours", async () => {
  const doc = await PDFDocument.create();
  // A landscape page, red on its left half and white on its right, so the picture can be told from a blank one and from a mirrored one.
  doc.addPage([600, 400]).drawRectangle({ x: 0, y: 0, width: 300, height: 400, color: rgb(1, 0, 0) });
  doc.addPage([300, 900]).drawRectangle({ x: 0, y: 0, width: 300, height: 900, color: rgb(0, 0, 1) });

  const drawn = await firstPage(await doc.save());
  expect(drawn).not.toBeNull();
  expect(drawn!.shape).toBeCloseTo(1.5, 2);

  const picture = await loadImage(Buffer.from(drawn!.picture));
  expect([picture.width, picture.height]).toEqual([COVER_WIDTH, Math.round(COVER_WIDTH / 1.5)]);
  const canvas = createCanvas(picture.width, picture.height);
  const context = canvas.getContext("2d");
  context.drawImage(picture, 0, 0);
  const at = (x: number) => [...context.getImageData(Math.round(picture.width * x), Math.round(picture.height / 2), 1, 1).data.slice(0, 3)];
  const [left, right] = [at(0.25), at(0.75)];
  expect(left[0]).toBeGreaterThan(200);
  expect(Math.max(left[1], left[2])).toBeLessThan(60);
  expect(Math.min(...right)).toBeGreaterThan(200);
});

test("a file that is no PDF gives no picture and no error, so a reading carries on without one", async () => {
  expect(await firstPage(new TextEncoder().encode("not a PDF"))).toBeNull();
});
