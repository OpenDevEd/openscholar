// `npm run verify -- frames`: does an animation keep moving while the page's thread is busy?
//
// A person's browser often holds a page's thread for a few hundred milliseconds as it opens: extensions run on every
// site, and so do the page's own scripts. Whatever is drawn from that thread (a canvas painted in
// requestAnimationFrame, styles set from a script) stops for as long. What a worker draws on an OffscreenCanvas, and
// CSS animations of transform and opacity, which the compositor runs, keep going. A frame rate measured in a clean
// browser never shows this: on /publithons/ it read 120 fps while the dots froze in the owner's browser (#1910, #1914,
// fixed in #1916 by drawing them in a worker).
//
// So this records the page in each browser while blocking its thread every second, and fails when the watched part
// stood still through a block that came while it was moving. Two squares in the page's top-left corner show the
// page's clock as shades of grey, redrawn every frame from the page's thread; read back from the video they say which
// frames each block covers, whatever the recorder dropped or repeated.
//
// This file is OpenScholar's own, like cli.ts: the Evidence Library's tools/verify has no copy.

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import type { Browser, BrowserContext, Page } from "@playwright/test";

import { open } from "./browser.ts";
import { slug, withTimeout } from "./util.ts";

/** Per video frame: the page's clock as its thread last drew it, and whether the watched part changed since the frame before. */
export type Recording = { clock: number[]; moved: boolean[] };
/** When the page's thread was blocked, by its own clock (ms). */
export type Block = { from: number; to: number };
/** froze: stood still through the block. moved: kept moving. idle: wasn't moving just before and after it. unseen: not in the recording. */
export type Verdict = { block: Block; kind: "froze" | "moved" | "idle" | "unseen"; frames: number; changed: number };

// The clock read back from the video is good to about 16 ms; a page that draws advances it about 40 ms a frame.
const SAME_CLOCK_MS = 24;
const AROUND = 3;

const count = (moved: boolean[], from: number, to: number) => moved.slice(Math.max(0, from), Math.max(0, to)).filter(Boolean).length;

/**
 * Finds each block in the recording by the clock's jump across it: the frames before the jump show the page's last
 * picture from before the block. The part froze if it changed in at most a third of those frames, having moved in
 * most of the frames just before and just after.
 */
export function judge({ clock, moved }: Recording, blocks: Block[]): Verdict[] {
  return blocks.map((block) => {
    const after = clock.findIndex((t, i) => i > 0 && t >= block.to - 20 && t < block.to + 1_000 && clock[i - 1] < block.from + SAME_CLOCK_MS);
    if (after < 1) return { block, kind: "unseen", frames: 0, changed: 0 };
    const held = clock[after - 1];
    let first = after - 1;
    while (first > 0 && Math.abs(clock[first - 1] - held) < SAME_CLOCK_MS) first -= 1;
    // The first held frame can still show the move into the page's last picture, so it isn't counted.
    const frames = after - 1 - first, changed = count(moved, first + 1, after);
    if (frames < 3) return { block, kind: "unseen", frames, changed };
    const moving = count(moved, first - AROUND + 1, first + 1) >= 2 && count(moved, after, after + AROUND) >= 2;
    if (!moving) return { block, kind: "idle", frames, changed };
    return { block, kind: changed * 3 <= frames ? "froze" : "moved", frames, changed };
  });
}

// ---------------------------------------------------------------------------------------------------------------
// In the page

const PERIOD = 2_048;
const CLOCK_SIZE = 16;

type Schedule = { blockMs: number; everyMs: number; fromMs: number; forMs: number; period: number; size: number };

/** Runs in the page before its own scripts: draws the clock every frame and blocks the thread on schedule. */
function inPage(schedule: Schedule) {
  const state = { blocks: [] as { from: number; to: number }[], run: 0 };
  const start = (fromMs: number) => {
    const run = ++state.run;
    state.blocks = [];
    const began = performance.now();
    const block = () => {
      if (run !== state.run) return;
      const from = performance.now(), end = from + schedule.blockMs;
      while (performance.now() < end) { /* the page's thread is busy */ }
      state.blocks.push({ from, to: performance.now() });
      if (performance.now() - began + schedule.everyMs < schedule.fromMs + schedule.forMs) setTimeout(block, schedule.everyMs - schedule.blockMs);
    };
    setTimeout(block, fromMs);
  };
  const draw = () => {
    const square = (left: number) => {
      const element = document.createElement("div");
      element.setAttribute("aria-hidden", "true");
      element.style.cssText = `position:fixed;left:${left}px;top:0;width:${schedule.size}px;height:${schedule.size}px;z-index:2147483647;pointer-events:none;contain:strict`;
      (document.body ?? document.documentElement).appendChild(element);
      return element;
    };
    const fine = square(0), coarse = square(schedule.size);
    const shade = (element: HTMLElement, part: number) => { const grey = Math.round(part * 255); element.style.background = `rgb(${grey},${grey},${grey})`; };
    const tick = () => {
      const now = performance.now();
      shade(fine, (now % schedule.period) / schedule.period);
      shade(coarse, (now % (schedule.period * 32)) / (schedule.period * 32));
      requestAnimationFrame(tick);
    };
    tick();
    start(schedule.fromMs);
  };
  (window as unknown as { __verifyFrames: unknown }).__verifyFrames = { start, blocks: () => state.blocks };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", draw, { once: true });
  else draw();
}

// ---------------------------------------------------------------------------------------------------------------
// Reading the video

type Box = { x: number; y: number; width: number; height: number };
const SCALE = 4;

function needFfmpeg() {
  try {
    execFileSync("ffmpeg", ["-version"], { stdio: "ignore" });
  } catch {
    throw new Error("`frames` reads the recordings with ffmpeg, which isn't installed (Playwright's own can't decode them). Install it (`brew install ffmpeg`) and run it again.");
  }
}

function greys(video: string, box: Box, scale: number): { frames: Buffer[]; width: number; height: number } {
  const width = Math.max(1, Math.round(box.width / scale)), height = Math.max(1, Math.round(box.height / scale));
  const raw = execFileSync("ffmpeg", ["-v", "error", "-i", video, "-fps_mode", "passthrough", "-vf", `crop=${box.width}:${box.height}:${box.x}:${box.y},scale=${width}:${height},format=gray`, "-f", "rawvideo", "-"], { maxBuffer: 1 << 30 });
  const size = width * height;
  return { frames: Array.from({ length: Math.floor(raw.length / size) }, (_, i) => raw.subarray(i * size, (i + 1) * size)), width, height };
}

function clockOf(video: string): number[] {
  const inner = CLOCK_SIZE / 2, edge = CLOCK_SIZE / 4;
  const shade = (left: number) => greys(video, { x: left + edge, y: edge, width: inner, height: inner }, 1).frames.map((frame) => frame.reduce((sum, value) => sum + value, 0) / frame.length / 255);
  const fine = shade(0), coarse = shade(CLOCK_SIZE);
  const clock = fine.map((part, i) => {
    const near = part * PERIOD, far = coarse[i] * PERIOD * 32;
    return near + Math.round((far - near) / PERIOD) * PERIOD;
  });
  // A frame caught as the squares repaint can read a period off; its neighbours agree with each other.
  for (let i = 1; i + 1 < clock.length; i++) if (Math.abs(clock[i] - clock[i - 1]) > PERIOD / 2 && Math.abs(clock[i + 1] - clock[i - 1]) < PERIOD / 2) clock[i] = clock[i - 1];
  return clock;
}

function movesOf(video: string, box: Box): boolean[] {
  const { frames, width } = greys(video, box, SCALE);
  // The clock squares change every frame; they are never part of what is watched.
  const covered = (pixel: number) => box.x + (pixel % width) * SCALE < CLOCK_SIZE * 2 + SCALE && box.y + Math.floor(pixel / width) * SCALE < CLOCK_SIZE + SCALE;
  return frames.map((frame, i) => {
    if (i === 0) return false;
    let changed = 0;
    for (let pixel = 0; pixel < frame.length && changed <= 2; pixel++) if (!covered(pixel) && Math.abs(frame[pixel] - frames[i - 1][pixel]) > 10) changed++;
    return changed > 2;
  });
}

// ---------------------------------------------------------------------------------------------------------------
// The marketing site, built from this worktree

/** Builds marketing/ and serves its dist folder on a free port, the way Caddy serves it live. */
export async function serveMarketing(root: string): Promise<{ origin: string; close: () => Promise<void> }> {
  const site = path.join(root, "marketing");
  if (!existsSync(path.join(site, "node_modules"))) throw new Error("The marketing site's packages aren't installed. Run `npm ci` in marketing/, then run it again.");
  console.error("Building the marketing site...");
  try {
    execFileSync("npm", ["run", "build"], { cwd: site, stdio: ["ignore", "ignore", "pipe"] });
  } catch (error) {
    throw new Error(`Building marketing/ failed:\n${String((error as { stderr?: Buffer }).stderr ?? error).trim().split("\n").slice(-8).join("\n")}`);
  }
  const dist = path.join(site, "dist");
  const types: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".avif": "image/avif", ".woff2": "font/woff2", ".xml": "application/xml", ".txt": "text/plain", ".ico": "image/x-icon" };
  const server = createServer((request, response) => {
    let file = path.join(dist, decodeURIComponent(new URL(request.url ?? "/", "http://site").pathname));
    if (!file.startsWith(dist)) file = dist;
    if (existsSync(file) && statSync(file).isDirectory()) file = path.join(file, "index.html");
    if (!existsSync(file)) {
      response.writeHead(404).end("Not found");
      return;
    }
    response.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" }).end(readFileSync(file));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return { origin: `http://127.0.0.1:${port}`, close: () => new Promise((resolve) => server.close(() => resolve())) };
}

// ---------------------------------------------------------------------------------------------------------------
// The command

export type FramesOptions = {
  url: string;
  watch: string;
  browsers: string[];
  viewport: { width: number; height: number };
  blockMs: number;
  everyMs: number;
  fromMs: number;
  forMs: number;
  runsDir: string;
  prepare: ((context: BrowserContext, page: Page, origin: string) => Promise<void>) | null;
};

type Look = { browser: string; parts: { name: string; verdicts: Verdict[] }[]; video: string };

async function launch(browserName: string): Promise<Browser> {
  const playwright = await import("@playwright/test");
  const type = { chromium: playwright.chromium, firefox: playwright.firefox, webkit: playwright.webkit }[browserName];
  if (!type) throw new Error(`Unknown browser ${browserName}: give chromium, firefox or webkit.`);
  // Full Chromium draws with WebGL like a person's browser; the headless shell Playwright uses by default has none,
  // so a page that needs it shows its fallback instead of its animation.
  const options = browserName === "chromium" ? { channel: "chromium" } : {};
  return type.launch(options).catch((error: Error) => {
    throw /Executable doesn't exist/.test(error.message) ? new Error(`Playwright's ${browserName} is not installed. Run \`npx playwright install ${browserName}\`.`) : error;
  });
}

/** The watched elements on screen, cut to the viewport, after scrolling the first into view if none is. */
async function watched(page: Page, selector: string, viewport: FramesOptions["viewport"]): Promise<{ boxes: Box[]; scrolled: boolean }> {
  const measure = () => page.locator(selector).evaluateAll((elements, [width, height]) => elements.flatMap((element) => {
    const r = element.getBoundingClientRect(), x = Math.max(0, r.left), y = Math.max(0, r.top);
    const box = { x: Math.round(x), y: Math.round(y), width: Math.floor(Math.min(width, r.right) - x), height: Math.floor(Math.min(height, r.bottom) - y) };
    return box.width >= 32 && box.height >= 32 && getComputedStyle(element).visibility !== "hidden" ? [box] : [];
  }), [viewport.width, viewport.height]);
  // Canvases stacked on one another share a box; the video shows them as one.
  const read = async () => [...new Map((await measure()).map((box) => [`${box.x},${box.y},${box.width},${box.height}`, box])).values()];
  let boxes = await read();
  if (boxes.length > 0) return { boxes, scrolled: false };
  const first = page.locator(selector).first();
  if ((await first.count()) === 0) throw new Error(`Nothing on ${page.url()} matches --watch ${selector}.`);
  await first.scrollIntoViewIfNeeded();
  boxes = await read();
  if (boxes.length === 0) throw new Error(`${selector} on ${page.url()} isn't visible even after scrolling to it. Watch the element that moves, at least 32 px each way.`);
  return { boxes, scrolled: true };
}

async function look(browserName: string, options: FramesOptions, runDir: string): Promise<Look> {
  const browser = await launch(browserName);
  try {
    const context = await browser.newContext({ viewport: options.viewport, recordVideo: { dir: runDir, size: options.viewport } });
    if (options.prepare) {
      const signing = await context.newPage();
      await options.prepare(context, signing, new URL(options.url).origin);
      await signing.close();
      await signing.video()?.delete();
    }
    const schedule: Schedule = { blockMs: options.blockMs, everyMs: options.everyMs, fromMs: options.fromMs, forMs: options.forMs, period: PERIOD, size: CLOCK_SIZE };
    await context.addInitScript(inPage, schedule);
    const page = await context.newPage();
    await withTimeout(open(page, options.url, 1, "commit"), 90_000, `Opening ${options.url}`);
    await page.waitForLoadState("load").catch(() => {});
    const { scrolled } = await watched(page, options.watch, options.viewport);
    // A part that comes into view only when scrolled to starts moving then, so the blocks start again from there.
    if (scrolled) await page.evaluate((from) => (window as unknown as { __verifyFrames: { start: (from: number) => void } }).__verifyFrames.start(from), options.fromMs);
    await page.waitForFunction((last) => {
      const blocks = (window as unknown as { __verifyFrames: { blocks: () => Block[] } }).__verifyFrames.blocks();
      return blocks.length > 0 && performance.now() > blocks[blocks.length - 1].to + last;
    }, 600, { timeout: options.fromMs + options.forMs + 30_000, polling: 200 });
    const blocks = await page.evaluate(() => (window as unknown as { __verifyFrames: { blocks: () => Block[] } }).__verifyFrames.blocks());
    // Measured once it has played: a canvas often gets its size from the script that draws it.
    const { boxes } = await watched(page, options.watch, options.viewport);
    const video = page.video();
    await context.close();
    const recorded = await video!.path();
    const file = path.join(runDir, `${browserName}.webm`);
    renameSync(recorded, file);
    const clock = clockOf(file);
    const name = (i: number) => (boxes.length === 1 ? options.watch : `${options.watch} #${i + 1}`);
    const parts = boxes.map((box, i) => {
      const moved = movesOf(file, box);
      return { name: name(i), box, moved, verdicts: judge({ clock, moved }, blocks) };
    });
    // What each verdict was drawn from, beside the video, for a result that needs a second look.
    writeFileSync(path.join(runDir, `${browserName}.json`), JSON.stringify({ blocks, clock: clock.map(Math.round), parts }));
    return { browser: browserName, video: file, parts };
  } finally {
    await withTimeout(browser.close(), 30_000, "Closing the browser").catch(() => {});
  }
}

const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

function summary(look: Look, part: Look["parts"][number], blockMs: number): { line: string; froze: boolean; judged: boolean } {
  const judged = part.verdicts.filter((verdict) => verdict.kind === "froze" || verdict.kind === "moved");
  const froze = judged.filter((verdict) => verdict.kind === "froze");
  if (judged.length === 0) return { line: `${look.browser}: ${part.name} wasn't moving when any block came, so nothing was judged.`, froze: false, judged: false };
  if (froze.length === 0) return { line: `${look.browser}: ${part.name} kept moving through ${judged.length === 1 ? "the one block" : `all ${judged.length} blocks`} that came while it moved.`, froze: false, judged: true };
  return { line: `${look.browser}: ${part.name} stood still for ${blockMs} ms through ${froze.length} of the ${judged.length} blocks that came while it moved (at ${froze.map((verdict) => seconds(verdict.block.from)).join(", ")}).`, froze: true, judged: true };
}

const FIX = `Whatever draws it runs on the page's thread, so it stops whenever that thread is busy, as it often is in a person's
browser while a page opens. Draw it in a worker with an OffscreenCanvas, as marketing/src/scripts/doi-figure.worker.ts
and marketing/src/planet/earth.js do, or animate transform and opacity in CSS, which the compositor runs.`;

/** Records the page in each browser while blocking its thread, and fails when the watched part froze through a block. */
export async function frames(options: FramesOptions): Promise<boolean> {
  needFfmpeg();
  const runDir = path.join(options.runsDir, `${new Date().toISOString().replace(/[:.]/g, "-")}-${slug(new URL(options.url).pathname)}`);
  mkdirSync(runDir, { recursive: true });
  console.error(`Recording ${options.url} in ${options.browsers.join(", ")}, blocking the page's thread for ${options.blockMs} ms every ${options.everyMs} ms from ${options.fromMs} ms after it opens...`);
  const looks: Look[] = [];
  for (const browser of options.browsers) looks.push(await look(browser, options, runDir));
  const lines = looks.flatMap((one) => one.parts.map((part) => summary(one, part, options.blockMs)));
  for (const { line } of lines) console.log(line);
  console.log(`Recordings: ${runDir}`);
  if (lines.some((line) => line.froze)) {
    console.log(`\nFail: it freezes while the page's thread is busy.\n${FIX}`);
    return false;
  }
  if (lines.some((line) => !line.judged)) {
    console.log(`\nNothing was proven where no block came while it moved. Time the blocks with --from and --every so they land while it moves, or --watch the part that does.`);
    return false;
  }
  console.log("\nPass: it kept moving while the page's thread was busy.");
  return true;
}
