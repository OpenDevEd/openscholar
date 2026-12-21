// The picture /publithons/ opens on: its figure, drawn with one dot for every DOI it counts. On a wide screen the dots
// stand in the shape of the number as it is written in the page (the type's own box and face are read); on a narrow
// one, where that would make them too small to see, the number stays type and the dots fill a field under it. Each is
// in the colour of the organisation that registered it, scattered so that every organisation shows across the whole.
// They arrive in the order they were registered while a line under the figure says how far time has got: a beat for
// every period and longer for a fuller one, so the sparse months pass quickly. After that a light keeps crossing the
// dots, they lean away from the pointer, and an organisation's can be shown alone.
//
// Three pictures lie over each other, so that nothing is ever painted twice. The University of Burundi's dots at rest
// are one, every other organisation's another: a dot is painted onto its picture once, when it lands, and showing an
// organisation alone only fades those two. The third holds what moves (dots in flight, dots leaning, the light, and a
// small organisation's dots while it is shown alone) and is the only one redrawn, and only in a frame where something
// changed: at rest nothing runs at all. The graphics card is only ever asked to copy pictures (`plate`, dots-flight.ts):
// the resting two are painted by the processor, a batch of dots at a time (LAND), and onto the third everything is
// stamped, not drawn. On a machine that still cannot keep the opening's pace, the picture of what moves is cut coarser
// until the opening is over (`trim`). Off screen and in a hidden tab nothing is drawn, but the opening's time runs on, so
// whoever comes back finds it as far on as it would have been. Under reduced motion the opening is one still frame
// and an organisation is shown alone at once. A browser that cannot cut the pictures is left the figure as type.
// FADE is a little longer than the pictures' own fade (DoiHero.astro), so what is drawn over them never leaves early.
import { BUDGET, FLY, GROWS, LAND, SIDE, coarser, pace, plate, random, stamps } from "./dots-flight";

const TAU = Math.PI * 2, FADE = 200, BLEED = 64, REACH = 72, DIM = .1;
// One period: the count registered in it for each organisation, in the page's fixed order, the University of
// Burundi's days in it as [where in the period the day begins, how long it lasts, its count].
type Period = { c: number[]; b: [number, number, number][] };
// `ids` and `colors` are the organisations' and then Burundi's. `cols` by `rows` is the field on a narrow screen.
export type Dots = { ids: string[]; colors: string[]; periods: Period[]; cols: number; rows: number };
type Parts = { figure: HTMLElement; field: HTMLElement; keys: HTMLElement };

export async function drawDots(data: Dots, { figure, field, keys }: Parts) {
  const layers = [...field.querySelectorAll("canvas")], pens = layers.map((el, n) => el.getContext("2d", { willReadFrequently: n < 2 }));
  if (layers.length < 3 || pens.some((pen) => !pen)) return;
  const [massEl, restEl, liveEl] = layers, [massPen, restPen, live] = pens as CanvasRenderingContext2D[];
  const hero = field.closest<HTMLElement>("section")!, reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const { periods, colors, ids } = data, mass = colors.length - 1, tints = [...colors, "#fff"], white = colors.length;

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
  const N = whose.length, END = LENGTH + FLY, rand = random(N);
  const mine: number[][] = colors.map(() => []); whose.forEach((b, i) => mine[b].push(i));
  const seat = Array.from({ length: N }, (_, i) => i); for (let i = N - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [seat[i], seat[j]] = [seat[j], seat[i]]; }
  const homeX = new Float32Array(N), homeY = new Float32Array(N), fromX = new Float32Array(N), fromY = new Float32Array(N), pushX = new Float32Array(N), pushY = new Float32Array(N), leans = new Uint8Array(N);
  for (let i = 0; i < N; i++) { const a = rand() * TAU, d = 70 + rand() * 230; fromX[i] = Math.cos(a) * d; fromY[i] = Math.sin(a) * d - 40; }
  // The dots from left to right, for the light.
  const across = new Int32Array(N);

  let laid = "", width = 0, height = 0, scale = 1, radius = 0, span = [0, 1], cutWide = 0, cutAs = "", recut = 0;
  // The opening's clock; dots before `landed` are at rest, those from there to `next` are in flight.
  let clock = reduced.matches ? END : 0, playing = false, begun = reduced.matches, landed = 0, next = 0;
  let frame = 0, last = 0, timer = 0, visible = false, stale = true, lightFrom = 0, lightAt = 0, hiddenAt = 0, landAt = 0;
  // The stamps dots in flight are drawn with, and whether they could be cut. `px` and `py` are the pixels of the
  // picture of what moves to one of the page's, `rx` and `ry` the resting pictures'.
  const flying = stamps(tints); let stamped = false, px = 1, py = 1, rx = 1, ry = 1;
  // How many times coarser than the others the picture of what moves is cut, and whether the opening runs slowly.
  let thin = 1; const slowly = pace();
  let only: number | null = null, held: number | null = null, mx = -1e4, my = -1e4, leaning: number[] = [];
  // How strongly each resting picture shows, and each organisation's dots over them while it is shown alone.
  const level = [1, 1], aim = [1, 1], solo = new Float32Array(colors.length);
  let halo: HTMLCanvasElement[] = [], cover: HTMLCanvasElement | null = null;
  const font = () => { const s = getComputedStyle(figure); return `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`; };
  await document.fonts.load(font(), figure.textContent ?? "").catch(() => {});
  const size = (b: number) => radius * (b === mass ? 1 : 1.3), sheet = (b: number) => (b === mass ? massPen : restPen);
  // How far a leaning dot has left its seat, from not at all to clear of it.
  const lift = (i: number) => Math.min(1, (Math.abs(pushX[i]) + Math.abs(pushY[i])) / 1.5);
  // How much of an organisation's dots shows through both pictures.
  const strength = (b: number) => 1 - (1 - level[b === mass ? 0 : 1]) * (1 - solo[b]);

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

  // Where the dots stand, and the three pictures cut to fit, on whole pixels of the screen so that nothing is drawn
  // soft. Where the dots write the figure the pictures are as wide as the window, with room above and below for the
  // ones on their way. Where they fill a field the pictures are the field and no more, so a dot on its way is never
  // drawn over the type above it, and no glow runs past the bar's edges. False if the pictures could not be cut.
  function lay() {
    try { return cut(); } catch { laid = ""; field.classList.remove("on"); hero.classList.add("plain"); return false; }
  }
  function cut() {
    const at = field.getBoundingClientRect(), ratio = devicePixelRatio || 1;
    if (!at.width || !figure.getBoundingClientRect().width) return false;
    // The field lies over the figure where the dots write it, and under it where they don't.
    const written = getComputedStyle(field).position === "absolute", was = laid;
    laid = `${written} ${at.width} ${at.height} ${ratio} ${document.documentElement.clientWidth}`;
    if (laid === was) return true;
    const set = written ? glyph(at) : rows(at);
    const snap = (v: number) => Math.round(v * ratio) / ratio, middle = at.left + at.width / 2, room = written ? BLEED : 0;
    const left = snap(written ? Math.max(0, middle - 720) : at.left), top = snap(at.top + scrollY - room) - scrollY;
    const wide = snap(written ? Math.min(document.documentElement.clientWidth, middle + 720) - left : at.width), tall = set ? snap(set.reach + room * 2) : 0;
    field.classList.toggle("on", wide >= 1 && tall >= 1); hero.classList.toggle("plain", !(wide >= 1 && tall >= 1));
    if (!set || !(wide >= 1 && tall >= 1)) { laid = ""; return false; }
    width = wide; height = tall;
    scale = Math.min(ratio, 3, Math.sqrt(BUDGET / (width * height)), SIDE / width, SIDE / height);
    for (const el of layers) { el.style.left = `${left - at.left}px`; el.style.top = `${top - at.top}px`; el.style.width = `${width}px`; el.style.height = `${height}px`; el.style.transformOrigin = `${at.left - left}px ${at.top - top}px`; el.style.transform = ""; el.width = Math.max(1, Math.round(width * scale)); el.height = Math.max(1, Math.round(height * scale)); }
    cutWide = at.width; cutAs = String(written);
    rx = massEl.width / width; ry = massEl.height / height;
    for (const c of [massPen, restPen]) c.setTransform(rx, 0, 0, ry, 0, 0);
    const ox = at.left - left, oy = at.top - top;
    set.seats.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    for (let i = 0; i < N; i++) { const [x, y] = set.seats[seat[i]]; homeX[i] = ox + x; homeY[i] = oy + y; across[seat[i]] = i; pushX[i] = pushY[i] = leans[i] = 0; }
    radius = set.pitch * .32; span = [ox, ox + at.width]; leaning = [];
    // The ink runs from one edge of its box to the other, whichever dots stand at the ends and whatever their size:
    // the seats are spread by the hair that takes. A field is filled from top to bottom the same way.
    const spread = (home: Float32Array, from: number, long: number) => {
      for (let pass = 0; pass < 2; pass++) {
        let a = 0, b = 0;
        for (let i = 1; i < N; i++) { if (home[i] - size(whose[i]) < home[a] - size(whose[a])) a = i; if (home[i] + size(whose[i]) > home[b] + size(whose[b])) b = i; }
        const first = size(whose[a]), by = (long - first - size(whose[b])) / (home[b] - home[a]), lo = home[a];
        if (!(by > .9 && by < 1.1)) return;
        for (let i = 0; i < N; i++) home[i] = from + first + (home[i] - lo) * by;
      }
    };
    spread(homeX, ox, at.width); if (!written) spread(homeY, oy, at.height);
    // Each colour's glow, drawn once: a dot lays it under itself.
    const patch = Math.max(2, Math.ceil(radius * 7 * scale));
    const soft = (stops: [number, string][]) => (g: OffscreenCanvasRenderingContext2D) => { const round = g.createRadialGradient(patch / 2, patch / 2, 0, patch / 2, patch / 2, patch / 2); for (const [at, colour] of stops) round.addColorStop(at, colour); g.fillStyle = round; g.fillRect(0, 0, patch, patch); };
    halo = colors.map((c) => plate(patch, patch, soft([[0, c + "66"], [.4, c + "22"], [1, c + "00"]])));
    // The ground, as a soft round patch: what a leaning dot's seat is covered with.
    cover = plate(patch, patch, (g) => { g.fillStyle = getComputedStyle(hero).backgroundColor; g.fillRect(0, 0, patch, patch); g.globalCompositeOperation = "destination-in"; soft([[0, "#000"], [.43, "#000"], [.69, "#0008"], [1, "#0000"]])(g); });
    trim(thin);
    // The shape to be filled, faintly, then every dot that has already landed.
    massPen.clearRect(0, 0, width, height); restPen.clearRect(0, 0, width, height);
    massPen.globalCompositeOperation = "source-over"; massPen.fillStyle = "#9fb0d8"; massPen.globalAlpha = .2; massPen.beginPath();
    // A hundred at a time: the processor fills small shapes far sooner than one of five thousand pieces.
    for (let n = 0; n < N; n++) { const i = across[n]; massPen.moveTo(homeX[i] + radius * .8, homeY[i]); massPen.arc(homeX[i], homeY[i], radius * .8, 0, TAU); if (n % 100 === 99) { massPen.fill(); massPen.beginPath(); } }
    massPen.fill();
    land(0, landed); stale = true;
    return true;
  }

  // The picture of what moves, cut `by` times coarser than the resting ones, and its stamps to match.
  function trim(by: number) {
    thin = by; liveEl.width = Math.max(1, Math.round(width * scale / thin)); liveEl.height = Math.max(1, Math.round(height * scale / thin));
    px = liveEl.width / width; py = liveEl.height / height; live.setTransform(px, 0, 0, py, 0, 0);
    stamped = flying.cut(radius, radius * 1.3 * (1 + GROWS), px, py); stale = true;
  }

  // Dots `from` up to `to` come to rest: each lays its glow, then all of one colour are filled together.
  function land(from: number, to: number) {
    if (to <= from) return;
    // A glow is cut in the screen's pixels and copied onto them as it is: it is soft, and half a pixel shows on none.
    const half = halo[0].width / 2;
    for (const c of [massPen, restPen]) { c.globalCompositeOperation = "lighter"; c.globalAlpha = 1; c.setTransform(1, 0, 0, 1, 0, 0); }
    for (let i = from; i < to; i++) sheet(whose[i]).drawImage(halo[whose[i]], Math.round(homeX[i] * rx - half), Math.round(homeY[i] * ry - half));
    for (const c of [massPen, restPen]) { c.globalCompositeOperation = "source-over"; c.setTransform(rx, 0, 0, ry, 0, 0); }
    for (let i = from; i < to; i++) gather(whose[i], 1, homeX[i], homeY[i], size(whose[i]));
    fill(massPen, mass, mass + 1); fill(restPen, 0, mass);
  }

  // Dots of one colour and one brightness are filled together: `groups` gathers them for a frame.
  const LEVELS = 10, groups: number[][] = Array.from({ length: tints.length * LEVELS }, () => []);
  const gather = (b: number, a: number, x: number, y: number, r: number) => { if (a > .03) groups[b * LEVELS + Math.max(0, Math.min(LEVELS - 1, Math.round(a * LEVELS) - 1))].push(x, y, r); };
  // What moves is stamped wherever a stamp could be cut; the resting pictures are the processor's, and drawn.
  function fill(c: CanvasRenderingContext2D, from = 0, to = tints.length) {
    const stamp = c === live && stamped;
    if (stamp) flying.open(c); c.globalCompositeOperation = "source-over";
    for (let g = from * LEVELS; g < to * LEVELS; g++) {
      const dots = groups[g]; if (!dots.length) continue;
      const b = Math.floor(g / LEVELS); c.globalAlpha = (g % LEVELS + 1) / LEVELS;
      if (stamp) { for (let n = 0; n < dots.length; n += 3) flying.put(c, b, dots[n], dots[n + 1], dots[n + 2]); dots.length = 0; continue; }
      c.fillStyle = tints[b]; c.beginPath();
      for (let n = 0; n < dots.length; n += 3) { c.moveTo(dots[n] + dots[n + 2], dots[n + 1]); c.arc(dots[n], dots[n + 1], dots[n + 2], 0, TAU); }
      c.fill(); dots.length = 0;
    }
    if (stamp) flying.shut(c); c.globalAlpha = 1;
  }

  // Which organisation is to be shown alone, and how far the pictures have got towards showing it. A small
  // organisation's dots are drawn over the dimmed pictures from the first moment, so they never dip on the way.
  const shown = () => held ?? only;
  function fade(by: number) {
    const want = shown(), to = [want === null || want === mass ? 1 : DIM, want === null ? 1 : DIM];
    let moving = false;
    // The pictures are told once where to fade to and the browser fades them; `level` only keeps count of how far on
    // they are, for what is drawn over them.
    to.forEach((t, n) => { if (aim[n] !== t) layers[n].style.opacity = String(aim[n] = t); if (level[n] !== t) { level[n] = t > level[n] ? Math.min(t, level[n] + by) : Math.max(t, level[n] - by); moving = true; } });
    for (let b = 0; b < mass; b++) {
      const was = solo[b];
      if (want === b) solo[b] = Math.min(1, Math.max(solo[b] + by, (level[1] - DIM) / (1 - DIM)));
      else if (solo[b] > 0) solo[b] = want === null ? (level[1] >= 1 ? 0 : solo[b]) : Math.max(0, solo[b] - by);
      if (solo[b] !== was) moving = true;
    }
    return moving;
  }

  // The dots near the pointer lean away from it and come back when it has gone. True while any is still moving.
  function lean(by: number) {
    const ease = 1 - Math.exp(-by / 70); let moving = false;
    if (mx > -1e3) for (let i = 0; i < landed; i++) { if (leans[i]) continue; const dx = homeX[i] - mx, dy = homeY[i] - my; if (dx * dx + dy * dy < REACH * REACH) { leans[i] = 1; leaning.push(i); } }
    if (!leaning.length) return false;
    leaning = leaning.filter((i) => {
      const dx = homeX[i] - mx, dy = homeY[i] - my, d = Math.sqrt(dx * dx + dy * dy) || 1, f = d < REACH ? (1 - d / REACH) ** 2 * 20 : 0;
      const tx = dx / d * f, ty = dy / d * f, sx = (tx - pushX[i]) * ease, sy = (ty - pushY[i]) * ease;
      pushX[i] += sx; pushY[i] += sy;
      if (Math.abs(sx) + Math.abs(sy) > .02) moving = true;
      if (f || Math.abs(pushX[i]) + Math.abs(pushY[i]) > .05) return true;
      pushX[i] = pushY[i] = leans[i] = 0; moving = true; return false;
    });
    return moving;
  }

  // Where the light is on its way across, from -.2 of the dots' width to 1.5, or null while it is away.
  function light(now: number) {
    if (reduced.matches || clock < END || shown() !== null || level[0] < 1 || level[1] < 1) { lightFrom = 0; return null; }
    if (!lightFrom) lightFrom = now;
    const at = (now - lightFrom) * .00009 % 1.7;
    clearTimeout(timer);
    if (at > .12 && at < 1.28) return at - .2;
    timer = window.setTimeout(wake, ((at <= .12 ? .12 : 1.82) - at) / .00009 + 20);
    return null;
  }

  // The picture of what moves, from nothing.
  function draw(lit: number | null) {
    live.globalCompositeOperation = "source-over"; live.globalAlpha = 1; live.clearRect(0, 0, width, height);
    // A leaning dot's seat, glow and all, is covered with the ground, and the dot is drawn with its glow where it has
    // got to. The further it has moved the more of that is done, so a dot that has hardly stirred is left as it was
    // and nothing shows where the leaning ends.
    const k = radius * 7;
    for (const i of leaning) { live.globalAlpha = lift(i); live.drawImage(cover!, homeX[i] - k / 2, homeY[i] - k / 2, k, k); }
    for (let b = 0; b < mass; b++) if (solo[b] > 0) { live.globalAlpha = solo[b]; for (const i of mine[b]) { if (i >= landed) break; if (!leans[i]) { live.drawImage(halo[b], homeX[i] - k / 2, homeY[i] - k / 2, k, k); gather(b, solo[b], homeX[i], homeY[i], size(b)); } } }
    for (const i of leaning) { const b = whose[i], a = strength(b); live.globalAlpha = a * Math.min(1, lift(i) * 2); live.drawImage(halo[b], homeX[i] + pushX[i] - k / 2, homeY[i] + pushY[i] - k / 2, k, k); gather(b, a, homeX[i] + pushX[i], homeY[i] + pushY[i], size(b)); }
    // The dots in flight, and those that have arrived and wait at their seats to come to rest together.
    if (next > landed) {
      if (stamped) flying.open(live);
      let shows = -1;
      for (let i = landed; i < next; i++) {
        const e = Math.min(1, (clock - arrives[i]) / FLY), near = 1 - (1 - e) ** 3, b = whose[i], a = strength(b) * Math.min(1, e * 3);
        const x = homeX[i] + fromX[i] * (1 - near), y = homeY[i] + fromY[i] * (1 - near), r = size(b) * (1 + (1 - near) * GROWS);
        if (!stamped) gather(b, a, x, y, r);
        else if (a > .03) { if (a !== shows) live.globalAlpha = shows = a; flying.put(live, b, x, y, r); }
      }
      if (stamped) flying.shut(live);
    }
    fill(live);
    // The light: the dots it is passing are whitened, most in its middle.
    if (lit !== null) {
      const wide = span[1] - span[0], x = span[0] + wide * lit, reach = wide * .09;
      let lo = 0, hi = N; while (lo < hi) { const mid = (lo + hi) >> 1; if (homeX[across[mid]] < x - reach) lo = mid + 1; else hi = mid; }
      if (stamped) flying.open(live);
      for (let n = lo; n < N; n++) {
        const i = across[n], off = Math.abs(homeX[i] - x) / reach, a = off < .5 ? .34 - off * .48 : (1 - off) * .2;
        if (homeX[i] > x + reach) break;
        if (leans[i] || a <= 0) continue;
        if (stamped) { live.globalAlpha = a; flying.put(live, white, homeX[i], homeY[i], size(whose[i])); } else gather(white, a, homeX[i], homeY[i], size(whose[i]));
      }
      if (stamped) flying.shut(live); else fill(live);
    }
  }

  // One frame: time moves on, and the picture is drawn again only if something in it changed. The opening's time runs
  // on while the figure is off screen, where nothing is drawn: the dots that have arrived since are all laid down in
  // the frame it comes back, or once the opening has ended, whichever is first.
  function tick(now: number) {
    frame = 0;
    const was = last, by = Math.min(now - last, 64); last = now;
    let busy = false;
    if (playing) { clock = Math.min(END, clock + by); playing = clock < END; busy = true; }
    if (playing && visible && thin === 1 && scale > 1 && next > landed && slowly(now - was)) trim(coarser(scale));
    if (begun && landed < N && (visible || !playing)) {
      while (next < N && arrives[next] <= clock) next++;
      // Dots come to rest a batch at a time, and all that are left when the opening ends.
      if (clock - landAt >= LAND || clock >= END) { const to = landed; while (landed < next && clock - arrives[landed] >= FLY) landed++; land(to, landed); landAt = clock; }
      stale = true;
      if (thin > 1 && landed === N) trim(1);
    }
    if (!visible) still();
    else {
      if (fade(by / FADE)) busy = stale = true;
      if (lean(by)) busy = stale = true;
      const lit = light(now);
      // The light is slow: half the screen's pace is plenty for it.
      if (lit !== null) { busy = true; if (now - lightAt >= 30) { lightAt = now; stale = true; } }
      if (stale) { draw(lit); stale = false; }
    }
    if (busy) frame = requestAnimationFrame(tick);
  }
  // Off screen the picture is drawn once when it has changed and nothing is on its way, so it is right the moment it
  // is seen again.
  function still() { if (stale && !playing) { draw(null); stale = false; } }
  function wake() { if (!frame && laid && (visible || playing) && !document.hidden && !reduced.matches) { last = performance.now(); frame = requestAnimationFrame(tick); } }
  // Everything as it ends up, at once: what reduced motion shows, and what any other change starts from.
  function settle() {
    if (!laid) return;
    if (reduced.matches) { cancelAnimationFrame(frame); clearTimeout(timer); frame = 0; if (landed < N) { clock = END; next = N; land(landed, N); landed = N; } if (thin > 1) trim(1); playing = false; mx = my = -1e4; fade(1); lean(1e4); draw(null); stale = false; return; }
    if (!begun && visible && !document.hidden) begun = playing = true;
    stale = true;
    // Off screen there is nobody to fade for: whoever comes back finds the organisation already alone.
    if (!visible) { fade(1); still(); }
    wake();
  }

  // While the window is being dragged the pictures are only stretched to the figure, about its own corner, which
  // costs nothing; they are cut again once its size has been the same for 120ms. The first cut, and the change
  // between the figure written in dots and the field under it, are made at once.
  const resize = new ResizeObserver(() => {
    clearTimeout(recut);
    const wide = field.getBoundingClientRect().width;
    if (!laid || !cutWide || !wide || String(getComputedStyle(field).position === "absolute") !== cutAs) { if (lay()) settle(); return; }
    if (wide === cutWide) { for (const el of layers) el.style.transform = ""; if (lay()) settle(); return; }
    for (const el of layers) el.style.transform = `scale(${wide / cutWide})`;
    recut = window.setTimeout(() => { if (lay()) settle(); }, 120);
  });
  resize.observe(field); resize.observe(figure);
  // A mouse or a pen: a finger on its way down the page would only knock the dots about.
  hero.addEventListener("pointermove", (e) => { if (e.pointerType === "touch") return; const box = liveEl.getBoundingClientRect(); mx = e.clientX - box.left; my = e.clientY - box.top; wake(); });
  hero.addEventListener("pointerleave", () => { mx = my = -1e4; wake(); });
  // An organisation alone: while its name in the key is under the pointer or has the keyboard, and for as long as the
  // page is following it (scripts/doi-follow.ts). Between two names the last one stays, so crossing the key is calm.
  const hold = (b: number | null) => { held = b; settle(); };
  for (const key of keys.querySelectorAll<HTMLElement>("[data-dots-org]")) {
    const b = ids.indexOf(key.dataset.dotsOrg!);
    key.addEventListener("pointerenter", (e) => { if (e.pointerType !== "touch") hold(b); });
    key.addEventListener("focus", () => { if (key.matches(":focus-visible")) hold(b); });
    key.addEventListener("blur", () => hold(null));
  }
  keys.addEventListener("pointerleave", () => hold(null));
  document.addEventListener("doi:follow", (event) => { const id = (event as CustomEvent<{ id: string | null }>).detail.id; only = id === null ? null : ids.indexOf(id); if (only !== null && only < 0) only = null; settle(); });
  reduced.addEventListener("change", settle);
  // A hidden tab runs no frames: the time it was away is added when it is back.
  document.addEventListener("visibilitychange", () => {
    const now = performance.now();
    if (document.hidden) hiddenAt = now; else { if (playing && hiddenAt) clock = Math.min(END, clock + now - hiddenAt); hiddenAt = 0; }
    lightFrom = 0; settle();
  });
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting; lightFrom = 0;
    if (visible) return settle();
    clearTimeout(timer); if (!playing) { cancelAnimationFrame(frame); frame = 0; }
  }).observe(field);
}
