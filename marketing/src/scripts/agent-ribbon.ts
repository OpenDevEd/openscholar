// Centre the wave on the solid discs. Their row can be narrower than the canvas.
import { runCanvas } from "./canvas-loop";
const colors = ["#f56726", "#ffa756", "#ff946a", "#dc85e5", "#838aff", "#508aff", "#58e6ff"];
const TAU = Math.PI * 2;

export function drawRibbon(canvas: HTMLCanvasElement) {
  const row = canvas.nextElementSibling as HTMLElement;
  const disc = row.querySelector("span")!;
  const sparks = Array.from({ length: 150 }, () => ({
    x: Math.random(), y: (Math.random() - .5) ** 3, speed: Math.random() * .03 + .01, r: Math.random() * 1.2 + .4,
  }));
  let ribbonSpan = 0, ribbonLeft = 0, bend = 0;

  runCanvas(canvas, {
    watch: [row], pointer: row,
    size(ctx, { width, height }) {
      ribbonSpan = row.clientWidth;
      ribbonLeft = (width - ribbonSpan) / 2;
      // The row reserves the height of the arc above and below the marks.
      bend = parseFloat(getComputedStyle(row).paddingTop);
      canvas.style.top = bend + (disc.offsetHeight - height) / 2 + "px";
      const gradient = ctx.createLinearGradient(0, 0, width, 0);
      colors.forEach((color, i) => gradient.addColorStop(i / (colors.length - 1), color));
      ctx.strokeStyle = ctx.fillStyle = gradient;
      ctx.globalCompositeOperation = "lighter";
      return ribbonSpan > 0;
    },
    draw(c, { width, height, phase, drift }) {
      const centre = (t: number) => height / 2 + bend * Math.cos(t * TAU);
      c.clearRect(0, 0, width, height);
      const amplitude = Math.min(height * .2, 46);
      for (let i = -24; i <= 24; i++) {
        const strand = i / 24;
        c.lineWidth = i % 8 ? .8 : 1.4;
        c.globalAlpha = .2 - .14 * Math.abs(strand);
        c.beginPath();
        for (let x = -16; x <= width + 16; x += 8) {
          const t = (x - ribbonLeft) / ribbonSpan;
          const fold = Math.sin(t * TAU * 1.64 - phase + strand * 1.85 + drift);
          const twist = Math.cos(t * TAU * 2.48 + phase * .7 + strand * .85);
          c.lineTo(x, centre(t) + amplitude * (strand * (fold + .42 * twist) + .16 * twist));
        }
        c.stroke();
      }
      for (const s of sparks) {
        const x = (s.x + phase * s.speed) % 1 * width;
        const y = centre((x - ribbonLeft) / ribbonSpan) + amplitude * (s.y * 14 + .38 * Math.sin(x / ribbonSpan * 9 - phase));
        c.globalAlpha = .4 + .3 * Math.sin(phase * 3 + s.x * 200);
        c.beginPath(); c.arc(x, y, s.r, 0, TAU); c.fill();
      }
    },
  });
}
