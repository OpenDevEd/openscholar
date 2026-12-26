import { describe, expect, it } from "vitest";
import { wordRuns } from "./word-runs";

/** Each run's words, a run in the other direction marked with it. */
const read = (question: string, base?: "ltr" | "rtl") =>
  wordRuns(question.split(" ").map((text) => ({ text })), base).map((run) => (run.dir ? `${run.dir}[${run.words.map((w) => w.text).join(" ")}]` : run.words[0]!.text));

describe("a question's words in the runs a browser sets them in", () => {
  it("keeps every word of a question in one direction in the row's own order", () => {
    expect(read("هل تحسن الوجبات المدرسية")).toEqual(["هل", "تحسن", "الوجبات", "المدرسية"]);
    expect(read("does tutoring help")).toEqual(["does", "tutoring", "help"]);
  });

  it("keeps a stretch in the other direction together, in its own direction", () => {
    expect(read("هل يفيد Vitamin D في علاج الكساح؟")).toEqual(["هل", "يفيد", "ltr[Vitamin D]", "في", "علاج", "الكساح؟"]);
    expect(read("do school meals الوجبات المدرسية help")).toEqual(["do", "school", "meals", "rtl[الوجبات المدرسية]", "help"]);
  });

  it("takes in what has no direction of its own only between words of the stretch, or a number after a left-to-right one", () => {
    expect(read("هل يفيد Vitamin - D في")).toEqual(["هل", "يفيد", "ltr[Vitamin - D]", "في"]);
    expect(read("هل يفيد Vitamin D - في")).toEqual(["هل", "يفيد", "ltr[Vitamin D]", "-", "في"]);
    expect(read("هل يقلل COVID 19 من")).toEqual(["هل", "يقلل", "ltr[COVID 19]", "من"]);
  });

  it("starts in the direction of its first word that has one, or the one it is set in", () => {
    expect(read("2020 هل Vitamin")).toEqual(["2020", "هل", "ltr[Vitamin]"]);
    expect(read("هل يفيد Vitamin D في", "ltr")).toEqual(["rtl[هل يفيد]", "Vitamin", "D", "rtl[في]"]);
  });
});
