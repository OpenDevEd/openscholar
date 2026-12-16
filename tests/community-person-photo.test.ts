import { createCanvas, loadImage } from "@napi-rs/canvas";
import { expect, test } from "vitest";
import { personPhoto } from "@/convex/evidenceLibraries/uploadActions";
import { PHOTO_SIZE, squareCrop } from "@/lib/evidence-libraries/configuration/home-people";

/** A picture red on its left half and blue on its right, so a crop and a turn can be told by where the colours land. */
async function halves(width: number, height: number) {
  const canvas = createCanvas(width, height);
  const context = canvas.getContext("2d");
  context.fillStyle = "#ff0000";
  context.fillRect(0, 0, width / 2, height);
  context.fillStyle = "#0000ff";
  context.fillRect(width / 2, 0, width / 2, height);
  return canvas;
}
async function opened(bytes: Uint8Array) {
  const picture = await loadImage(Buffer.from(bytes));
  const canvas = createCanvas(picture.width, picture.height);
  const context = canvas.getContext("2d");
  context.drawImage(picture, 0, 0);
  const at = (x: number, y: number) => {
    const [red, , blue] = context.getImageData(Math.round(picture.width * x), Math.round(picture.height * y), 1, 1).data;
    return red > 200 && blue < 60 ? "red" : blue > 200 && red < 60 ? "blue" : "other";
  };
  return { size: [picture.width, picture.height], at };
}

test("a person's photo sent by a connection is cut to the square the configuration page cuts, and made small", async () => {
  const photo = await opened(await personPhoto(new Uint8Array(await (await halves(1200, 800)).encode("png"))));
  expect(photo.size).toEqual([PHOTO_SIZE, PHOTO_SIZE]);
  // The middle 800 of its 1,200 across, as squareCrop says: the two colours still meet in the middle.
  expect(squareCrop(1200, 800)).toMatchObject({ side: 800, x: 200 });
  expect([photo.at(0.25, 0.5), photo.at(0.75, 0.5)]).toEqual(["red", "blue"]);
  // The file is a WebP, as the page's own cut is.
  expect(new TextDecoder().decode((await personPhoto(new Uint8Array(await (await halves(1200, 800)).encode("png")))).subarray(8, 12))).toBe("WEBP");
});

test("a small photo is never made bigger than it came", async () => {
  expect((await opened(await personPhoto(new Uint8Array(await (await halves(200, 300)).encode("png"))))).size).toEqual([200, 200]);
});

test("a phone's photo that says it is turned comes out upright, as the browser's cut has it", async () => {
  const jpeg = await (await halves(400, 200)).encode("jpeg", 95);
  // An EXIF block that says the picture is shown turned a quarter clockwise (orientation 6): its left edge is its top.
  const exif = Buffer.from([0xff, 0xe1, 0x00, 0x22, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00, 0x4d, 0x4d, 0x00, 0x2a, 0x00, 0x00, 0x00, 0x08, 0x00, 0x01, 0x01, 0x12, 0x00, 0x03, 0x00, 0x00, 0x00, 0x01, 0x00, 0x06, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00]);
  const photo = await opened(await personPhoto(new Uint8Array(Buffer.concat([jpeg.subarray(0, 2), exif, jpeg.subarray(2)]))));
  expect(photo.size).toEqual([200, 200]);
  // Upright it is 200 across and 400 down, red above blue, and the square is cut a fifth of the way down: red at the top of it from edge to edge.
  expect([photo.at(0.1, 0.1), photo.at(0.9, 0.1), photo.at(0.5, 0.9)]).toEqual(["red", "red", "blue"]);
});

test("a file that is no picture is refused", async () => {
  await expect(personPhoto(new TextEncoder().encode("not a picture"))).rejects.toMatchObject({ data: expect.objectContaining({ code: "VALIDATION_ERROR" }) });
});
