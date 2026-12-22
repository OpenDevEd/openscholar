// What the two flights of dots on /publithons/ share: the figure's opening (doi-dots.ts lays it out, doi-figure.ts draws
// it) and the University of Burundi's week arriving in the timeline (doi-wall.ts). For both: a flight's length (FLY), how
// much larger a dot sets off than it sits (GROWS), how large a picture may be cut (no more than BUDGET pixels in all or
// SIDE along one side, which every browser allows) and the scatter. For the timeline's, which is drawn on the page: how
// often dots come to rest (LAND), the plates and stamps they are drawn with, and how a machine that cannot keep the
// flight's pace is told.
const TAU = Math.PI * 2, SLOW = 24;
export const FLY = 620, GROWS = 1.1, LAND = 90, BUDGET = 4.4e6, SIDE = 8192;

// Whether a flight is running slowly: given the time each frame took, true once five more have taken longer than SLOW
// than have not. The picture of the dots in flight is then cut at half the fineness, though never coarser than the
// page's own pixels, which quarters the work of clearing it, stamping it and handing it to the screen: dots on their
// way are a little soft, and at rest as sharp as ever.
export function pace() { let slow = 0; return (took: number) => (slow = took > SLOW ? slow + 1 : Math.max(0, slow - 1)) >= 5; }
export const coarser = (scale: number) => Math.min(2, scale);

// The same scatter on every visit.
export function random(seed: number) { return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// A picture drawn once and copied from after, and drawn by the processor. The first time the graphics card is asked for
// a kind of drawing it has not done (a shape, a gradient, light added to light) the browser stops for the card's
// program to be made, a quarter of a second on a Mac, and every tab and window stops with it. So while dots move the
// card is only ever asked to copy pictures, which every page has had it do. `draw` is given the plate to draw on.
export function plate(width: number, height: number, draw: (pen: OffscreenCanvasRenderingContext2D) => void) {
  const drawn = new OffscreenCanvas(width, height), el = document.createElement("canvas");
  draw(drawn.getContext("2d", { willReadFrequently: true })!);
  // Kept on the card from here: a stamp is copied from it thousands of times a second.
  el.width = width; el.height = height; el.getContext("2d")!.drawImage(drawn, 0, 0);
  return el;
}

// A dot in flight is not drawn as a shape: two thousand shapes a frame cost a browser that draws its pictures without
// the graphics card the frame's whole time. It is stamped from a sheet of every colour at every size a dot passes
// through, cut once in the picture's own pixels, so a stamp is copied and nothing is worked out for it. A dot's size
// is taken to the nearest half pixel, and its place to the nearest half pixel each way.
export function stamps(colors: string[]) {
  // The sheet: a row for every colour, and along it every size from `least` half pixels across, each at the four
  // places within a pixel its middle can fall. A stamp is `cell` square. `kx` and `ky` are the picture's pixels to
  // one of the page's.
  let stock: HTMLCanvasElement | null = null, cell = 0, least = 0, sizes = 0, kx = 1, ky = 1;
  return {
    // The sheet for dots from `small` to `large` (radii, in the page's pixels) on a picture of `x` by `y` pixels to
    // one of the page's. False where the dots are so few and large that it cannot be cut: those are drawn as shapes.
    cut(small: number, large: number, x: number, y: number) {
      kx = x; ky = y;
      least = Math.max(1, Math.floor(small * kx * 2)); sizes = Math.ceil(large * kx * 2) - least + 1;
      cell = Math.ceil((least + sizes - 1) / 2) * 2 + 4;
      if (sizes * 4 * cell > SIDE || colors.length * cell > SIDE) { cell = 0; return false; }
      stock = plate(sizes * 4 * cell, colors.length * cell, (g) => colors.forEach((color, b) => {
        g.fillStyle = color; g.beginPath();
        for (let n = 0; n < sizes; n++) for (let at = 0; at < 4; at++) { const cx = (n * 4 + at) * cell + cell / 2 + (at & 1) / 2, cy = b * cell + cell / 2 + (at >> 1) / 2, r = (least + n) / 2; g.moveTo(cx + r, cy); g.arc(cx, cy, r, 0, TAU); }
        g.fill();
      }));
      return true;
    },
    // A picture is in its own pixels while dots are stamped onto it, and back in the page's after.
    open(pen: CanvasRenderingContext2D) { pen.setTransform(1, 0, 0, 1, 0, 0); pen.imageSmoothingEnabled = false; pen.globalCompositeOperation = "source-over"; },
    shut(pen: CanvasRenderingContext2D) { pen.setTransform(kx, 0, 0, ky, 0, 0); pen.imageSmoothingEnabled = true; pen.globalAlpha = 1; },
    // One dot of colour `b`, `r` across at `x`, `y` in the page's pixels. No more of a stamp is copied than its dot covers.
    put(pen: CanvasRenderingContext2D, b: number, x: number, y: number, r: number) {
      const n = Math.max(0, Math.min(sizes - 1, Math.round(r * kx * 2) - least)), x2 = Math.round(x * kx * 2), y2 = Math.round(y * ky * 2);
      const half = ((least + n + 1) >> 1) + 1, from = cell / 2 - half;
      pen.drawImage(stock!, (n * 4 + (x2 & 1) + (y2 & 1) * 2) * cell + from, b * cell + from, half * 2, half * 2, (x2 >> 1) - half, (y2 >> 1) - half, half * 2, half * 2);
    },
  };
}
