// Centre the wave on the solid discs. Their row can be narrower than the canvas.
const colors = ["#f56726", "#ffa756", "#ff946a", "#dc85e5", "#838aff", "#508aff", "#58e6ff"];
const TAU = Math.PI * 2;

export function drawRibbon(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const row = canvas.nextElementSibling as HTMLElement;
  const disc = row.querySelector("span")!;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const sparks = Array.from({ length: 150 }, () => ({
    x: Math.random(), y: (Math.random() - .5) ** 3, speed: Math.random() * .03 + .01, r: Math.random() * 1.2 + .4,
  }));
  let width = 0, height = 0, ribbonSpan = 0, ribbonLeft = 0, bend = 0;
  let phase = 0, last = 0, frame = 0, visible = false, drift = 0, target = 0;
  const centre = (t: number) => height / 2 + bend * Math.cos(t * TAU);

  function draw(c: CanvasRenderingContext2D) {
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
  }

  function tick(now: number) {
    const elapsed = now - last;
    if (elapsed >= 32) {
      phase += Math.min(elapsed, 64) * .0005;
      drift += (target - drift) * .11;
      draw(ctx!);
      last = now;
    }
    frame = requestAnimationFrame(tick);
  }
  function update() {
    cancelAnimationFrame(frame);
    if (!visible || !ribbonSpan || document.hidden) return;
    draw(ctx!);
    if (reduced.matches) return;
    last = performance.now();
    frame = requestAnimationFrame(tick);
  }

  const resize = new ResizeObserver(() => {
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    ribbonSpan = row.clientWidth;
    ribbonLeft = (width - ribbonSpan) / 2;
    // The row reserves the height of the arc above and below the marks.
    bend = parseFloat(getComputedStyle(row).paddingTop);
    canvas.style.top = bend + (disc.offsetHeight - height) / 2 + "px";
    const scale = Math.min(devicePixelRatio, 1.5);
    canvas.width = width * scale;
    canvas.height = height * scale;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    const gradient = ctx.createLinearGradient(0, 0, width, 0);
    colors.forEach((color, i) => gradient.addColorStop(i / (colors.length - 1), color));
    ctx.strokeStyle = ctx.fillStyle = gradient;
    ctx.globalCompositeOperation = "lighter";
    update();
  });
  resize.observe(canvas);
  resize.observe(row);
  row.addEventListener("pointermove", e => { target = e.clientX / width * 2 - 1; });
  row.addEventListener("pointerleave", () => { target = 0; });
  reduced.addEventListener("change", update);
  document.addEventListener("visibilitychange", update);
  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; update(); }).observe(canvas);
}
