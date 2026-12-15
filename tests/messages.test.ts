// Every language has every message the English pages have. A message a language lacks shows its key on the page
// ("publishReports.flow.unfinishedOwn", i18n/request.ts `getMessageFallback`), and one that names an argument the page
// doesn't give fails to format.
import { readFileSync } from "node:fs";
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

/** The ICU arguments a message takes, with a plural's or select's own and those its branches use. */
function argumentsOf(message: string): string[] {
  const names = new Set<string>();
  let at = 0;
  const text = (): void => {
    while (at < message.length && message[at] !== "}") {
      if (message[at] === "{") argument();
      else at++;
    }
  };
  const argument = (): void => {
    const close = message.slice(at + 1).search(/[,}]/u) + at + 1;
    names.add(message.slice(at + 1, close).trim());
    at = close;
    if (message[at] === ",") {
      const kind = message.slice(at + 1).match(/^\s*(\w+)\s*,?/u);
      at += 1 + (kind?.[0].length ?? 0);
      if (kind && ["plural", "select", "selectordinal"].includes(kind[1]!)) {
        // Each branch: a selector, then its text in braces.
        while (at < message.length && message[at] !== "}") {
          if (message[at] === "{") {
            at++;
            text();
          }
          at++;
        }
      } else at = message.indexOf("}", at);
    }
    at++;
  };
  text();
  return [...names].sort();
}

const english = flatten(read("en-GB"));

describe.each(locales.filter((locale) => locale !== "en-GB"))("%s", (locale) => {
  const own = flatten(read(locale));

  it("has every message the English pages have", () => {
    expect([...english.keys()].filter((key) => !own.has(key))).toEqual([]);
  });

  // A language may leave an argument out, as one that doesn't inflect does a plural's count; it may not use one the
  // page doesn't give.
  it("uses only the arguments its English is given", () => {
    const unknown = [...english]
      .filter(([key, text]) => own.has(key) && argumentsOf(own.get(key)!).some((name) => !argumentsOf(text).includes(name)))
      .map(([key]) => key);
    expect(unknown).toEqual([]);
  });
});

it("reads an argument inside a plural's branch", () => {
  expect(argumentsOf("{count, plural, one {# report in {name}} other {# reports}} at {host}")).toEqual(["count", "host", "name"]);
  expect(argumentsOf("{seconds, plural, =0 {Opening it now} other {In # seconds}}")).toEqual(["seconds"]);
});
