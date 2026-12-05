"use client";

import posthog from "posthog-js";
import { loadTurnstile } from "@/lib/turnstile-script";

// Cloudflare answers a signed-out browser's server actions (any POST to a page) only once the browser holds its pass,
// the `cf_clearance` cookie a solved challenge leaves (docs/agents/project.md, "Bot floods"). A page reached from a
// search engine or the marketing site opens without a check, so the first search, or a paper page's lists, is where
// a browser without the pass is stopped: the request comes back as a
// challenge page marked `cf-mitigated: challenge`
// (developers.cloudflare.com/cloudflare-challenges/challenge-types/challenge-pages/detect-response). Turnstile then
// earns the pass out of sight, and the request goes again. For a browser that doesn't earn it the request fails with
// `PassNotEarned`, which a page can tell from any other failure.
//
// That first search waited 4.9 seconds at the median for the pass (PostHog `pass_earned`, to 4 December 2026). So a
// page drawn for a browser without one (the root layout marks it) earns the pass as soon as it has loaded, while the
// visitor reads or types, and the search isn't challenged. Nothing shows for that attempt: if Cloudflare wants a
// click it is dropped, and the checkbox waits for a search as before.

const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;

type Fetch = typeof fetch;

/**
 * What happens to a challenged request, for analytics, so a list or search that never shows can be told apart: bots,
 * people sent the checkbox, Turnstile failing, or a pass earned and the request lost after. Numbers and booleans only,
 * which PostHog keeps for visitors who haven't accepted analytics too (lib/analytics-without-consent.ts).
 */
export type PassEvents = {
  /**
   * Cloudflare challenged a request. `request` numbers the page's requests, so its other events can be found;
   * `asks` is whether it set out to earn the pass, or waits on an attempt already under way.
   */
  pass_challenged: { request: number; asks: boolean };
  /** Turnstile wanted a click and showed its checkbox. */
  pass_asked: Record<string, never>;
  /** `early` is whether the attempt began as the page loaded, with no request waiting on it. */
  pass_earned: { ms: number; early: boolean };
  /** `error_code` is Turnstile's (developers.cloudflare.com/turnstile/troubleshooting/client-side-errors/error-codes), 0 when it gave none. */
  pass_not_earned: { ms: number; early: boolean; dismissed: boolean; script_failed: boolean; error_code: number };
  /** The request is going again, the pass earned: `ms` since its challenge. */
  pass_retry_sent: { request: number; ms: number };
  /** What it got back: its status, 0 when no answer came, and whether Cloudflare challenged it again. */
  pass_retried: { request: number; status: number; challenged_again: boolean; ms: number };
};
export type ReportPass = <E extends keyof PassEvents>(event: E, properties: PassEvents[E]) => void;

/** Why a request Cloudflare challenged went unanswered: the browser's check was sent away, or Turnstile couldn't run. */
export class PassNotEarned extends Error {
  constructor() {
    super("We couldn't check that you're a person.");
    this.name = "PassNotEarned";
  }
}

/**
 * `plain`, sending a request Cloudflare challenged once more after `earn` gets the browser its pass, or failing it
 * with `PassNotEarned` when `earn` doesn't. Requests
 * challenged together wait for one attempt, and one whose challenge comes back after an attempt has ended takes that
 * attempt's outcome: it left before the pass existed, or before its check was sent away, so it doesn't ask again.
 */
export function withPass(plain: Fetch, earn: () => Promise<void>, report: ReportPass = () => {}): Fetch {
  let earning: Promise<boolean> | null = null;
  // How many requests have left, and the last attempt that ended: whether it earned the pass, and how many had left by then.
  let sent = 0;
  let ended: { earned: boolean; sent: number } | null = null;
  return async (input, init) => {
    const mine = ++sent;
    const response = await plain(input, init);
    // Only a request that can be sent twice goes again: one given as an address, with a body that isn't a stream. Server actions are.
    if (response.headers.get("cf-mitigated") !== "challenge" || input instanceof Request || init?.body instanceof ReadableStream) return response;
    const challenged = performance.now();
    const covered = ended && mine <= ended.sent ? ended.earned : null;
    report("pass_challenged", { request: mine, asks: covered === null && !earning });
    if (covered === null) {
      earning ??= earn().then(() => true, () => false).then((earned) => {
        ended = { earned, sent };
        earning = null;
        return earned;
      });
    }
    if (!(covered ?? (await earning))) throw new PassNotEarned();
    const ms = () => Math.round(performance.now() - challenged);
    report("pass_retry_sent", { request: mine, ms: ms() });
    try {
      const again = await plain(input, init);
      report("pass_retried", { request: mine, status: again.status, challenged_again: again.headers.get("cf-mitigated") === "challenge", ms: ms() });
      return again;
    } catch (error) {
      report("pass_retried", { request: mine, status: 0, challenged_again: false, ms: ms() });
      throw error;
    }
  };
}

/**
 * The attempts a page makes with `earn`: one begun as it loads, with nothing waiting (`start`), and one for each
 * request Cloudflare challenges (`whenChallenged`, which is `withPass`'s `earn`). A request challenged while the early
 * attempt runs waits for it, and asks in sight only if it didn't earn the pass. Once the early attempt has ended, a
 * challenge means its pass didn't hold, so the request asks afresh.
 */
export function passAttempts(earn: (early: boolean) => Promise<void>) {
  // The early attempt while it runs: whether it earned the pass.
  let ahead: Promise<boolean> | null = null;
  let asked = false;
  return {
    /** Begins the early attempt, unless a challenged request has asked already. */
    start() {
      if (asked) return;
      asked = true;
      const running = earn(true).then(() => true, () => false);
      ahead = running;
      void running.then(() => {
        ahead = null;
      });
    },
    async whenChallenged() {
      asked = true;
      if (ahead && (await ahead)) return;
      await earn(false);
    },
  };
}

/**
 * Earns the pass. Turnstile's widget stays out of sight unless Cloudflare wants a click: then its checkbox takes the
 * middle of the window, over the page dimmed as a dialog dims it, until it's ticked. A click on the dimmed page or
 * Escape sends it away without the pass, and whatever asked for it fails as it would offline. An `early` attempt,
 * begun as the page loaded, never shows the checkbox: it ends without the pass.
 *
 * ponytail: the checkbox isn't inside a dialog that's open, so a click on it closes that dialog. A pass is earned
 * as a page loads, before anything opens; give it a place inside the dialog if a search in one ever needs the click.
 */
async function earnPass(early: boolean) {
  const started = performance.now();
  const ms = () => Math.round(performance.now() - started);
  const failed = (properties: Omit<PassEvents["pass_not_earned"], "ms" | "early">) => reportPass("pass_not_earned", { ms: ms(), early, ...properties });
  const unloaded = (error: Error) => {
    failed({ dismissed: false, script_failed: true, error_code: 0 });
    return error;
  };
  if (!SITE_KEY) throw unloaded(new Error("No Turnstile site key in this build"));
  const turnstile = await loadTurnstile().catch((error: Error) => { throw unloaded(error); });
  const host = document.createElement("div");
  host.className = "pointer-events-none fixed inset-0 z-100 flex items-center justify-center";
  const slot = host.appendChild(document.createElement("div"));
  document.body.append(host);
  let widget = "";
  let asked = false;
  let dismissed = false;
  let errorCode = 0;
  const left = new AbortController();
  try {
    await new Promise<void>((resolve, reject) => {
      widget = turnstile.render(slot, {
        sitekey: SITE_KEY,
        action: "pass",
        appearance: "interaction-only",
        theme: document.documentElement.classList.contains("dark") ? "dark" : "light",
        callback: () => resolve(),
        "error-callback": (code) => {
          errorCode = Number(code) || 0;
          reject(new Error("Turnstile couldn't tell"));
          // Handled here, so Turnstile doesn't retry on its own.
          return true;
        },
        // Called again each time an unticked checkbox is renewed, every two minutes, so it sets up once.
        "before-interactive-callback": () => {
          if (early) return reject(new Error("The check wants a click, and nobody has searched yet"));
          if (asked) return;
          asked = true;
          reportPass("pass_asked", {});
          host.className = "fade-enter fixed inset-0 z-100 flex items-center justify-center bg-black/50";
          slot.className = "rounded-lg border bg-background p-4 shadow-lg outline-none";
          // Focus comes to the checkbox's frame, so Tab reaches it next.
          slot.tabIndex = -1;
          slot.focus();
          const leave = () => {
            dismissed = true;
            reject(new Error("The check was sent away"));
          };
          host.addEventListener("click", (event) => { if (event.target === host) leave(); }, { signal: left.signal });
          document.addEventListener("keydown", (event) => { if (event.key === "Escape") leave(); }, { signal: left.signal });
        },
      });
    });
    reportPass("pass_earned", { ms: ms(), early });
  } catch (error) {
    failed({ dismissed, script_failed: false, error_code: errorCode });
    throw error;
  } finally {
    left.abort();
    if (widget) turnstile.remove(widget);
    host.remove();
  }
}

/** Sends a pass event to PostHog once it has started (instrumentation-client.ts); one sent before is dropped. */
const reportPass: ReportPass = (event, properties) => {
  if (posthog.__loaded) posthog.capture(event, properties);
};

declare global {
  interface Window {
    /** Set once `fetch` earns the pass when challenged, so a module loaded twice wraps it once. */
    earnsPass?: true;
  }
}

// Installed as the app's first client code loads, before anything can send a server action. Next's router sends them
// through `window.fetch` as it stands at the time (next/dist/client/components/segment-cache/fetch.js).
if (typeof window !== "undefined" && !window.earnsPass) {
  window.earnsPass = true;
  const attempts = passAttempts(earnPass);
  window.fetch = withPass(window.fetch.bind(window), attempts.whenChallenged, reportPass);
  // After the page has loaded and the browser has a moment, so the check never competes with drawing the page.
  if (SITE_KEY && document.documentElement.dataset.pass === "wanted") {
    const whenIdle = window.requestIdleCallback ?? ((run: () => void) => setTimeout(run, 1));
    const begin = () => whenIdle(() => attempts.start());
    if (document.readyState === "complete") begin();
    else window.addEventListener("load", begin, { once: true });
  }
}
