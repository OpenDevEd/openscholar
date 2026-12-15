// What every page loads. The root layout's imports go to every visitor, signed in or not, so a heavy module one of
// them reaches is paid for on the sign-in page and on each paper a search engine sends someone to. Measured on
// 2026-12-05 on the sign-in page: the assistant's chat brought 670 KB of compressed script, the topic catalog 86 KB,
// and a language's translations were 120 KB of every page's HTML.
//
// Each of those now loads when it is used: the chat for someone signed in (components/assistant/lazy-panel.tsx), the
// catalog when a topic's card is asked for (components/entity-cards.tsx), the translations as a script of their own
// (components/i18n/locale-messages.tsx). This fails when the root layout reaches one of them again through imports
// that load with the page, and prints the imports that bring it there. An `import()` loads later, so it isn't followed.
// Run with `npm run check:page-weight`.

import { readFileSync } from "node:fs";
import path from "node:path";
// TypeScript 7 ships no JavaScript API until 7.1, so this script parses with TypeScript 6.
import ts from "typescript6";

const root = path.resolve(import.meta.dirname, "..");
const options = ts.parseJsonConfigFileContent(ts.readConfigFile(path.join(root, "tsconfig.json"), ts.sys.readFile).config, ts.sys, root).options;

type Deferred = { name: string; is: (file: string) => boolean; instead: string };
const replies: Deferred = { name: "assistant reply rendering", is: (file) => /^components\/assistant\/(reply-body|steps)\.tsx$/.test(file), instead: "loadReplies in components/assistant/panel.tsx" };
/** What must wait until it is used, and where to load it. */
const HEAVY: Deferred[] = [
  replies,
  { name: "the profile setup form", is: (file) => file === "components/profile/profile-setup.tsx", instead: "components/profile/profile-setup-gate.tsx" },
  { name: "the assistant's chat", is: (file) => file === "components/assistant/panel.tsx", instead: "components/assistant/lazy-panel.tsx" },
  { name: "the topic catalog", is: (file) => file === "lib/topics/openalex-topics.json", instead: "an `import()` where a topic's name or place is needed, as components/entity-cards.tsx does" },
  { name: "a language's translations", is: (file) => /^messages\/[^/]+\.json$/.test(file), instead: "components/i18n/locale-messages.tsx" },
  { name: "the shared items page", is: (file) => file === "components/workspaces/shared.tsx", instead: "lib/workspaces/use-waiting-invitations.ts for the sidebar count or components/workspaces/guest-access.tsx for guest roles" },
  { name: "the model settings map", is: (file) => file === "components/settings/model-map.tsx", instead: "lib/motion.ts for the easing constant" },
  { name: "paper filters and hover cards", is: (file) => file === "components/papers/paper-entities.tsx", instead: "components/people/ror-link.tsx for an institution link" },
];

/** The project files a module imports as it loads: `import` and `export … from`, not types and not `import()`. */
function imports(file: string) {
  if (!/\.tsx?$/.test(file)) return [];
  const found: string[] = [];
  for (const statement of ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, false).statements) {
    const typeOnly = ts.isImportDeclaration(statement) ? statement.importClause?.isTypeOnly : ts.isExportDeclaration(statement) ? statement.isTypeOnly : true;
    const from = ts.isImportDeclaration(statement) || ts.isExportDeclaration(statement) ? statement.moduleSpecifier : undefined;
    if (typeOnly || !from || !ts.isStringLiteral(from)) continue;
    const resolved = ts.resolveModuleName(from.text, file, options, ts.sys).resolvedModule?.resolvedFileName;
    if (resolved && !resolved.includes("/node_modules/") && !resolved.endsWith(".d.ts")) found.push(resolved);
  }
  return found;
}

// Breadth first so a failure shows a shortest path to the heavy module.
function loadedWith(entry: string) {
  const from = new Map<string, string | null>([[entry, null]]);
  const queue = [entry];
  for (let file = queue.shift(); file; file = queue.shift()) {
    for (const imported of imports(file)) {
      if (from.has(imported)) continue;
      from.set(imported, file);
      queue.push(imported);
    }
  }
  return from;
}

const problems: string[] = [];
// The chat picker uses the model settings helpers. Replies can wait until there's a thread to show.
const entries = { "app/layout.tsx": HEAVY, "components/assistant/panel.tsx": [replies] };
for (const [entry, checks] of Object.entries(entries)) {
  const start = path.join(root, entry);
  const from = loadedWith(start);
  for (const file of from.keys()) {
    if (file === start) continue;
    const heavy = checks.find(({ is }) => is(path.relative(root, file)));
    if (!heavy) continue;
    const chain: string[] = [];
    for (let step: string | null = file; step; step = from.get(step) ?? null) chain.unshift(path.relative(root, step));
    problems.push(`${heavy.name} loads with ${entry}:\n    ${chain.join("\n    > ")}\n  Load it through ${heavy.instead}.`);
  }
  console.log(`Page weight: ${entry} loads ${from.size} project files.`);
}
if (problems.length) {
  console.error(`A module loads before it's needed.\n\n  ${problems.join("\n\n  ")}`);
  process.exit(1);
}
console.log(`All ${Object.values(entries).flat().length} import checks passed.`);
