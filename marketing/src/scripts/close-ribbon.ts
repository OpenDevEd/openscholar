// The closing section's glass ribbon, moving: the picture itself, redrawn in narrow upright slices that rise and fall
// as a slow wave travels along it, a light that passes down its length, and sparks that drift inside it. Where the
// ribbon is and what colour it is at each point are read from the picture, so any ribbon on a flat dark ground works
// with nothing to set. The picture stays in the page under the canvas: it is what shows without scripts, and until
// the first frame.
import { runCanvas } from "./canvas-loop";
const TAU = Math.PI * 2, SLICE = 4, COLS = 160;

export async function waveRibbon(canvas: HTMLCanvasElement, picture: HTMLImageElement) {
  // The picture's own pixels. An <img> chosen from a srcset reports its size scaled to the layout, and a canvas
  // reads slices of it in real pixels, so the two would not agree: a bitmap has one size.
  const bitmap = await createImageBitmap(picture).catch(() => null);
  if (!bitmap) return;
  const iw = bitmap.width, ih = bitmap.height;
  // Read the ribbon out of a small copy: for each column its middle (the weighted centre of what is brighter than
  // the ground), how far it spreads, and its colour.
  const small = document.createElement("canvas"); small.width = COLS; small.height = Math.round(COLS * ih / iw);
  const read = small.getContext("2d", { willReadFrequently: true });
  if (!read) return;
  read.drawImage(bitmap, 0, 0, small.width, small.height);
  const data = read.getImageData(0, 0, small.width, small.height).data;
  const path = Array.from({ length: COLS }, (_, x) => {
    let sum = 0, at = 0, r = 0, g = 0, b = 0;
    for (let y = 0; y < small.height; y++) {
      const i = (y * COLS + x) * 4, light = Math.max(0, Math.max(data[i], data[i + 1], data[i + 2]) - 70);
      sum += light; at += light * y; r += light * data[i]; g += light * data[i + 1]; b += light * data[i + 2];
    }
    if (!sum) return { y: .8, spread: 0, color: "rgb(255 255 255)" };
    let spread = 0; const mid = at / sum;
    for (let y = 0; y < small.height; y++) { const i = (y * COLS + x) * 4; spread += Math.max(0, Math.max(data[i], data[i + 1], data[i + 2]) - 70) * Math.abs(y - mid); }
    // Lifted toward white, as light on glass is.
    const lift = (v: number) => Math.round(v / sum * .6 + 255 * .4);
    return { y: mid / small.height, spread: spread / sum / small.height, color: `rgb(${lift(r)} ${lift(g)} ${lift(b)})` };
  });
  const at = (u: number) => path[Math.max(0, Math.min(COLS - 1, Math.floor(u * COLS)))];
  // Most sparks keep close to the ribbon's middle, and none leaves it.
  const sparks = Array.from({ length: 110 }, () => ({ x: Math.random(), y: (Math.random() - .5) ** 3 * 9, speed: Math.random() * .025 + .008, r: Math.random() * 1.1 + .4, beat: Math.random() * 200 }));
  // The picture with its dark ground taken to black, so the passing light, which is added on, brightens the glass
  // and leaves the ground as it is.
  const glass = document.createElement("canvas"); glass.width = iw; glass.height = ih;
  const only = glass.getContext("2d", { willReadFrequently: true })!;
  only.drawImage(bitmap, 0, 0);
  const whole = only.getImageData(0, 0, iw, ih), px = whole.data;
  for (let i = 0; i < px.length; i += 4) { const keep = Math.min(1, Math.max(0, (Math.max(px[i], px[i + 1], px[i + 2]) - 64) / 96)); px[i] *= keep; px[i + 1] *= keep; px[i + 2] *= keep; }
  only.putImageData(whole, 0, 0);

  // The picture covers the canvas from its foot, as `object-fit: cover` at `50% 100%` places it, a little taller so
  // that a slice moved up never uncovers the foot.
  let scale = 1, left = 0, top = 0, swell = 0;
  runCanvas(canvas, {
    pointer: canvas.closest<HTMLElement>("section") ?? undefined,
    size(_, { width, height }) {
      scale = Math.max(width / iw, height / ih);
      swell = Math.min(18, Math.max(7, width * .011));
      left = (width - iw * scale) / 2; top = height - ih * scale;
      canvas.parentElement!.classList.add("live");
    },
    draw(c, { width, height, phase, drift }) {
      const drawn = ih * scale + swell * 2;
      // Two waves of different lengths, travelling opposite ways: the pointer pushes the long one along.
      const rise = (u: number) => swell * (.7 * Math.sin(u * TAU * 1.3 - phase * 1.5 + drift * 1.4) + .3 * Math.sin(u * TAU * 2.9 + phase * 1.05));
      // A slice of the picture is drawn a little wide, so no seam shows between two; a slice of light exactly, so none doubles.
      const slice = (from: CanvasImageSource, x: number, u: number, wide: number) => c.drawImage(from, u * iw, 0, SLICE / scale, ih, x, top - swell + rise(u), wide, drawn);
      c.globalCompositeOperation = "source-over"; c.globalAlpha = 1;
      c.clearRect(0, 0, width, height);
      for (let x = 0; x < width; x += SLICE) slice(bitmap, x, (x - left) / (iw * scale), SLICE + .6);
      // The light: the same slices again, added to themselves, in a window that crosses the ribbon and rests.
      c.globalCompositeOperation = "lighter";
      const lit = (phase * .11) % 1.9 - .2, reach = .1;
      for (let x = Math.max(0, Math.floor((left + (lit - reach) * iw * scale) / SLICE) * SLICE); x < width; x += SLICE) {
        const u = (x - left) / (iw * scale), away = Math.abs(u - lit) / reach;
        if (away >= 1) { if (u > lit) break; continue; }
        c.globalAlpha = .6 * (1 - away) ** 2;
        slice(glass, x, u, SLICE);
      }
      for (const s of sparks) {
        const u = (s.x + phase * s.speed) % 1, here = at(u);
        if (!here.spread) continue;
        c.globalAlpha = .35 + .3 * Math.sin(phase * 3 + s.beat);
        c.fillStyle = here.color;
        c.beginPath(); c.arc(left + u * iw * scale, top + rise(u) + (here.y + s.y * here.spread * 1.5) * ih * scale, s.r, 0, TAU); c.fill();
      }
    },
  });
}

// Every ribbon marked for it, once its picture has arrived (they load lazily, as the page nears them).
export function waveRibbons() {
  for (const canvas of document.querySelectorAll<HTMLCanvasElement>("canvas[data-wave]")) {
    const picture = canvas.parentElement!.querySelector("img")!;
    const start = () => void waveRibbon(canvas, picture);
    if (picture.complete && picture.naturalWidth) start(); else picture.addEventListener("load", start, { once: true });
  }
}
