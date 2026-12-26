// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { QUESTION_STAGE_SCRIPT } from "./question-stage-script";

/** Runs the script the root layout puts in the head, on a fresh page at an address, and says whether it held the page back for the stage. */
function holds(address: string) {
  delete document.documentElement.dataset.questionStage;
  document.head.replaceChildren();
  window.history.replaceState(null, "", address);
  new Function(QUESTION_STAGE_SCRIPT)();
  return "questionStage" in document.documentElement.dataset;
}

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
