// The site's moving ribbon: fine strands that fold over one another along a slow wave, with sparks drifting through
// them. It runs through the agents' marks on the home page and through the last action of every page, above the
// footer. It moves only while it can be seen, rests in a hidden tab, and under reduced motion draws one still frame.
import { onDensity } from "./density";

const TAU = Math.PI * 2;
// Where the ribbon lies on its canvas: `left` and `span` place one length of it, `centre` gives its middle at any point
// along that length, and `reach` is how far its strands swing from the middle.
type Lay = { left: number; span: number; reach: number; centre: (t: number) => number };
// `glow` lays a soft body of light under the strands, for a ribbon that has to carry a section by itself. With
// `opens`, the ribbon starts as one bright line and swells to its width when that element comes into view.
type Options = { colors: string[]; strands?: number; weight?: number; glow?: number; opens?: Element; watch?: Element[]; pointer?: HTMLElement; lay: (width: number, height: number) => Lay | null };

export function drawRibbon(canvas: HTMLCanvasElement, { colors, strands = 24, weight = 1, glow = 0, opens, watch = [], pointer, lay }: Options) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const sparks = Array.from({ length: 150 }, () => ({
    x: Math.random(), y: (Math.random() - .5) ** 3, speed: Math.random() * .03 + .01, r: Math.random() * 1.2 + .4,
  }));
  let width = 0, height = 0, at: Lay | null = null;
  let phase = 0, last = 0, frame = 0, visible = false, drift = 0, target = 0;
  let open = opens ? 0 : 1, opening = !opens;

  function draw(c: CanvasRenderingContext2D, { left, span, reach: full, centre }: Lay) {
    const reach = full * (1 - (1 - open) ** 3);
    c.clearRect(0, 0, width, height);
    const line = (strand: number) => {
      c.beginPath();
      for (let x = -16; x <= width + 16; x += 8) {
        const t = (x - left) / span;
        const fold = Math.sin(t * TAU * 1.64 - phase + strand * 1.85 + drift);
        const twist = Math.cos(t * TAU * 2.48 + phase * .7 + strand * .85);
        c.lineTo(x, centre(t) + reach * (strand * (fold + .42 * twist) + .16 * twist));
      }
      c.stroke();
    };
    // The body: a few broad, faint strokes along the same paths, which add up where the ribbon folds over itself.
    for (let i = -4; glow && i <= 4; i++) {
      c.lineWidth = reach * (.5 - .09 * Math.abs(i));
      c.globalAlpha = glow * (.05 - .008 * Math.abs(i));
      line(i / 4 * .8);
    }
    for (let i = -strands; i <= strands; i++) {
      const strand = i / strands;
      c.lineWidth = (i % 8 ? .8 : 1.4) * weight;
      c.globalAlpha = (.2 - .14 * Math.abs(strand)) * (1 + glow * .5);
      line(strand);
    }
    for (const s of sparks) {
      const x = (s.x + phase * s.speed) % 1 * width;
      const y = centre((x - left) / span) + reach * (s.y * 14 + .38 * Math.sin(x / span * 9 - phase));
      c.globalAlpha = .4 + .3 * Math.sin(phase * 3 + s.x * 200);
      c.beginPath(); c.arc(x, y, s.r * weight, 0, TAU); c.fill();
    }
  }

  function tick(now: number) {
    const elapsed = now - last;
    if (elapsed >= 32) {
      phase += Math.min(elapsed, 64) * .0005;
      drift += (target - drift) * .11;
      if (opening && open < 1) open = Math.min(1, open + Math.min(elapsed, 64) / 1600);
      draw(ctx!, at!);
      last = now;
    }
    frame = requestAnimationFrame(tick);
  }
  function update() {
    cancelAnimationFrame(frame);
    if (!visible || !at || document.hidden) return;
    if (reduced.matches) open = 1;
    draw(ctx!, at);
    if (reduced.matches) return;
    last = performance.now();
    frame = requestAnimationFrame(tick);
  }

  const fit = () => {
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    at = width && height ? lay(width, height) : null;
    const scale = Math.min(devicePixelRatio, 1.5);
    canvas.width = width * scale;
    canvas.height = height * scale;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    const gradient = ctx.createLinearGradient(0, 0, width, 0);
    colors.forEach((color, i) => gradient.addColorStop(i / (colors.length - 1), color));
    ctx.strokeStyle = ctx.fillStyle = gradient;
    ctx.globalCompositeOperation = "lighter";
    update();
  };
  const resize = new ResizeObserver(fit);
  for (const el of [canvas, ...watch]) resize.observe(el);
  onDensity(fit);
  pointer?.addEventListener("pointermove", e => { target = e.clientX / width * 2 - 1; });
  pointer?.addEventListener("pointerleave", () => { target = 0; });
  reduced.addEventListener("change", update);
  document.addEventListener("visibilitychange", update);
  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; update(); }).observe(canvas);
  if (opens) new IntersectionObserver(([entry], seen) => { if (entry.isIntersecting) { opening = true; seen.disconnect(); } }, { rootMargin: "0px 0px -12% 0px" }).observe(opens);
}

// Through the agents' marks: centred on the solid discs, whose row can be narrower than the canvas, and following their arc.
export function agentRibbon(canvas: HTMLCanvasElement) {
  const row = canvas.nextElementSibling as HTMLElement;
  const disc = row.querySelector("span")!;
  drawRibbon(canvas, {
    colors: ["#f56726", "#ffa756", "#ff946a", "#dc85e5", "#838aff", "#508aff", "#58e6ff"], watch: [row], pointer: row,
    lay(width, height) {
      const span = row.clientWidth;
      if (!span) return null;
      // The row reserves the height of the arc above and below the marks.
      const bend = parseFloat(getComputedStyle(row).paddingTop);
      canvas.style.top = bend + (disc.offsetHeight - height) / 2 + "px";
      return { left: (width - span) / 2, span, reach: Math.min(height * .2, 46), centre: t => height / 2 + bend * Math.cos(t * TAU) };
    },
  });
}

// Above the footer: one long wave from edge to edge in the colours the page gives it, passing behind the section's
// action as the agents' ribbon passes behind their marks.
export function closeRibbons() {
  for (const canvas of document.querySelectorAll<HTMLCanvasElement>("canvas[data-ribbon]")) {
    const section = canvas.closest<HTMLElement>("section")!, action = section.querySelector<HTMLElement>("[data-on-ribbon]")!;
    drawRibbon(canvas, {
      colors: canvas.dataset.ribbon!.split(" "), strands: 56, weight: 1.3, glow: 1, opens: action, watch: [action], pointer: section,
      lay(width) {
        // The action's middle, by its place in the layout: it rises into view, and its place must not follow that.
        let middle = action.offsetHeight / 2;
        for (let el: HTMLElement | null = action; el && el !== section; el = el.offsetParent as HTMLElement | null) middle += el.offsetTop;
        const bend = Math.min(Math.max(width * .035, 14), 52);
        return { left: 0, span: width, reach: Math.min(Math.max(width * .055, 44), 72), centre: t => middle - bend * Math.sin((t - .5) * TAU * .85) };
      },
    });
  }
}
