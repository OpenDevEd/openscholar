// The picture /publithons/ opens on: its figure, drawn with one dot for every DOI it counts. On a wide screen the dots
// stand in the shape of the number as it is written in the page (the type's own box and face are read); on a narrow
// one, where that would make them too small to see, the number stays type and the dots fill a field under it. Each is
// in the colour of the organisation that registered it, scattered so that every organisation shows across the whole.
// They arrive in the order they were registered: a beat for every period and longer for a fuller one, so the sparse
// months pass quickly. After that a light keeps crossing the dots, they lean away from the pointer, and an
// organisation's can be shown alone.
//
// This side reads the page: where every dot stands, what is pointed at, and whether the figure is on screen. The
// drawing is doi-figure.ts, in a worker, so that nothing the page is busy with ever stops a dot in the air; a browser
// that cannot draw there draws here, and one that cannot draw it at all is left the figure as type. Under reduced
// motion the opening is one still frame and an organisation is shown alone at once.
import { figure as draws, type Cut, type Dots as Drawn, type Figure } from "./doi-figure";
import { following } from "./doi-follow";
import { onDensity } from "./density";
import { BUDGET, FLY, SIDE, random } from "./dots-flight";

const TAU = Math.PI * 2, BLEED = 64;
// One period: the count registered in it for each organisation, in the page's fixed order, the University of
// Burundi's days in it as [where in the period the day begins, how long it lasts, its count].
type Period = { c: number[]; b: [number, number, number][] };
// `ids` and `colors` are the organisations' and then Burundi's. `cols` by `rows` is the field on a narrow screen.
export type Dots = { ids: string[]; colors: string[]; periods: Period[]; cols: number; rows: number };
type Parts = { figure: HTMLElement; field: HTMLElement; keys: HTMLElement };

// Whoever draws the figure, asked by the name of one of its functions: the worker where it can, else this page. Null
// where neither can.
type Ask = <K extends keyof Figure>(name: K, ...rest: Parameters<Figure[K]>) => void;
function drawer(ready: () => void, lost: () => void): Promise<{ ask: Ask; away: boolean } | null> {
  const here = () => { const it = draws(ready, lost); return it && { ask: ((name, ...rest) => (it[name] as (...rest: unknown[]) => void)(...rest)) as Ask, away: false }; };
  return new Promise((done) => {
    if (typeof Worker === "undefined" || !("transferControlToOffscreen" in HTMLCanvasElement.prototype)) return done(here());
    let worker: Worker;
    try { worker = new Worker(new URL("./doi-figure.worker.ts", import.meta.url), { type: "module" }); } catch { return done(here()); }
    let able = false;
    const instead = () => { worker.terminate(); if (able) lost(); else done(here()); };
    worker.onerror = instead;
    worker.onmessage = ({ data }: MessageEvent<string>) => {
      if (data === "ready") ready(); else if (data === "lost") { worker.terminate(); lost(); } else if (data === "unable") instead();
      else { able = true; done({ away: true, ask: ((name, ...rest) => worker.postMessage([name, ...rest], rest.filter((it) => it instanceof OffscreenCanvas) as Transferable[])) as Ask }); }
    };
  });
}

export async function drawDots(data: Dots, { figure, field, keys }: Parts) {
  const canvas = field.querySelector("canvas"), hero = field.closest<HTMLElement>("section")!, reduced = matchMedia("(prefers-reduced-motion: reduce)");
  if (!canvas) return;
  // The figure as type: for as long as the dots cannot be laid out, or for good once nothing can draw them, and then
  // the room kept for them goes too.
  let over = false, drawn = false;
  const plain = () => { field.classList.remove("on"); hero.classList.add("plain"); };
  const lost = () => { over = field.hidden = true; plain(); };
  const font = () => { const s = getComputedStyle(figure); return `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`; };
  const [drawing] = await Promise.all([drawer(() => { drawn = true; if (!over) field.classList.add("on"); }, lost), document.fonts.load(font(), figure.textContent ?? "").catch(() => {})]);
  if (!drawing || over) return lost();
  const { ask, away } = drawing, { periods, colors, ids } = data, mass = colors.length - 1;

  // Every DOI in the order it was registered: whose it is, and when in the opening it sets off. A period lasts a beat
  // and a little more for each DOI in it, up to a ceiling, and its DOIs set off evenly through it.
  const whose: number[] = [], arrives: number[] = [];
  let LENGTH = 0;
  for (const p of periods) {
    const here: [number, number][] = [];
    p.c.forEach((n, b) => { for (let i = 0; i < n; i++) here.push([(i + .5) / n, b]); });
    for (const [start, lasts, n] of p.b) for (let i = 0; i < n; i++) here.push([start + lasts * (i + .5) / n, mass]);
    here.sort((a, b) => a[0] - b[0]);
    const lasts = Math.min(1300, 55 + here.length * 1.5);
    here.forEach(([, b], i) => { whose.push(b); arrives.push(LENGTH + lasts * (i + .5) / here.length); });
    LENGTH += lasts;
  }
  const N = whose.length, rand = random(N);
  const seat = Array.from({ length: N }, (_, i) => i); for (let i = N - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [seat[i], seat[j]] = [seat[j], seat[i]]; }
  const from = new Float32Array(N * 2);
  for (let i = 0; i < N; i++) { const a = rand() * TAU, d = 70 + rand() * 230; from[i * 2] = Math.cos(a) * d; from[i * 2 + 1] = Math.sin(a) * d - 40; }
  const dots: Drawn = { colors, ground: hexOf(getComputedStyle(hero).backgroundColor), whose: new Float32Array(whose), arrives: new Float32Array(arrives), from, ends: LENGTH + FLY };

  // The seats in the figure's own shape: it is written into a hidden canvas at its size, and seats are taken on a
  // honeycomb over it, as fine as gives one seat for every DOI. Returns the seats, the pitch and how far the ink goes.
  function glyph(at: DOMRect) {
    const text = figure.textContent!.trim(), mask = document.createElement("canvas"), m = mask.getContext("2d", { willReadFrequently: true })!;
    m.font = font(); const ink = m.measureText(text), w = ink.actualBoundingBoxLeft + ink.actualBoundingBoxRight, h = ink.actualBoundingBoxAscent + ink.actualBoundingBoxDescent;
    if (!(w > 0)) return null;
    // The figure fills its box from side to side, whatever the face in use measures.
    const fit = at.width / w, W = Math.ceil(at.width), H = Math.ceil(h * fit);
    if (!(W >= 1 && H >= 1 && W <= SIDE && H <= SIDE)) return null;
    mask.width = W; mask.height = H; m.scale(fit, fit); m.font = font(); m.fillStyle = "#000"; m.fillText(text, ink.actualBoundingBoxLeft, ink.actualBoundingBoxAscent);
    const alpha = m.getImageData(0, 0, W, H).data;
    let area = 0; for (let k = 3; k < alpha.length; k += 4) if (alpha[k] > 110) area++;
    const count = (pitch: number) => { let n = 0; for (let row = 0, y = pitch / 2; y < H; row++, y += pitch * .866) for (let x = row % 2 ? pitch : pitch / 2; x < W; x += pitch) if (alpha[(Math.floor(y) * W + Math.floor(x)) * 4 + 3] > 110) n++; return n; };
    // The ink's area says nearly how far apart the seats are; the search only settles it.
    const guess = Math.sqrt(area / (N * .866)); let fine = guess * .94, coarse = guess * 1.06;
    while (count(fine) < N && fine > .5) fine *= .94;
    for (let n = 0; n < 14; n++) { const mid = (fine + coarse) / 2; if (count(mid) >= N) fine = mid; else coarse = mid; }
    const found: [number, number, number][] = [];
    for (let row = 0, y = fine / 2; y < H; row++, y += fine * .866) for (let x = row % 2 ? fine : fine / 2; x < W; x += fine) { const a = alpha[(Math.floor(y) * W + Math.floor(x)) * 4 + 3]; if (a > 110) found.push([x, y, a]); }
    if (found.length < N) return null;
    // A few seats too many are left: the faintest, at the figure's edges, are given up.
    return { seats: found.sort((a, b) => b[2] - a[2]).slice(0, N), pitch: fine, reach: Math.max(at.height, H) };
  }
  // The seats in a field: the same honeycomb, a row for every `cols` of them, edge to edge.
  function rows(at: DOMRect) {
    const pitch = at.width / (data.cols + .14), r = pitch * .32, seats: [number, number, number][] = [];
    for (let i = 0; i < N; i++) { const row = Math.floor(i / data.cols); seats.push([r + (i % data.cols) * pitch + (row % 2 ? pitch / 2 : 0), r + row * pitch * .866, 0]); }
    return { seats, pitch, reach: at.height };
  }

  // Where the dots stand, and the picture cut to fit, on whole pixels of the screen so that nothing is drawn soft.
  // Where the dots write the figure the picture is as wide as the window, with room above and below for the ones on
  // their way. Where they fill a field the picture is the field and no more, so a dot on its way is never drawn over
  // the type above it, and no glow runs past the bar's edges.
  let laid = "", cutWide = 0, cutAs = "", recut = 0, begun = false;
  function lay() {
    if (over) return;
    const at = field.getBoundingClientRect(), ratio = devicePixelRatio || 1;
    if (!at.width || !figure.getBoundingClientRect().width) return;
    // The field lies over the figure where the dots write it, and under it where they don't.
    const written = getComputedStyle(field).position === "absolute", was = laid;
    laid = `${written} ${at.width} ${at.height} ${ratio} ${document.documentElement.clientWidth}`;
    if (laid === was) return;
    const set = written ? glyph(at) : rows(at);
    const snap = (v: number) => Math.round(v * ratio) / ratio, middle = at.left + at.width / 2, room = written ? BLEED : 0;
    const left = snap(written ? Math.max(0, middle - 720) : at.left), top = snap(at.top + scrollY - room) - scrollY;
    const width = snap(written ? Math.min(document.documentElement.clientWidth, middle + 720) - left : at.width), height = set ? snap(set.reach + room * 2) : 0;
    if (!set || !(width >= 1 && height >= 1)) { laid = ""; return plain(); }
    const scale = Math.min(ratio, 3, Math.sqrt(BUDGET / (width * height)), SIDE / width, SIDE / height), radius = set.pitch * .32, size = (b: number) => radius * (b === mass ? 1 : 1.3);
    Object.assign(canvas!.style, { left: `${left - at.left}px`, top: `${top - at.top}px`, width: `${width}px`, height: `${height}px`, transformOrigin: `${at.left - left}px ${at.top - top}px`, transform: "" });
    cutWide = at.width; cutAs = String(written);
    const ox = at.left - left, oy = at.top - top, home = new Float32Array(N * 2);
    set.seats.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    for (let i = 0; i < N; i++) { const [x, y] = set.seats[seat[i]]; home[i * 2] = ox + x; home[i * 2 + 1] = oy + y; }
    // The ink runs from one edge of its box to the other, whichever dots stand at the ends and whatever their size:
    // the seats are spread by the hair that takes. A field is filled from top to bottom the same way.
    const spread = (axis: 0 | 1, from: number, long: number) => {
      for (let pass = 0; pass < 2; pass++) {
        let a = 0, b = 0;
        for (let i = 1; i < N; i++) { const v = home[i * 2 + axis], r = size(whose[i]); if (v - r < home[a * 2 + axis] - size(whose[a])) a = i; if (v + r > home[b * 2 + axis] + size(whose[b])) b = i; }
        const first = size(whose[a]), lo = home[a * 2 + axis], by = (long - first - size(whose[b])) / (home[b * 2 + axis] - lo);
        if (!(by > .9 && by < 1.1)) return;
        for (let i = 0; i < N; i++) home[i * 2 + axis] = from + first + (home[i * 2 + axis] - lo) * by;
      }
    };
    spread(0, ox, at.width); if (!written) spread(1, oy, at.height);
    hero.classList.remove("plain"); if (drawn) field.classList.add("on");
    const cut: Cut = { width, height, scale, radius, home, span: [ox, ox + at.width] };
    if (!begun) { begun = true; try { ask("calm", reduced.matches); ask("start", away ? canvas!.transferControlToOffscreen() : canvas!, dots); } catch { return lost(); } }
    ask("lay", cut);
  }

  // While the window is being dragged the picture is only stretched to the figure, about its own corner, which costs
  // nothing; it is cut again once its size has been the same for 120ms. The first cut, and the change between the
  // figure written in dots and the field under it, are made at once.
  const resize = new ResizeObserver(() => {
    clearTimeout(recut);
    const wide = field.getBoundingClientRect().width;
    if (!laid || !cutWide || !wide || String(getComputedStyle(field).position === "absolute") !== cutAs) return lay();
    if (wide === cutWide) { canvas.style.transform = ""; return lay(); }
    canvas.style.transform = `scale(${wide / cutWide})`;
    recut = window.setTimeout(lay, 120);
  });
  resize.observe(field); resize.observe(figure);
  onDensity(lay);
  // A mouse or a pen: a finger on its way down the page would only knock the dots about.
  hero.addEventListener("pointermove", (e) => { if (e.pointerType === "touch") return; const box = canvas.getBoundingClientRect(); ask("point", e.clientX - box.left, e.clientY - box.top); });
  hero.addEventListener("pointerleave", () => ask("point", -1e4, -1e4));
  // An organisation alone: while its name in the key is under the pointer or has the keyboard, and for as long as the
  // page is following it (scripts/doi-follow.ts). Between two names the last one stays, so crossing the key is calm.
  const which = (id: string | null) => { const b = id === null ? -1 : ids.indexOf(id); return b < 0 ? null : b; };
  let only = which(following()), held: number | null = null;
  const hold = (b: number | null) => { held = b; ask("show", held ?? only); };
  for (const key of keys.querySelectorAll<HTMLElement>("[data-dots-org]")) {
    const b = ids.indexOf(key.dataset.dotsOrg!);
    key.addEventListener("pointerenter", (e) => { if (e.pointerType !== "touch") hold(b); });
    key.addEventListener("focus", () => { if (key.matches(":focus-visible")) hold(b); });
    key.addEventListener("blur", () => hold(null));
  }
  keys.addEventListener("pointerleave", () => hold(null));
  document.addEventListener("doi:follow", (event) => { only = which((event as CustomEvent<{ id: string | null }>).detail.id); hold(held); });
  hold(null);
  reduced.addEventListener("change", () => ask("calm", reduced.matches));
  document.addEventListener("visibilitychange", () => ask("hide", document.hidden)); if (document.hidden) ask("hide", true);
  new IntersectionObserver(([entry]) => ask("see", entry.isIntersecting)).observe(field);
}

// A computed colour, rgb(r, g, b), as #rrggbb.
function hexOf(colour: string) { return "#" + (colour.match(/[\d.]+/g) ?? ["7", "11", "26"]).slice(0, 3).map((v) => Math.round(+v).toString(16).padStart(2, "0")).join(""); }
