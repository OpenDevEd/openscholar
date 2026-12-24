// How the University of Burundi's week arrives on /publithons/ (DoiRoll.astro), as the page's figure does
// (scripts/doi-dots.ts). The wall itself is the page's own: the thousands of dots of that week's row, each typeset
// and drawn by the stylesheet. This only brings it in, once, when its row comes on screen at the line a row does:
// its dots fly to their seats. Below, a `day` is one such wall and its row's line.
//
// A flight is the figure's: the same length, the same slowing, a dot that sets off large and faint from a little way
// off and is its own size as it sits. The seats are the wall's own, read from where the browser set them, and taken
// in a scatter that is the same on every visit. A dot starts inside its own wall, so none crosses a word.
//
// Nothing is painted twice, and what has landed is never a copy. Two pictures lie over a wall. The lower is the
// ground, laid over every seat before the wall is shown, and a dot that lands has its seat cut out of it: what shows
// there is the wall itself, so when the last has landed and both pictures are taken away nothing on the page changes.
// The upper holds the dots in flight and is the only one redrawn in every frame: they are stamped onto it, as the
// figure's are (dots-flight.ts), in as many steps as a dot has of faintness. A dot that has arrived waits at its seat
// in that picture, and seats are cut out of the ground a batch at a time, so the ground is not painted in every frame.
// On a machine that cannot keep the pace that picture is cut coarser, as the figure's is. Before a wall's entrance and after it there is no picture
// at all. A wall that leaves the screen is finished at once, and so is every one if the tab is hidden, the window
// changes or motion is turned off; a wall passed without being seen is simply there. Under reduced motion and
// without scripts it is simply there too: the stylesheet holds it back only under .js.
import { onDensity } from "./density";
import { BUDGET, FLY, GROWS, LAND, SIDE, coarser, pace, random, stamps } from "./dots-flight";

const TAU = Math.PI * 2, BEAT = 120, EACH = 1500 / 4300, NEXT = 120, LEVELS = 4;
// Where a day comes on screen: the line a row of the timeline does (fx.js).
const LINE = "0px 0px -16px 0px";

// A point brought back inside a stretch, as a ball is by its walls.
function fold(v: number, lo: number, hi: number) { const span = hi - lo; if (!(span > 0)) return (lo + hi) / 2; const t = (((v - lo) % (2 * span)) + 2 * span) % (2 * span); return lo + (t > span ? 2 * span - t : t); }

type Day = { blk: HTMLElement; line: HTMLElement; fill: HTMLElement; count: number; state: "waiting" | "due" | "playing" | "done"; frame: number; timer: number; pictures: HTMLCanvasElement[] };

export function arrive(ledger: HTMLElement) {
  // The stylesheet holds the wall back only where motion is wanted.
  if (!document.documentElement.classList.contains("js")) return;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  // The walls as they stand down the page: each one's line, which is what is watched, and its dots as they are typeset.
  const days: Day[] = [...ledger.querySelectorAll<HTMLElement>("[data-wall]")].map((blk) => ({ blk, line: blk.closest<HTMLElement>(".line")!, fill: blk.firstElementChild as HTMLElement, count: Number(blk.dataset.count), state: "waiting", frame: 0, timer: 0, pictures: [] }));
  if (!days.length) return;
  const of = (line: Element) => days.find((day) => day.line === line)!;
  let left = days.length;

  // A day as it ends up: its block as the stylesheet draws it, its count, no picture left.
  function finish(day: Day) {
    if (day.state === "done") return;
    day.state = "done"; cancelAnimationFrame(day.frame); clearTimeout(day.timer);
    day.line.classList.add("seen");
    for (const el of day.pictures) el.remove(); day.pictures = [];
    watch.unobserve(day.line); passed.unobserve(day.line);
    if (--left) return;
    watch.disconnect(); passed.disconnect();
    removeEventListener("resize", resized); unwatchDensity(); document.removeEventListener("visibilitychange", hidden); reduced.removeEventListener("change", all);
  }
  const all = () => days.forEach(finish), hidden = () => { if (document.hidden) all(); };
  const resized = () => { for (const day of days) if (day.state === "due" || day.state === "playing") finish(day); };

  function begin(day: Day) {
    if (day.state !== "due") return;
    day.state = "playing";
    const ratio = devicePixelRatio || 1, snap = (v: number) => Math.round(v * ratio) / ratio, at = day.line.getBoundingClientRect(), lines = [...day.fill.getClientRects()];
    const style = getComputedStyle(day.fill), cell = parseFloat(style.getPropertyValue("--cell")), radius = parseFloat(style.getPropertyValue("--dot")) / 2, N = day.count;
    // The ground the wall stands on: the first colour behind it, which is flat.
    let ground = "";
    for (let el: Element | null = day.blk; el && !ground; el = el.parentElement) { const colour = getComputedStyle(el).backgroundColor; if (!/^transparent$|^rgba\(.*,\s*0\)$|\/\s*0\)$/.test(colour)) ground = colour; }
    if (!(cell > 0 && radius > 0) || !ground) return finish(day);
    // Every seat, from the lines the browser broke the wall's dots into, and the room those lines take together:
    // the first begins after the row's other dots. A seat is the cell in the middle of its line's height, where the
    // stylesheet draws its dot (Firefox makes a line of them a little taller than a cell).
    const seats: number[] = [];
    for (const row of lines) for (let n = Math.round(row.width / cell), c = 0; c < n; c++) seats.push(row.left + c * cell, row.top + (row.height - cell) / 2);
    if (seats.length !== N * 2) return finish(day);
    const box = { left: Math.min(...lines.map((row) => row.left)), top: Math.min(...lines.map((row) => row.top)), right: Math.max(...lines.map((row) => row.right)), bottom: Math.max(...lines.map((row) => row.bottom)) };
    const left = snap(box.left), top = snap(box.top), width = snap(box.right - left), height = snap(box.bottom - top);
    if (!(width >= 1 && height >= 1)) return finish(day);
    const reach = cell / 12, room = radius * 2.1, lasts = BEAT + N * EACH, rand = random(N), order = Array.from({ length: N }, (_, m) => m);
    const homeX = new Float32Array(N), homeY = new Float32Array(N), fromX = new Float32Array(N), fromY = new Float32Array(N), arrives = new Float32Array(N);
    for (let m = N - 1; m > 0; m--) { const j = Math.floor(rand() * (m + 1)); [order[m], order[j]] = [order[j], order[m]]; }
    // The day lasts a beat and a little more for each of its dots, which set off evenly through it.
    for (let m = 0; m < N; m++) {
      const x = seats[order[m] * 2] - left + cell / 2, y = seats[order[m] * 2 + 1] - top + cell / 2, a = rand() * TAU, far = (70 + rand() * 230) * reach;
      homeX[m] = x; homeY[m] = y; arrives[m] = lasts * (m + .5) / N;
      fromX[m] = fold(x + Math.cos(a) * far, room, width - room) - x; fromY[m] = fold(y + Math.sin(a) * far - 40 * reach, room, height - room) - y;
    }

    // The two pictures, on whole pixels of the screen and no finer than the figure's are cut.
    const scale = Math.min(ratio, 3, Math.sqrt(BUDGET / (width * height)), SIDE / width, SIDE / height);
    const [coverEl, liveEl] = day.pictures = [0, 1].map(() => {
      const el = document.createElement("canvas");
      el.setAttribute("aria-hidden", "true"); el.width = Math.max(1, Math.round(width * scale)); el.height = Math.max(1, Math.round(height * scale));
      el.style.cssText = `left:${left - at.left}px;top:${top - at.top}px;width:${width}px;height:${height}px`;
      return el;
    });
    liveEl.className = "live";
    const cover = coverEl.getContext("2d"), live = liveEl.getContext("2d");
    if (!cover || !live) return finish(day);
    // The ground over every seat, in the picture's own pixels, so that a seat is cut out of it exactly.
    const kx = coverEl.width / width, ky = coverEl.height / height, px = (v: number) => Math.round(v * kx), py = (v: number) => Math.round(v * ky);
    cover.fillStyle = ground;
    for (let n = 0; n < N; n++) { const x = homeX[n] - cell / 2, y = homeY[n] - cell / 2; cover.fillRect(px(x), py(y), px(x + cell) - px(x), py(y + cell) - py(y)); }
    // The picture of the dots in flight, cut `by` times coarser than the ground, and its stamps to match.
    const colour = style.getPropertyValue("--c").trim() || "#fde047", flying = stamps([colour]), slowly = pace();
    let stamped = false, thin = 1;
    const trim = (by: number) => {
      thin = by; liveEl.width = Math.max(1, Math.round(width * scale / by)); liveEl.height = Math.max(1, Math.round(height * scale / by));
      const lx = liveEl.width / width, ly = liveEl.height / height;
      live.setTransform(lx, 0, 0, ly, 0, 0); live.fillStyle = colour; stamped = flying.cut(radius, radius * (1 + GROWS), lx, ly);
    };
    trim(1);
    day.line.append(coverEl, liveEl);

    // Dots before `landed` are in the wall; those from there to `next` are in flight.
    let clock = 0, last = 0, landed = 0, next = 0, landAt = 0, shown = false;
    function tick(now: number) {
      // The ground has been on screen for a frame: the day is shown under it, and its count beside it.
      if (!shown) { shown = true; last = now; day.line.classList.add("seen"); }
      if (thin === 1 && scale > 1 && slowly(now - last)) trim(coarser(scale));
      clock += Math.min(now - last, 64); last = now;
      while (next < N && arrives[next] <= clock) next++;
      // Dots come to rest a batch at a time, and all that are left once the last has flown.
      if (clock - landAt >= LAND || clock - arrives[N - 1] >= FLY) {
        const was = landed; while (landed < next && clock - arrives[landed] >= FLY) landed++; landAt = clock;
        for (let n = was; n < landed; n++) { const x = homeX[n] - cell / 2, y = homeY[n] - cell / 2; cover.clearRect(px(x), py(y), px(x + cell) - px(x), py(y + cell) - py(y)); }
      }
      // The oldest in flight are the nearest and the plainest, so each step of faintness is one run of them. Those
      // that have arrived wait at their seats.
      live.clearRect(0, 0, width, height);
      if (stamped) flying.open(live);
      let level = 0;
      for (let n = landed; n < next; n++) {
        const e = Math.min(1, (clock - arrives[n]) / FLY), away = (1 - e) ** 3, step = Math.min(LEVELS, Math.ceil(e * 3 * LEVELS));
        if (step < 1) continue;
        if (step !== level) { if (level && !stamped) live.fill(); level = step; live.globalAlpha = step / LEVELS; if (!stamped) live.beginPath(); }
        const x = homeX[n] + fromX[n] * away, y = homeY[n] + fromY[n] * away, r = radius * (1 + away * GROWS);
        if (stamped) flying.put(live, 0, x, y, r); else { live.moveTo(x + r, y); live.arc(x, y, r, 0, TAU); }
      }
      if (stamped) flying.shut(live); else if (level) live.fill();
      if (landed < N) day.frame = requestAnimationFrame(tick); else finish(day);
    }
    day.frame = requestAnimationFrame(tick);
  }

  // A day sets off as it comes on screen; days that come on screen together set off one after another down the page.
  const watch = new IntersectionObserver((entries) => {
    let k = 0;
    for (const entry of [...entries].sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)) {
      const day = of(entry.target);
      if (!entry.isIntersecting) { if (day.state === "playing" || day.state === "due") finish(day); continue; }
      if (day.state !== "waiting") continue;
      if (reduced.matches || document.hidden) return all();
      day.state = "due"; day.timer = window.setTimeout(() => { try { begin(day); } catch { finish(day); } }, NEXT * k++);
    }
  }, { rootMargin: LINE });
  // A day that has been passed without that, however fast or far the page went, is not played to someone coming
  // back up: this one's screen reaches up without end, so it hears of a day the moment it is level or above.
  const passed = new IntersectionObserver((entries) => { for (const entry of entries) { const day = of(entry.target); if (day.state === "waiting" && entry.boundingClientRect.bottom <= 0) finish(day); } }, { rootMargin: "1000000px 0px 0px 0px" });
  for (const day of days) { watch.observe(day.line); passed.observe(day.line); }
  addEventListener("resize", resized);
  const unwatchDensity = onDensity(resized);
  document.addEventListener("visibilitychange", hidden);
  reduced.addEventListener("change", all);
}
