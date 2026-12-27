// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QUESTION_STAGE_SCRIPT } from "./question-stage-script";

/** Runs the script the root layout puts in the head, on a fresh page at an address, and says whether it held the page back for the stage. */
function holds(address: string) {
  delete document.documentElement.dataset.questionStage;
  document.head.replaceChildren();
  window.history.replaceState(null, "", address);
  new Function(QUESTION_STAGE_SCRIPT)();
  return held();
}
const held = () => "questionStage" in document.documentElement.dataset;

// The question stage opens on a results address that asks a question and names no query, in a person's own workspace or
// an organization's. The proxy sends someone whose last workspace was an organization's from /results to /o/<slug>/results,
// so the marketing hero's hand-over lands there too. Held anywhere the stage opens, the app's page never paints before the sky.
describe("the question stage's hold", () => {
  it("holds a results address with a question, in any workspace", () => {
    expect(holds("/results?question=Do+school+meals+help%3F")).toBe(true);
    expect(holds("/o/acme/results?question=Do+school+meals+help%3F")).toBe(true);
    expect(holds("/o/acme/results/?question=Do+school+meals+help%3F&hero=390,0,230,600,146,0.5,1,2,0")).toBe(true);
  });

  it("lets every other page paint", () => {
    expect(holds("/o/acme/results/a1b2?question=Do+school+meals+help%3F")).toBe(false);
    expect(holds("/o/acme?question=Do+school+meals+help%3F")).toBe(false);
    expect(holds("/o/acme/library/results?question=Do+school+meals+help%3F")).toBe(false);
    expect(holds("/o/acme/results?question=Do+school+meals+help%3F&q=school+meals")).toBe(false);
    expect(holds("/o/acme/results?question=%20")).toBe(false);
  });
});

// Accessibility contract: the hold lets go by itself, so nothing can leave a page hidden for good, but never while the sky is
// still up. Until the app starts, the hold is all that keeps the keyboard and screen readers out of the page behind the
// sky (app/(search)/results/question-stage-outside.ts takes over once it has).
describe("the hold letting go by itself", () => {
  const QUESTION = "/results?question=Do+school+meals+help%3F";
  // jsdom lays nothing out: a stage the browser draws has a box, one React has streamed but not yet revealed has none.
  const stage = (drawn = true) =>
    Object.assign(document.createElement("div"), { id: "question-stage", ...(drawn ? { getClientRects: () => ({ length: 1 }) as DOMRectList } : {}) });
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    document.body.replaceChildren();
  });

  it("lets go after 15 seconds when no stage has come", () => {
    holds(QUESTION);
    vi.advanceTimersByTime(15_000);
    expect(held()).toBe(false);
  });

  it("holds while the stage is up, and lets go as its own fallback starts to fade it", () => {
    holds(QUESTION);
    const sky = document.body.appendChild(stage());
    vi.advanceTimersByTime(24_000);
    expect(held()).toBe(true);
    // The stage's own give-up (stage-give-up in question-stage.module.css) fades it out from 25 s: the page shows through.
    sky.style.opacity = "0.9";
    vi.advanceTimersByTime(1_000);
    expect(held()).toBe(false);
  });

  it("lets go after 15 seconds when the stage is there but not drawn, as when the page stopped streaming before revealing it", () => {
    holds(QUESTION);
    const hidden = document.body.appendChild(Object.assign(document.createElement("div"), { hidden: true }));
    hidden.append(stage(false));
    vi.advanceTimersByTime(15_000);
    expect(held()).toBe(false);
  });

  it("lets go once the stage has gone", () => {
    holds(QUESTION);
    const sky = document.body.appendChild(stage());
    vi.advanceTimersByTime(16_000);
    expect(held()).toBe(true);
    sky.remove();
    vi.advanceTimersByTime(1_000);
    expect(held()).toBe(false);
  });
});
