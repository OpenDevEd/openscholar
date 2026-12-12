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

/** What must not load with every page, and where it loads instead. */
const HEAVY: { name: string; is: (file: string) => boolean; instead: string }[] = [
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

// Breadth first from the root layout, so the chain printed for a module is a shortest one.
const layout = path.join(root, "app/layout.tsx");
const from = new Map<string, string | null>([[layout, null]]);
const queue = [layout];
for (let file = queue.shift(); file; file = queue.shift()) {
  for (const imported of imports(file)) {
    if (from.has(imported)) continue;
    from.set(imported, file);
    queue.push(imported);
  }
}

const problems = [...from.keys()].flatMap((file) => {
  const heavy = HEAVY.find(({ is }) => is(path.relative(root, file)));
  if (!heavy) return [];
  const chain: string[] = [];
  for (let step: string | null = file; step; step = from.get(step) ?? null) chain.unshift(path.relative(root, step));
  return [`${heavy.name} loads with every page:\n    ${chain.join("\n    > ")}\n  Load it through ${heavy.instead}.`];
});

if (problems.length) {
  console.error(`Every page would load something only some pages use.\n\n  ${problems.join("\n\n  ")}`);
  process.exit(1);
}
console.log(`Page weight: the root layout loads ${from.size} project files. All ${HEAVY.length} import checks passed.`);
