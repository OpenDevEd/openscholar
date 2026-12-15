// Every language has every message the English pages have. A message a language lacks shows its key on the page
// ("publishReports.flow.unfinishedOwn", i18n/request.ts `getMessageFallback`), and one that doesn't parse, or names an
// argument the page doesn't give, fails to format.
import { readFileSync } from "node:fs";
import { parse, TYPE, type MessageFormatElement } from "@formatjs/icu-messageformat-parser";
import { describe, expect, it } from "vitest";
import { locales } from "@/i18n/config";

type Messages = { [key: string]: string | Messages };

const read = (locale: string): Messages => JSON.parse(readFileSync(new URL(`../messages/${locale}.json`, import.meta.url), "utf8"));

function flatten(messages: Messages, prefix = ""): Map<string, string> {
  const out = new Map<string, string>();
  for (const [key, value] of Object.entries(messages)) {
    if (typeof value === "string") out.set(prefix + key, value);
    else for (const [inner, text] of flatten(value, `${prefix}${key}.`)) out.set(inner, text);
  }
  return out;
}

/** The arguments and tags a message takes, with those inside its plural, select and tag branches. */
function argumentsOf(message: string): string[] {
  const names = new Set<string>();
  const walk = (elements: MessageFormatElement[]): void => {
    for (const element of elements) {
      if (element.type === TYPE.literal || element.type === TYPE.pound) continue;
      names.add(element.value);
      if (element.type === TYPE.plural || element.type === TYPE.select) for (const option of Object.values(element.options)) walk(option.value);
      if (element.type === TYPE.tag) walk(element.children);
    }
  };
  walk(parse(message));
  return [...names].sort();
}

const unparsed = (messages: Map<string, string>) =>
  [...messages].filter(([, text]) => {
    try {
      parse(text);
      return false;
    } catch {
      return true;
    }
  });

const english = flatten(read("en-GB"));

describe.each(locales)("%s", (locale) => {
  const own = flatten(read(locale));

  it("has only messages that parse", () => {
    expect(unparsed(own).map(([key]) => key)).toEqual([]);
  });

  if (locale === "en-GB") return;

  it("has every message the English pages have", () => {
    expect([...english.keys()].filter((key) => !own.has(key))).toEqual([]);
  });

  // A language may leave an argument out, as one that doesn't inflect does a plural's count; it may not use one the
  // page doesn't give.
  it("uses only the arguments its English is given", () => {
    const broken = new Set(unparsed(own).map(([key]) => key));
    const unknown = [...english]
      .filter(([key, text]) => own.has(key) && !broken.has(key) && argumentsOf(own.get(key)!).some((name) => !argumentsOf(text).includes(name)))
      .map(([key]) => key);
    expect(unknown).toEqual([]);
  });
});

it("reads the arguments inside a plural's branches and a tag", () => {
  expect(argumentsOf("{count, plural, one {# report in {name}} other {# reports}} at <b>{host}</b>")).toEqual(["b", "count", "host", "name"]);
  expect(argumentsOf("{seconds, plural, =0 {Opening it now} other {In # seconds}}")).toEqual(["seconds"]);
});
