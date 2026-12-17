// The picture /publithons/ opens on: its figure, drawn with one dot for every DOI it counts. The dots stand in the
// shape of the number as it is written in the page (the canvas reads that element's own type and box), each in the
// colour of the organisation that registered it, scattered through the figure so that every organisation shows across
// the whole of it. They arrive in the order they were registered, a month at a time and then December's weeks, while a
// line under the figure says how far time has got. After that a light keeps crossing the figure, the dots lean away
// from the pointer, and an organisation's dots can be shown alone. A frame costs little: the dots at rest are one
// picture, painted once, and nothing is drawn at all while nothing moves. Off screen and in a hidden tab it rests;
// under reduced motion it is one still frame.
const TAU = Math.PI * 2, FLY = 760;
// One period: the count registered in it for each organisation, in the page's fixed order, the University of
// Burundi's days in it as [where in the period the day begins, how long it lasts, its count], and its name.
type Period = { c: number[]; b: [number, number, number][]; label: string };
// `months` of the periods are months, the rest weeks. `ids` and `colors` are the organisations' and then Burundi's.
export type Dots = { months: number; ids: string[]; colors: string[]; periods: Period[]; whole: string };
type Parts = { figure: HTMLElement; when: HTMLElement };

// The same scatter on every visit.
function random(seed: number) { return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export async function drawDots(canvas: HTMLCanvasElement, data: Dots, { figure, when }: Parts) {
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
  const homeX = new Float32Array(N), homeY = new Float32Array(N), fromX = new Float32Array(N), fromY = new Float32Array(N), pushX = new Float32Array(N), pushY = new Float32Array(N);
  const drift = Array.from({ length: N }, () => { const a = rand() * TAU, d = 70 + rand() * 230; return [Math.cos(a) * d, Math.sin(a) * d - 40]; });

  let width = 0, height = 0, scale = 1, radius = 0, laid = false, span = [0, 1];
  let clock = reduced.matches ? LENGTH + FLY : 0, playing = false, begun = reduced.matches, phase = 0, last = 0, frame = 0, visible = false, said = "", stale = true;
  let only: number | null = null, held: number | null = null, shown: number | null = null, mx = -1e4, my = -1e4;
  // Dots that have arrived are painted once onto `still`, which is all a frame has to draw: only the dots in flight,
  // the ones leaning from the pointer and the passing light are drawn fresh.
  const still = document.createElement("canvas"), sctx = still.getContext("2d")!, halo = colors.map(() => document.createElement("canvas"));
  const chrono = Array.from({ length: N }, (_, i) => i).sort((a, b) => arrives[a] - arrives[b]);
  let next = 0, flying: number[] = [], leaning: number[] = [];
  const font = () => { const s = getComputedStyle(figure); return `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`; };
  await document.fonts.load(font(), figure.textContent ?? "").catch(() => {});
  const strength = (b: number) => (shown !== null && b !== shown ? .1 : b === gold ? .9 : 1), size = (b: number) => radius * (b === gold ? 1 : 1.3);

  // Where the dots stand: the figure is written into a hidden canvas at its own size, and seats are taken on a
  // honeycomb over it, as fine as gives exactly one seat for every DOI.
  function lay() {
    const box = canvas.getBoundingClientRect(), at = figure.getBoundingClientRect();
    if (!box.width || !at.width || (laid && box.width === width && box.height === height)) return laid;
    width = box.width; height = box.height;
    const text = figure.textContent!.trim(), mask = document.createElement("canvas"), m = mask.getContext("2d", { willReadFrequently: true })!;
    m.font = font(); const ink = m.measureText(text), w = Math.ceil(ink.actualBoundingBoxLeft + ink.actualBoundingBoxRight), h = Math.ceil(ink.actualBoundingBoxAscent + ink.actualBoundingBoxDescent);
    // The figure fills its box from side to side, whatever the font in use measures.
    const fit = at.width / w, W = Math.ceil(w * fit), H = Math.ceil(h * fit);
    mask.width = W; mask.height = H; m.scale(fit, fit); m.font = font(); m.fillStyle = "#000"; m.fillText(text, ink.actualBoundingBoxLeft, ink.actualBoundingBoxAscent);
    const alpha = m.getImageData(0, 0, W, H).data;
    const seats = (pitch: number) => { const found: [number, number, number][] = []; for (let row = 0, y = pitch / 2; y < H; row++, y += pitch * .866) for (let x = (row % 2 ? pitch : pitch / 2); x < W; x += pitch) { const a = alpha[(Math.floor(y) * W + Math.floor(x)) * 4 + 3]; if (a > 110) found.push([x, y, a]); } return found; };
    let fine = .6, coarse = 40;
    for (let n = 0; n < 30; n++) { const mid = (fine + coarse) / 2; if (seats(mid).length >= N) fine = mid; else coarse = mid; }
    // A few seats too many are left: the faintest, at the figure's edges, are given up.
    const found = seats(fine).sort((a, b) => b[2] - a[2]).slice(0, N);
    if (found.length < N) return false;
    found.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const ox = at.left - box.left, oy = at.top - box.top;
    for (let i = 0; i < N; i++) { const [x, y] = found[seat[i]]; homeX[i] = ox + x; homeY[i] = oy + y; fromX[i] = drift[i][0]; fromY[i] = drift[i][1]; }
    radius = fine * .32; span = [ox, ox + W];
    scale = Math.min(devicePixelRatio, 1.5);
    for (const el of [canvas, still]) { el.width = Math.ceil(width * scale); el.height = Math.ceil(height * scale); }
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    // Each colour's glow, drawn once: a dot lays it under itself when it arrives.
    halo.forEach((el, b) => { const k = Math.ceil(radius * 7 * scale); el.width = el.height = k; const g = el.getContext("2d")!, soft = g.createRadialGradient(k / 2, k / 2, 0, k / 2, k / 2, k / 2); soft.addColorStop(0, colors[b] + "66"); soft.addColorStop(.4, colors[b] + "22"); soft.addColorStop(1, colors[b] + "00"); g.fillStyle = soft; g.fillRect(0, 0, k, k); });
    laid = true; repaint();
    return true;
  }

  // One dot at rest, onto `still`.
  function land(i: number) {
    const b = whose[i], a = strength(b), k = radius * 7;
    sctx.globalCompositeOperation = "lighter"; sctx.globalAlpha = a; sctx.drawImage(halo[b], homeX[i] - k / 2, homeY[i] - k / 2, k, k);
    sctx.globalCompositeOperation = "source-over"; sctx.fillStyle = colors[b]; sctx.beginPath(); sctx.arc(homeX[i], homeY[i], size(b), 0, TAU); sctx.fill();
  }
  // `still` from nothing: the figure's shape, faintly, for the dots to fill, then every dot that has arrived (gold
  // first, so the others lie over it). The dots still on their way are found again.
  function repaint() {
    sctx.setTransform(scale, 0, 0, scale, 0, 0); sctx.clearRect(0, 0, width, height);
    sctx.globalCompositeOperation = "source-over"; sctx.fillStyle = "#9fb0d8"; sctx.globalAlpha = .13; sctx.beginPath();
    for (let i = 0; i < N; i++) { sctx.moveTo(homeX[i] + radius * .8, homeY[i]); sctx.arc(homeX[i], homeY[i], radius * .8, 0, TAU); }
    sctx.fill();
    flying = []; next = 0;
    while (next < N && arrives[chrono[next]] <= clock) { const i = chrono[next++]; if (clock - arrives[i] < FLY) flying.push(i); }
    for (const i of order) if (clock - arrives[i] >= FLY) land(i);
    stale = true;
  }

  function say() {
    const done = clock >= LENGTH, k = clock / MONTH <= months ? clock / MONTH : months + (clock - months * MONTH) / WEEK;
    const text = done ? data.whole : periods[Math.min(periods.length - 1, Math.floor(k))].label;
    if (text !== said) when.textContent = said = text;
  }

  // Dots of one colour and one brightness are filled together: `groups` gathers them for a frame.
  const LEVELS = 5, groups: number[][] = Array.from({ length: colors.length * LEVELS }, () => []);
  const gather = (b: number, a: number, x: number, y: number, r: number) => { if (a > .03) groups[b * LEVELS + Math.min(LEVELS - 1, Math.floor(a * LEVELS))].push(x, y, r); };
  function fill(c: CanvasRenderingContext2D) {
    c.globalCompositeOperation = "source-over";
    groups.forEach((dots, g) => {
      if (!dots.length) return;
      c.fillStyle = colors[Math.floor(g / LEVELS)]; c.globalAlpha = (g % LEVELS + 1) / LEVELS; c.beginPath();
      for (let n = 0; n < dots.length; n += 3) { c.moveTo(dots[n] + dots[n + 2], dots[n + 1]); c.arc(dots[n], dots[n + 1], dots[n + 2], 0, TAU); }
      c.fill(); dots.length = 0;
    });
  }

  function draw(c: CanvasRenderingContext2D) {
    const want = held ?? only; if (want !== shown) { shown = want; repaint(); }
    // Dots whose moment has come take off; those that have landed join the still picture.
    while (next < N && arrives[chrono[next]] <= clock) flying.push(chrono[next++]);
    flying = flying.filter((i) => { if (clock - arrives[i] < FLY) return true; land(i); stale = true; return false; });
    // Dots near the pointer lean away from it, and come back when it has gone.
    const near: number[] = [];
    if (mx > -1e3) for (let i = 0; i < N; i++) { const dx = homeX[i] - mx, dy = homeY[i] - my; if (dx * dx + dy * dy < 5200 && clock - arrives[i] >= FLY) near.push(i); }
    const moving = [...new Set([...leaning, ...near])]; leaning = [];
    for (const i of moving) {
      const dx = homeX[i] - mx, dy = homeY[i] - my, d = Math.sqrt(dx * dx + dy * dy) || 1, f = d < 72 ? (1 - d / 72) ** 2 * 20 : 0;
      pushX[i] += (dx / d * f - pushX[i]) * .2; pushY[i] += (dy / d * f - pushY[i]) * .2;
      if (Math.abs(pushX[i]) + Math.abs(pushY[i]) > .08) leaning.push(i); else pushX[i] = pushY[i] = 0;
    }
    // The light that crosses the figure, and comes round again.
    const lit = span[0] + (span[1] - span[0]) * ((phase * .09) % 1.7 - .2), reach = (span[1] - span[0]) * .08, passing = clock >= LENGTH + FLY && lit > span[0] - reach && lit < span[1] + reach;
    if (!stale && !flying.length && !leaning.length && !passing) return;
    stale = flying.length > 0 || leaning.length > 0 || passing;

    c.globalCompositeOperation = "source-over"; c.globalAlpha = 1;
    c.clearRect(0, 0, width, height);
    c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(still, 0, 0); c.restore();
    if (passing) {
      c.globalCompositeOperation = "lighter"; c.globalAlpha = .13;
      for (let n = 0; n < 4; n++) { const half = reach * (1 - n / 4), x = Math.max(0, lit - half), w = Math.min(width, lit + half) - x; if (w > 0) c.drawImage(still, x * scale, 0, w * scale, still.height, x, 0, w, height); }
    }
    for (const i of leaning) c.clearRect(homeX[i] - radius * 1.4, homeY[i] - radius * 1.4, radius * 2.8, radius * 2.8);
    for (const i of leaning) gather(whose[i], strength(whose[i]), homeX[i] + pushX[i], homeY[i] + pushY[i], size(whose[i]));
    for (const i of flying) {
      const e = (clock - arrives[i]) / FLY, k = 1 - (1 - e) ** 3, b = whose[i];
      gather(b, strength(b) * Math.min(1, e * 3), homeX[i] + fromX[i] * (1 - k), homeY[i] + fromY[i] * (1 - k), size(b) * (1 + (1 - k) * 1.1));
    }
    fill(c);
  }

  function tick(now: number) {
    const elapsed = now - last;
    // The opening runs at the screen's own pace; after it, half that is plenty.
    if (elapsed >= (playing ? 12 : 30)) {
      const passed = Math.min(elapsed, 64);
      phase += passed * .001; if (playing) { clock += passed; if (clock >= LENGTH + FLY) playing = false; say(); }
      draw(ctx!); last = now;
    }
    frame = requestAnimationFrame(tick);
  }
  function update() {
    cancelAnimationFrame(frame);
    if (!visible || !laid || document.hidden) return;
    if (reduced.matches) { if (clock < LENGTH + FLY) { clock = LENGTH + FLY; repaint(); } playing = false; } else if (!begun) { begun = playing = true; }
    say(); stale = true; draw(ctx!);
    if (reduced.matches) return;
    last = performance.now(); frame = requestAnimationFrame(tick);
  }

  const resize = new ResizeObserver(() => { const was = width; if (lay() && width !== was) update(); });
  resize.observe(figure); resize.observe(canvas);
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
