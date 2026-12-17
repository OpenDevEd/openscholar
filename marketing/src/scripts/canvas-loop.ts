// A drawing on a canvas that moves only while it can be seen. The canvas is sized to its own box, at up to 1.5 device
// pixels, and whenever it or anything in `watch` changes size `size` measures again; it returns false while there is
// nothing to draw yet. `draw` then paints about thirty times a second with a slowly growing `phase` and a `drift` that
// eases toward the pointer's place across `pointer`, -1 at its left edge to 1 at its right. Off screen, in a hidden tab
// or under reduced motion nothing runs: reduced motion gets one still frame.
export type Frame = { width: number; height: number; phase: number; drift: number };
type Options = { watch?: Element[]; pointer?: HTMLElement; size: (ctx: CanvasRenderingContext2D, box: { width: number; height: number }) => boolean | void; draw: (ctx: CanvasRenderingContext2D, frame: Frame) => void };

export function runCanvas(canvas: HTMLCanvasElement, { watch = [], pointer, size, draw }: Options) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let width = 0, height = 0, ready = false, visible = false;
  let phase = 0, last = 0, frame = 0, drift = 0, target = 0;
  const paint = () => draw(ctx, { width, height, phase, drift });

  function tick(now: number) {
    const elapsed = now - last;
    if (elapsed >= 32) {
      phase += Math.min(elapsed, 64) * .0005;
      drift += (target - drift) * .11;
      paint();
      last = now;
    }
    frame = requestAnimationFrame(tick);
  }
  function update() {
    cancelAnimationFrame(frame);
    if (!visible || !ready || document.hidden) return;
    paint();
    if (reduced.matches) return;
    last = performance.now();
    frame = requestAnimationFrame(tick);
  }

  const resize = new ResizeObserver(() => {
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    const scale = Math.min(devicePixelRatio, 1.5);
    canvas.width = width * scale;
    canvas.height = height * scale;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ready = width > 0 && height > 0 && size(ctx, { width, height }) !== false;
    update();
  });
  for (const el of [canvas, ...watch]) resize.observe(el);
  pointer?.addEventListener("pointermove", (e) => { target = e.clientX / width * 2 - 1; });
  pointer?.addEventListener("pointerleave", () => { target = 0; });
  reduced.addEventListener("change", update);
  document.addEventListener("visibilitychange", update);
  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; update(); }).observe(canvas);
}
