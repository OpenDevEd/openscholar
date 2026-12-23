// Draws the figure /publithons/ opens on, for scripts/doi-dots.ts, which says where the dots stand and what is pointed
// at. It keeps the opening's time, moves the dots and lights them, and touches nothing of the page, so it can run in a
// worker (doi-figure.worker.ts): a page is often busy as it opens, with its own scripts and with those a visitor's
// extensions run on it, and dots drawn on the page's own thread stop in the air for as long as that takes.
//
// All of it is one program on the graphics card: a dot is a point, and where it is, how large and how bright is worked
// out there from the time. The first use of a program stops the card, and every tab with it, until it is made, a quarter
// of a second on a Mac. So the opening waits until the program has been made and has drawn the empty figure, and nothing
// that comes after needs another: the glow, the light, the leaning and the fading are all this one, told other numbers.
//
// A frame is drawn off screen and handed to the page's canvas whole, because Chromium shows a WebGL canvas as white while
// a page is being left. At rest nothing runs at all.
import { FLY, GROWS } from "./dots-flight";

// How long an organisation takes to be shown alone and how faint that leaves the rest; how near the pointer a dot leans; how
// long a graphics card that has gone is waited for. DIM is as an array of floats keeps it, so that a fade ends.
const FADE = 180, DIM = Math.fround(.1), REACH = 72, PATIENCE = 3000;
// The dots in the order they were registered: whose each is, when it sets off and from how far. The last colour is the
// University of Burundi's, whose dots are the smaller ones.
export type Dots = { colors: string[]; ground: string; whose: Float32Array; arrives: Float32Array; from: Float32Array; ends: number };
// How the picture is cut: its size and how fine it is, a dot's radius, every dot's seat, and from where to where the
// figure stands in it.
export type Cut = { width: number; height: number; scale: number; radius: number; home: Float32Array; span: [number, number] };

const VERTEX = `#version 300 es
precision highp float;
in vec2 home, from, push; in float whose, arrives;
uniform vec2 size; uniform float scale, radius, clock, mass, part, shows[16]; uniform vec3 tints[16];
flat out vec3 tint; flat out float shown, landed, solid, dot, halo, side; flat out float x;
void main() {
  int who = int(whose); vec2 p = home; float r, wide;
  if (part == 0.) { r = radius * .8; tint = vec3(.624, .69, .847); shown = .2 * shows[int(mass)]; landed = 0.; }
  else {
    float e = clamp((clock - arrives) / ${FLY}., 0., 1.), away = pow(1. - e, 3.);
    p += from * away + push; r = radius * (whose == mass ? 1. : 1.3) * (1. + away * ${GROWS}); tint = tints[who]; shown = part == 2. && whose == mass && e == 1. ? 0. : shows[who] * min(1., e * 3.); landed = step(1., e);
  }
  solid = part == 1. && whose != mass ? 0. : 1.; halo = radius * 3.5 * scale; dot = r * scale; side = 2. * (part == 1. ? halo : dot + 1.); x = p.x;
  gl_PointSize = side; gl_Position = vec4(p.x / size.x * 2. - 1., 1. - p.y / size.y * 2., 0., 1.);
}`;
// `part` 0 is the seats. 1 is the dots at rest, each with its glow, so that a dot is lit a little by the ones that landed
// round it after. 2 is the dots on their way and the ones at rest of every organisation but the last, whose glow alone
// was in 1: they are few, and drawn over the light of the many they keep their own colour. A dot lies over what is under
// it; a glow is light added to it. The passing light whitens the dots it is on, most in its middle.
const FRAGMENT = `#version 300 es
precision highp float;
flat in vec3 tint; flat in float shown, landed, solid, dot, halo, side; flat in float x; out vec4 o;
uniform float scale, part; uniform vec2 light;
void main() {
  vec2 d = (gl_PointCoord - .5) * side; float far = length(d), inside = clamp(dot - far + .5, 0., 1.), t = far / halo;
  float glow = t < .4 ? mix(.4, .133, t / .4) : max(0., .133 * (1. - t) / .6), off = abs(x + d.x / scale - light.x) / light.y;
  float white = light.y > 0. ? landed * (off < .5 ? .34 - .48 * off : max(0., .2 - .2 * off)) : 0.;
  o = (vec4(mix(tint, vec3(1.), white), 1.) * inside * solid + vec4(tint * (part == 1. ? glow : 0.) * (1. - inside), 0.)) * shown;
}`;

const rgb = (hex: string) => { const n = hex.replace("#", ""), long = n.length === 3 ? [...n].map((c) => c + c).join("") : n; return [0, 2, 4].map((at) => parseInt(long.slice(at, at + 2), 16) / 255); };

// Null where this cannot be drawn. `ready` is told once the empty figure is there to be seen, `lost` if it ever cannot be drawn again.
export function figure(ready: () => void, lost: () => void) {
  if (typeof OffscreenCanvas === "undefined" || typeof requestAnimationFrame === "undefined") return null;
  const off = new OffscreenCanvas(1, 1), context = off.getContext("webgl2", { alpha: false, antialias: false, depth: false });
  if (!context) return null;
  const gl = context;
  let page: ImageBitmapRenderingContext | null = null, dots: Dots | null = null, cut: Cut | null = null, N = 0, mass = 0;
  let program: WebGLProgram, at: Record<string, WebGLUniformLocation | null> = {}, buffers: Record<string, WebGLBuffer> = {}, made = false, drawn = false;

  // The opening's clock; dots before `landed` are at rest.
  let clock = 0, playing = false, begun = false, landed = 0, still = false, visible = false, hidden = false, hiddenAt = 0;
  let frame = 0, last = 0, timer = 0, overdue = 0, stale = true, lightFrom = 0, lightAt = 0, alone: number | null = null, mx = -1e4, my = -1e4;
  let shows = new Float32Array(16).fill(1), push = new Float32Array(0), leans = new Uint8Array(0), leaning: number[] = [];

  function build() {
    made = drawn = false;
    const parallel = gl.getExtension("KHR_parallel_shader_compile");
    const shader = (type: number, source: string) => { const it = gl.createShader(type)!; gl.shaderSource(it, source); gl.compileShader(it); gl.attachShader(program, it); };
    program = gl.createProgram()!; shader(gl.VERTEX_SHADER, VERTEX); shader(gl.FRAGMENT_SHADER, FRAGMENT); gl.linkProgram(program);
    // Asked about sooner than it is done, the program is waited for.
    const poll = () => { if (gl.isContextLost()) return; if (parallel && !gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR)) return void setTimeout(poll, 8); if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { console.error("[publithons figure]", gl.getProgramInfoLog(program)); return lost(); } made = true; first(); };
    poll();
  }
  const fill = (name: string, values: Float32Array, wide: number, use: number = gl.STATIC_DRAW) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, buffers[name] ??= gl.createBuffer()!); gl.bufferData(gl.ARRAY_BUFFER, values, use);
    const where = gl.getAttribLocation(program, name); gl.enableVertexAttribArray(where); gl.vertexAttribPointer(where, wide, gl.FLOAT, false, 0, 0);
  };
  function seat() {
    const { width, height, scale, radius, home } = cut!;
    off.width = Math.max(1, Math.round(width * scale)); off.height = Math.max(1, Math.round(height * scale)); gl.viewport(0, 0, off.width, off.height);
    gl.uniform2f(at.size, width, height); gl.uniform1f(at.scale, scale); gl.uniform1f(at.radius, radius); fill("home", home, 2);
    push.fill(0); leans.fill(0); leaning = []; fill("push", push, 2, gl.DYNAMIC_DRAW); stale = true;
  }
  // The empty figure, once there is a program, the dots and their seats; the opening begins when the card has drawn it.
  function first() {
    if (!made || drawn || !dots || !cut || !page) return;
    gl.useProgram(program); buffers = {};
    at = Object.fromEntries(["size", "scale", "radius", "clock", "mass", "part", "shows", "tints", "light"].map((name) => [name, gl.getUniformLocation(program, name)]));
    fill("whose", dots.whose, 1); fill("arrives", dots.arrives, 1); fill("from", dots.from, 2);
    gl.uniform1f(at.mass, mass); gl.uniform3fv(at.tints, dots.colors.flatMap(rgb)); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const [r, g, b] = rgb(dots.ground); gl.clearColor(r, g, b, 1);
    seat(); draw(null);
    const done = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush();
    const poll = () => { if (gl.isContextLost()) return; if (done && gl.getSyncParameter(done, gl.SYNC_STATUS) !== gl.SIGNALED) return void setTimeout(poll, 8); drawn = true; clearTimeout(overdue); ready(); settle(); };
    setTimeout(poll, 0);
  }

  function draw(lit: number | null) {
    const [a, b] = cut!.span, wide = b - a;
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform1f(at.clock, clock); gl.uniform1fv(at.shows, shows); gl.uniform2f(at.light, lit === null ? 0 : a + wide * lit, lit === null ? 0 : wide * .09);
    let next = landed; while (next < N && dots!.arrives[next] <= clock) next++;
    for (const [part, many] of [[0, N], [1, landed], [2, next]]) if (many) { gl.uniform1f(at.part, part); gl.drawArrays(gl.POINTS, 0, many); }
    // The page's canvas is told the picture's size. Chromium 145 (not 151) keeps one handed to a worker at 300 by 150
    // and shows only that corner of the picture, stretched over the figure.
    const shown = page!.canvas;
    if (shown.width !== off.width || shown.height !== off.height) { shown.width = off.width; shown.height = off.height; }
    page!.transferFromImageBitmap(off.transferToImageBitmap()); stale = false;
  }

  // How strongly each organisation's dots show, on their way to where they should. True while any is still moving.
  function fade(by: number) {
    let moving = false;
    for (let b = 0; b <= mass; b++) { const to = alone === null || alone === b ? 1 : DIM; if (shows[b] !== to) { shows[b] = to > shows[b] ? Math.min(to, shows[b] + by) : Math.max(to, shows[b] - by); if (Math.abs(shows[b] - to) < 1e-4) shows[b] = to; moving = true; } }
    return moving;
  }
  // The dots near the pointer lean away from it and come back when it has gone. True while any is still moving.
  function lean(by: number) {
    const ease = 1 - Math.exp(-by / 70), home = cut!.home; let moving = false;
    if (mx > -1e3) for (let i = 0; i < landed; i++) { if (leans[i]) continue; const dx = home[i * 2] - mx, dy = home[i * 2 + 1] - my; if (dx * dx + dy * dy < REACH * REACH) { leans[i] = 1; leaning.push(i); } }
    if (!leaning.length) return false;
    leaning = leaning.filter((i) => {
      const x = i * 2, y = x + 1, dx = home[x] - mx, dy = home[y] - my, d = Math.sqrt(dx * dx + dy * dy) || 1, f = d < REACH ? (1 - d / REACH) ** 2 * 20 : 0;
      const sx = (dx / d * f - push[x]) * ease, sy = (dy / d * f - push[y]) * ease;
      push[x] += sx; push[y] += sy;
      if (Math.abs(sx) + Math.abs(sy) > .02) moving = true;
      if (f || Math.abs(push[x]) + Math.abs(push[y]) > .05) return true;
      push[x] = push[y] = leans[i] = 0; moving = true; return false;
    });
    if (moving) { gl.bindBuffer(gl.ARRAY_BUFFER, buffers.push); gl.bufferSubData(gl.ARRAY_BUFFER, 0, push); }
    return moving;
  }
  // Where the light is on its way across, from -.2 of the figure's width to 1.5, or null while it is away.
  function light(now: number) {
    if (still || clock < dots!.ends || alone !== null || shows.some((s) => s < 1)) { lightFrom = 0; return null; }
    if (!lightFrom) lightFrom = now;
    const along = (now - lightFrom) * .00009 % 1.7;
    clearTimeout(timer);
    if (along > .12 && along < 1.28) return along - .2;
    timer = setTimeout(wake, ((along <= .12 ? .12 : 1.82) - along) / .00009 + 20) as unknown as number;
    return null;
  }

  // One frame: time moves on, and the picture is drawn again only if something in it changed. The opening's time runs on
  // while the figure is off screen, so whoever comes back finds it as far on as it would have been.
  function tick(now: number) {
    frame = 0;
    const by = Math.min(Math.max(0, now - last), 64); last = now;
    let busy = false;
    if (playing) { clock = Math.min(dots!.ends, clock + by); playing = clock < dots!.ends; busy = stale = true; while (landed < N && dots!.arrives[landed] + FLY <= clock) landed++; }
    if (visible) {
      if (fade(by / FADE)) busy = stale = true;
      if (lean(by)) busy = stale = true;
      const lit = light(now);
      // The light is slow: half the screen's pace is plenty for it.
      if (lit !== null) { busy = true; if (now - lightAt >= 30) { lightAt = now; stale = true; } }
      if (stale) draw(lit);
    } else if (stale && !playing) draw(null);
    if (busy) frame = requestAnimationFrame(tick);
  }
  function wake() { if (!frame && drawn && (visible || playing) && !hidden && !still) { last = performance.now(); frame = requestAnimationFrame(tick); } }
  function settle() {
    if (!drawn) return;
    // Under reduced motion everything is as it ends up, at once.
    if (still) { cancelAnimationFrame(frame); clearTimeout(timer); frame = 0; clock = dots!.ends; landed = N; begun = true; playing = false; mx = my = -1e4; fade(1); lean(1e4); return draw(null); }
    if (!begun && visible && !hidden) begun = playing = true;
    stale = true;
    // Off screen there is nobody to fade for: whoever comes back finds the organisation already alone.
    if (!visible) { fade(1); if (!playing) draw(null); }
    wake();
  }

  // The card can go at any time, and is nearly always back at once: the last picture stays until then.
  off.addEventListener("webglcontextlost", (event) => { event.preventDefault(); drawn = made = false; cancelAnimationFrame(frame); clearTimeout(timer); clearTimeout(overdue); frame = 0; if (dots) overdue = setTimeout(lost, PATIENCE) as unknown as number; });
  off.addEventListener("webglcontextrestored", build);
  build();
  return {
    start(canvas: OffscreenCanvas | HTMLCanvasElement, given: Dots) { page = canvas.getContext("bitmaprenderer", { alpha: false }) as ImageBitmapRenderingContext | null; if (!page) return lost(); dots = given; N = given.whose.length; mass = given.colors.length - 1; push = new Float32Array(N * 2); leans = new Uint8Array(N); first(); },
    lay(given: Cut) { cut = given; if (!drawn) return first(); seat(); settle(); if (!still && !playing) draw(null); },
    point(x: number, y: number) { mx = x; my = y; wake(); },
    show(b: number | null) { if (alone === b) return; alone = b; settle(); },
    calm(on: boolean) { still = on; settle(); },
    see(on: boolean) { visible = on; lightFrom = 0; if (on) return settle(); clearTimeout(timer); if (!playing) { cancelAnimationFrame(frame); frame = 0; } },
    // A hidden tab is drawn no frames: the time it was away is added when it is back.
    hide(on: boolean) { const now = performance.now(); hidden = on; if (on) { hiddenAt = now; cancelAnimationFrame(frame); clearTimeout(timer); frame = 0; } else { if (playing && hiddenAt) clock = Math.min(dots!.ends, clock + now - hiddenAt); hiddenAt = 0; } lightFrom = 0; settle(); },
  };
}
export type Figure = NonNullable<ReturnType<typeof figure>>;
