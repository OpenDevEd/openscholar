// The picture /publithons/ opens on: its figure, drawn with one dot for every DOI it counts. The dots stand in the
// shape of the number as it is written in the page (the canvas reads that element's own type and box), each in the
// colour of the organisation that registered it, scattered through the figure so that every organisation shows across
// the whole of it. They arrive in the order they were registered, a month at a time and then December's weeks, while a
// line under the figure says how far time has got. After that a light keeps crossing the figure, the dots lean away
// from the pointer, and an organisation's dots can be shown alone. Off screen and in a hidden tab it rests; under
// reduced motion it is one still frame.
const TAU = Math.PI * 2, FLY = 760;
// One period: the count registered in it for each organisation, in the page's fixed order, the University of
// Burundi's days in it as [where in the period the day begins, how long it lasts, its count], and its name.
type Period = { c: number[]; b: [number, number, number][]; label: string };
// `months` of the periods are months, the rest weeks. `ids` and `colors` are the organisations' and then Burundi's.
export type Dots = { months: number; ids: string[]; colors: string[]; periods: Period[]; whole: string };
type Parts = { figure: HTMLElement; when: HTMLElement; again: HTMLButtonElement };

// The same scatter on every visit.
function random(seed: number) { return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export async function drawDots(canvas: HTMLCanvasElement, data: Dots, { figure, when, again }: Parts) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const hero = canvas.parentElement!, reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const { months, periods, colors, ids } = data, weeks = periods.length - months, gold = colors.length - 1;
  // The months pass quickly and December's weeks slowly: each week is given as long as five months.
  const MONTH = 170, WEEK = 850, LENGTH = months * MONTH + weeks * WEEK;
  const timeOf = (k: number) => k <= months ? k * MONTH : months * MONTH + (k - months) * WEEK;
  // Every DOI in the order it was registered: whose it is, and when in the opening it arrives.
  const whose: number[] = [], arrives: number[] = [];
  periods.forEach((p, q) => {
    p.c.forEach((n, b) => { for (let i = 0; i < n; i++) { whose.push(b); arrives.push(timeOf(q + (i + .5) / n)); } });
    for (const [start, lasts, n] of p.b) for (let i = 0; i < n; i++) { whose.push(gold); arrives.push(timeOf(q + start + lasts * (i + .5) / n)); }
  });
  const N = whose.length, rand = random(4623);
  const seat = Array.from({ length: N }, (_, i) => i); for (let i = N - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [seat[i], seat[j]] = [seat[j], seat[i]]; }
  // Drawn an organisation at a time, Burundi's gold first so the others lie over it.
  const order = Array.from({ length: N }, (_, i) => i).sort((a, b) => (whose[b] === gold ? 1 : 0) - (whose[a] === gold ? 1 : 0) || whose[a] - whose[b]);
  const homeX = new Float32Array(N), homeY = new Float32Array(N), fromX = new Float32Array(N), fromY = new Float32Array(N), pushX = new Float32Array(N), pushY = new Float32Array(N), spark = Float32Array.from({ length: N }, () => rand() * TAU);
  const drift = Array.from({ length: N }, () => { const a = rand() * TAU, d = 70 + rand() * 230; return [Math.cos(a) * d, Math.sin(a) * d - 40]; });

  let width = 0, height = 0, radius = 0, laid = false, span = [0, 1];
  let clock = reduced.matches ? LENGTH + FLY : 0, playing = false, begun = reduced.matches, phase = 0, last = 0, frame = 0, visible = false, said = "";
  let only: number | null = null, held: number | null = null, mx = -1e4, my = -1e4;
  const ghost = document.createElement("canvas"), glow = document.createElement("canvas"), gctx = ghost.getContext("2d")!, bctx = glow.getContext("2d")!;
  const font = () => { const s = getComputedStyle(figure); return `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`; };
  await document.fonts.load(font(), figure.textContent ?? "").catch(() => {});

  // Where the dots stand: the figure is written into a hidden canvas at its own size, and seats are taken on a
  // honeycomb over it, as fine as gives exactly one seat for every DOI.
  function lay() {
    const box = canvas.getBoundingClientRect(), at = figure.getBoundingClientRect();
    width = box.width; height = box.height;
    if (!width || !at.width) return false;
    const text = figure.textContent!.trim(), mask = document.createElement("canvas"), m = mask.getContext("2d", { willReadFrequently: true })!;
    m.font = font(); const ink = m.measureText(text), w = Math.ceil(ink.actualBoundingBoxLeft + ink.actualBoundingBoxRight), h = Math.ceil(ink.actualBoundingBoxAscent + ink.actualBoundingBoxDescent);
    // The figure fills its box from side to side, whatever the font in use measures.
    const fit = at.width / w, W = Math.ceil(w * fit), H = Math.ceil(h * fit);
    mask.width = W; mask.height = H; m.scale(fit, fit); m.font = font(); m.fillStyle = "#000"; m.fillText(text, ink.actualBoundingBoxLeft, ink.actualBoundingBoxAscent);
    const alpha = m.getImageData(0, 0, W, H).data;
    const seats = (pitch: number) => { const found: [number, number, number][] = []; for (let row = 0, y = pitch / 2; y < H; row++, y += pitch * .866) for (let x = (row % 2 ? pitch : pitch / 2); x < W; x += pitch) { const a = alpha[(Math.floor(y) * W + Math.floor(x)) * 4 + 3]; if (a > 110) found.push([x, y, a]); } return found; };
    let fine = .6, coarse = 40;
    for (let n = 0; n < 40; n++) { const mid = (fine + coarse) / 2; if (seats(mid).length >= N) fine = mid; else coarse = mid; }
    // A few seats too many are left: the faintest, at the figure's edges, are given up.
    const found = seats(fine).sort((a, b) => b[2] - a[2]).slice(0, N);
    if (found.length < N) return false;
    found.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const ox = at.left - box.left, oy = at.top - box.top;
    for (let i = 0; i < N; i++) { const [x, y] = found[seat[i]]; homeX[i] = ox + x; homeY[i] = oy + y; fromX[i] = drift[i][0]; fromY[i] = drift[i][1]; }
    radius = fine * .35; span = [ox, ox + W];
    const scale = Math.min(devicePixelRatio, 2);
    for (const [el, k] of [[canvas, scale], [ghost, scale], [glow, scale / 5]] as const) { el.width = Math.ceil(width * k); el.height = Math.ceil(height * k); }
    ctx.setTransform(scale, 0, 0, scale, 0, 0); gctx.setTransform(scale, 0, 0, scale, 0, 0);
    // The figure's shape is there from the first frame, faintly, for the dots to fill.
    gctx.fillStyle = "#9fb0d8"; gctx.globalAlpha = .13; gctx.beginPath();
    for (let i = 0; i < N; i++) { gctx.moveTo(homeX[i] + radius * .8, homeY[i]); gctx.arc(homeX[i], homeY[i], radius * .8, 0, TAU); }
    gctx.fill();
    return laid = true;
  }

  function say() {
    const done = clock >= LENGTH, k = clock / MONTH <= months ? clock / MONTH : months + (clock - months * MONTH) / WEEK;
    const text = done ? data.whole : periods[Math.min(periods.length - 1, Math.floor(k))].label;
    if (text !== said) when.textContent = said = text;
    hero.classList.toggle("playing", !done);
  }

  function draw(c: CanvasRenderingContext2D) {
    c.globalCompositeOperation = "source-over"; c.globalAlpha = 1;
    c.clearRect(0, 0, width, height);
    c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(ghost, 0, 0); c.restore();
    const shown = held ?? only, settled = clock >= LENGTH + FLY;
    // The light that crosses the figure, and comes round again.
    const lit = span[0] + (span[1] - span[0]) * ((phase * .09) % 1.7 - .2), reach = (span[1] - span[0]) * .09;
    let ink = -1;
    for (const i of order) {
      const e = (clock - arrives[i]) / FLY;
      if (e <= 0) continue;
      const k = e >= 1 ? 1 : 1 - (1 - e) ** 3, b = whose[i];
      // Leaning away from the pointer, and coming back.
      let tx = 0, ty = 0;
      if (settled) { const dx = homeX[i] - mx, dy = homeY[i] - my, d2 = dx * dx + dy * dy; if (d2 < 5200) { const d = Math.sqrt(d2) || 1, f = (1 - d / 72) ** 2 * 20; tx = dx / d * f; ty = dy / d * f; } }
      pushX[i] += (tx - pushX[i]) * .18; pushY[i] += (ty - pushY[i]) * .18;
      const x = homeX[i] + fromX[i] * (1 - k) + pushX[i], y = homeY[i] + fromY[i] * (1 - k) + pushY[i];
      const near = Math.abs(x - y * .35 - lit) / reach, shine = near < 1 ? (1 - near) ** 2 : 0;
      let a = (b === gold ? .9 : 1) * Math.min(1, e * 3) * (.86 + .14 * Math.sin(phase * 2.4 + spark[i])) + shine * .5;
      if (shown !== null && b !== shown) a *= .1;
      if (b !== ink) { c.fillStyle = colors[ink = b]; }
      c.globalAlpha = Math.min(1, a);
      const r = radius * (b === gold ? 1 : 1.3) * (1 + (1 - k) * 1.1 + shine * .25);
      c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill();
    }
    // A soft bloom: the frame, small, laid back over itself.
    bctx.clearRect(0, 0, glow.width, glow.height); bctx.drawImage(canvas, 0, 0, glow.width, glow.height);
    c.globalCompositeOperation = "lighter"; c.globalAlpha = .55; c.drawImage(glow, 0, 0, width, height);
  }

  function tick(now: number) {
    const elapsed = now - last;
    if (elapsed >= 30) {
      const passed = Math.min(elapsed, 64);
      phase += passed * .001; if (playing) { clock += passed; if (clock >= LENGTH + FLY) playing = false; say(); }
      draw(ctx!); last = now;
    }
    frame = requestAnimationFrame(tick);
  }
  function update() {
    cancelAnimationFrame(frame);
    if (!visible || !laid || document.hidden) return;
    if (reduced.matches) { clock = LENGTH + FLY; playing = false; } else if (!begun) { begun = playing = true; }
    say(); draw(ctx!);
    if (reduced.matches) return;
    last = performance.now(); frame = requestAnimationFrame(tick);
  }

  new ResizeObserver(() => { if (lay()) update(); }).observe(figure);
  new ResizeObserver(() => { if (lay()) update(); }).observe(canvas);
  again.addEventListener("click", () => { clock = 0; playing = true; update(); });
  hero.addEventListener("pointermove", (e) => { const box = canvas.getBoundingClientRect(); mx = e.clientX - box.left; my = e.clientY - box.top; });
  hero.addEventListener("pointerleave", () => { mx = my = -1e4; });
  // An organisation alone: while its name in the key is under the pointer or has the keyboard, and for as long as the
  // page is following it down the timeline (the organisations' section marks the one it follows).
  for (const key of hero.querySelectorAll<HTMLElement>("[data-dots-org]")) {
    const b = ids.indexOf(key.dataset.dotsOrg!);
    key.addEventListener("pointerenter", () => { held = b; }); key.addEventListener("pointerleave", () => { held = null; });
    key.addEventListener("focusin", () => { held = b; }); key.addEventListener("focusout", () => { held = null; });
    if (key instanceof HTMLButtonElement) key.addEventListener("click", () => document.querySelector<HTMLButtonElement>(`[data-pick="${key.dataset.dotsOrg}"]`)?.click());
  }
  document.addEventListener("click", () => {
    const picked = document.querySelector<HTMLElement>('[data-pick][aria-pressed="true"]')?.dataset.pick ?? null;
    only = picked === null ? null : ids.indexOf(picked);
    for (const key of hero.querySelectorAll<HTMLButtonElement>("button[data-dots-org]")) key.setAttribute("aria-pressed", String(key.dataset.dotsOrg === picked));
  });
  reduced.addEventListener("change", update);
  document.addEventListener("visibilitychange", update);
  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; update(); }).observe(canvas);
}
