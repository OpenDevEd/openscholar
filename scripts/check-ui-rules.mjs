#!/usr/bin/env node

// The UI rules agents kept breaking, checked on every .ts, .tsx and .css file
// under app/ and components/, on the .tsx files under lib/ and hooks/, and on
// the copy in messages/ and content/. Each problem names the fix. A line that needs an exception says why on the line before it:
//
//   // ui-rules-allow: <rule> -- <reason>
//
// animation-clash: an element that is animated (a CSS animation class or
// Framer props) must not also transition opacity or transform. The two fight
// over the same property: Firefox then jumps back and forth as an animation
// ends, and a Framer layout animation wobbles. Tailwind's bare `transition`
// covers opacity and transform too, so only explicit property lists are safe
// on animated elements. Shared `components/ui` parts name the properties they
// transition, so animating one is safe. A `before:` or `after:` class styles
// another box. A class string or `cn(...)` call that clashes by itself is
// reported where it is written; a constant from the same file is read where
// className uses it; and each stylesheet rule is checked the same way. new-el
// runs the same rules (tools/uiRules.ts); keep them in step.
//
// raw-primitive, coolify, entity-name and country-flag are OpenScholar's own:
// new-el has no shared components/ui layer, never names its host, and has its
// own country and author parts.
//
// entity-name: an author, institution, funder, journal or topic printed as bare
// text leaves out the hover card, page and filter the app has for it. A name
// inside a link, button, hover card or menu item already does something.
// country-flag: a country printed by name or code has its flag beside it.
//
// icon-top: an icon, avatar or cover beside a title with a line under it starts
// at the title's top. A row that centres its items floats the picture between
// the lines and moves it when the text wraps. `self-start` on the picture keeps
// it on the title's line, and changes nothing while the picture is the taller
// of the two. A picture after the text, such as a chevron, may stay centred.
// A switch or checkbox on either side of such a title sits at its top too.
// new-el runs the same rule (tools/uiRules.ts); keep them in step.
//
// collapse-gap: a part that opens and closes by its height (`Opening`, or a
// motion element that animates its height to 0) takes no room when closed. A
// parent's gap, space-y or divide-y line still sits beside it until it leaves,
// then goes in one frame, so the close ends in a jump. The part takes the space
// off with a negative margin and carries it as padding inside, or sits in a
// parent with no spacing.
//
// step-nav: a publishing step's NextButton goes in StepNav's `next`
// (components/reports/form.tsx), which keeps Back and the way on in one row at
// the foot of the step. Footers built by hand let a message or the sidebar's
// height push Next off Back's row or leave a gap under the buttons.

import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
// TypeScript 7 ships no JavaScript API until 7.1, so this script parses with TypeScript 6.
import ts from "typescript6";

// The utilities that move opacity or transform. Bare `transition` and
// `transition-all` cover both; an arbitrary list counts when it names one.
// Every animation counts, the built-in spin, pulse, ping and bounce too.
const BROAD_TRANSITION = /(?:^|[\s"'`])(?:[\w-]+:)*transition(?:-all)?(?=$|[\s"'`])/;
const MOVING = new Set(["opacity", "transform", "translate", "scale", "rotate", "all"]);
const PSEUDO_ELEMENTS = new Set(["before", "after", "placeholder", "file", "marker", "selection", "first-letter", "first-line", "backdrop"]);
/** A class without its variants and important mark: `hover:transition-opacity!` is `transition-opacity`. */
const utility = (token) => (token.split(":").at(-1) ?? "").replace(/^!|!$/g, "");
/** The box a class styles: the element, or a pseudo-element its variants name (`before:`). */
const box = (token) => token.split(":").slice(0, -1).find((variant) => PSEUDO_ELEMENTS.has(variant)) ?? "";
function transitionsMovement(token) {
  const name = utility(token);
  const list = name.match(/^transition-\[(.+)\]$/)?.[1];
  if (list) return list.split(",").some((property) => MOVING.has(property.trim()));
  return /^transition(-all|-opacity|-transform)?$/.test(name);
}
const animates = (token) => /^(fade-enter|animate-[\w[\]-]+)$/.test(utility(token)) && utility(token) !== "animate-none";
/** The classes of a class list, grouped by the box they style. */
function boxes(classes) {
  const groups = new Map();
  for (const token of classes.split(/[\s"'`{}()]+/).filter(Boolean)) groups.set(box(token), [...(groups.get(box(token)) ?? []), token]);
  return groups;
}
/** Whether one box both animates and transitions opacity or transform; Framer props animate the element itself. */
const clashes = (classes, framer) => [...boxes(classes)].some(([target, tokens]) => tokens.some(transitionsMovement) && ((framer && target === "") || tokens.some(animates)));
// The helpers that join their arguments into one class list; cva and tv take alternatives instead.
const JOINERS = new Set(["cn", "clsx", "cx", "twMerge", "classNames"]);
const joins = (node) => ts.isCallExpression(node) && ts.isIdentifier(node.expression) && JOINERS.has(node.expression.text);
/** A class list written as one value: a string, a template, or a call joining classes. */
const classValue = (node) => ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateExpression(node) || joins(node);
// The words of a CSS transition that name no property.
const TIMING = /^(ease(-in|-out|-in-out)?|linear|step-start|step-end|allow-discrete|normal|-?[\d.]+m?s)$/;
/** Whether one item of a `transition` shorthand moves opacity or transform; an item that names no property transitions all. */
function cssItemMoves(item) {
  const words = item.split(/\s+/).filter((word) => word && !TIMING.test(word));
  return words.length === 0 || words.some((word) => MOVING.has(word));
}
/** The declaration of these properties that applies: a later one wins unless an earlier one is !important. Its value comes without the !important. */
function cascade(declarations, properties) {
  let applied;
  let important = false;
  for (const [property, value] of declarations.filter(([name]) => properties.includes(name))) {
    const strong = /!important\s*$/i.test(value);
    if (strong || !important) applied = [property, value.replace(/!important\s*$/i, "").trim()];
    important ||= strong;
  }
  return applied;
}
/** A comma-separated CSS list; functions go first, so the commas inside cubic-bezier() don't split it. */
const cssList = (value) => value.replace(/[\w-]+\([^)]*\)/g, " ").split(",").map((item) => item.trim());
/** Whether a CSS animation or transition declaration animates, or moves opacity or transform. */
const cssAnimates = (animation) => !!animation && cssList(animation[1]).some((item) => item !== "" && !/(^|\s)none(\s|$)/i.test(item));
const cssMoves = (transition) => !!transition && cssList(transition[1]).some((item) => (transition[0] === "transition" ? cssItemMoves(item) : MOVING.has(item)));
// `transition`, `transition-colors` or `transition-[opacity]`; `transition-discrete` and `transition-normal` set behaviour, not properties.
const TRANSITION_UTILITY = /^transition(?!-(none|discrete|normal)$)(-|$)/;
const APPLIED_NONE = { "animate-none": ["animation", "none"], "transition-none": ["transition-property", "none"] };
/** What one `@apply` utility sets, as the cascade sees it: an animation, or the properties a transition covers. */
function appliedValue(token) {
  const name = utility(token);
  if (animates(token)) return ["animation", name];
  if (TRANSITION_UTILITY.test(name)) return ["transition-property", transitionsMovement(token) ? "all" : "color"];
  return APPLIED_NONE[name];
}
/** What one `@apply` utility declares, !important when it or the whole directive carries the mark. */
function appliedDeclaration(token, directiveImportant) {
  const declaration = appliedValue(token);
  const important = directiveImportant || /^!|!$/.test(token.split(":").at(-1) ?? "");
  return declaration && important ? [declaration[0], `${declaration[1]} !important`] : declaration;
}
/** The state or screen variants a utility applies under (`hover:`, `md:`); pseudo-elements are its box instead. */
const scope = (token) =>
  token
    .split(":")
    .slice(0, -1)
    .filter((variant) => !PSEUDO_ELEMENTS.has(variant))
    .join(":");
/** The declarations an `@apply` list makes, each keyed by the box it styles and the variants it applies under. */
function applyList(list) {
  const tokens = list.split(/\s+/).filter(Boolean);
  // `@apply a b !important` makes every utility in it important.
  const important = tokens.includes("!important");
  return tokens.flatMap((token) => {
    const declaration = token === "!important" ? undefined : appliedDeclaration(token, important);
    return declaration ? [[`${box(token)}|${scope(token)}`, declaration]] : [];
  });
}
// One rule's declarations, in source order, for each box and variant they
// apply under; `@apply` utilities join where they're written. A variant
// (`hover:animate-none`) adds to its box's own declarations, never replaces
// them outside that state.
function ruleDeclarations(body) {
  const scopes = new Map([["|", []]]);
  const add = (key, declaration) => scopes.set(key, [...(scopes.get(key) ?? []), declaration]);
  for (const part of body.split(";").map((piece) => piece.trim())) {
    const applied = part.match(/^@apply\s+([\s\S]+)$/)?.[1];
    const [name, ...value] = part.split(":");
    if (applied) for (const [key, declaration] of applyList(applied)) add(key, declaration);
    else if (value.length) add("|", [name.trim().toLowerCase(), value.join(":").trim()]);
  }
  // A state applies on top of every less specific state of its box: `dark:hover:` adds to `dark:` and to the base.
  // Each box is also checked with each pair of its states together, unless they can never hold at once.
  const variantsOf = (key) => key.split("|")[1].split(":").filter(Boolean);
  const boxOf = (key) => key.split("|")[0];
  const within = (key, variants) =>
    [...scopes]
      .filter(([other]) => boxOf(other) === boxOf(key) && variantsOf(other).every((variant) => variants.includes(variant)))
      .sort(([a], [b]) => variantsOf(a).length - variantsOf(b).length)
      .flatMap(([, declarations]) => declarations);
  const keys = [...scopes.keys()];
  return keys.flatMap((key) =>
    keys
      .filter((other) => boxOf(other) === boxOf(key))
      .map((other) => [...new Set([...variantsOf(key), ...variantsOf(other)])])
      .filter(compatible)
      .map((variants) => within(key, variants)),
  );
}
// Variants that never hold at once; a breakpoint never holds with its `max-` form either.
const EXCLUSIVE = [
  ["motion-safe", "motion-reduce"],
  ["portrait", "landscape"],
  ["ltr", "rtl"],
  ["dark", "light"],
  ["enabled", "disabled"],
  ["required", "optional"],
  ["valid", "invalid"],
  ["user-valid", "user-invalid"],
  ["in-range", "out-of-range"],
];
/** Whether variants can all hold at once, as `dark:` and `hover:` do when the page is dark and hovered. */
const compatible = (variants) =>
  !EXCLUSIVE.some(([a, b]) => variants.includes(a) && variants.includes(b)) && !variants.some((variant) => variants.includes(`max-${variant}`));
/** Whether one box of a CSS rule, in any state, both animates and transitions opacity or transform. */
const cssClashes = (body) =>
  ruleDeclarations(body).some(
    (declarations) => cssAnimates(cascade(declarations, ["animation", "animation-name"])) && cssMoves(cascade(declarations, ["transition", "transition-property"])),
  );
/** Each CSS rule's own declarations, without the rules nested in it, and where its brace opens. */
function cssRules(text) {
  const rules = [];
  const open = [];
  for (let index = 0; index < text.length; index++) {
    const parent = open.at(-1);
    if (text[index] === "{") {
      // The text since the parent's last declaration is the nested rule's selector.
      if (parent) parent.body = parent.body.replace(/[^;]*$/, "");
      open.push({ start: index, body: "" });
    } else if (text[index] === "}") {
      rules.push(...open.splice(-1));
      if (open.length) open[open.length - 1].body += ";";
    } else if (parent) parent.body += text[index];
  }
  return rules;
}
/** The names a declaration or parameter binds, through destructuring. */
const boundNames = (name) => (ts.isIdentifier(name) ? [name.text] : name.elements.flatMap((element) => (ts.isOmittedExpression(element) ? [] : boundNames(element.name))));
/** The variable a block declares under this name, if any. */
const declares = (block, name) =>
  block.statements.flatMap((statement) => (ts.isVariableStatement(statement) ? [...statement.declarationList.declarations] : [])).find((declaration) => boundNames(declaration.name).includes(name));
/** The value an identifier's variable starts with, found as scopes resolve it; a parameter or a destructured name has none. */
function declarationOf(node) {
  for (let scope = node.parent; scope; scope = scope.parent) {
    if (ts.isFunctionLike(scope) && scope.parameters.some((parameter) => boundNames(parameter.name).includes(node.text))) return undefined;
    const declaration = ts.isBlock(scope) || ts.isSourceFile(scope) ? declares(scope, node.text) : undefined;
    if (declaration) return declaration;
  }
  return undefined;
}
/** The value an identifier's variable starts with; a parameter or a destructured name has none. */
function declaredValue(node) {
  const declaration = declarationOf(node);
  return declaration && ts.isIdentifier(declaration.name) ? declaration.initializer : undefined;
}
/** An expression without `( )`, `as`, `satisfies` or `!` around it. */
const unwrap = (node) => (ts.isParenthesizedExpression(node) || ts.isAsExpression(node) || ts.isSatisfiesExpression(node) || ts.isNonNullExpression(node) ? unwrap(node.expression) : node);
/** The value of the same-file constant an identifier reads, when it can hold classes. */
function constantValue(node) {
  const readsVariable = ts.isIdentifier(node) && !((ts.isPropertyAccessExpression(node.parent) || ts.isPropertyAssignment(node.parent)) && node.parent.name === node);
  const initializer = readsVariable ? declaredValue(node) : undefined;
  const value = initializer && unwrap(initializer);
  return value && (classValue(value) || ts.isConditionalExpression(value) || ts.isBinaryExpression(value) || ts.isIdentifier(value)) ? value : undefined;
}
// ponytail: past 64 combinations the lists merge into one, which can report a clash between exclusive branches.
const MAX_LISTS = 64;
const capped = (lists) => {
  const unique = [...new Set(lists)];
  return unique.length > MAX_LISTS ? [[...new Set(unique.join(" ").split(/\s+/))].join(" ")] : unique;
};
// `motion.div`, or `m.div` inside LazyMotion.
const MOTION_TAG = /^(motion|m)\./;
const FRAMER_PROPS = new Set(["initial", "animate", "exit", "layout", "layoutId", "variants", "whileHover", "whileTap", "whileInView", "whileFocus", "whileDrag"]);
// The `uppercase` utility with variants or the important mark (`sm:uppercase`,
// `uppercase!`), looked for only where classes are written so prose that says
// "uppercase" passes; and the CSS declaration anywhere.
const UPPERCASE_CLASS = /(?:^|[\s:!])!?uppercase!?(?=$|[\s"'`])/;
const UPPERCASE_CSS = /text-transform\s*:\s*uppercase/i;
// grid-scroll: a grid that scrolls, with no columns of its own. Its one automatic column grows to the widest line
// that won't wrap, so `truncate` inside never applies and the box scrolls sideways (new-el #880). new-el runs the
// same rule (tools/uiRules.ts); keep them in step.
const GRID_CLASS = /(?:^|[\s:!])!?grid!?(?=$|[\s"'`])/;
const SCROLL_CLASS = /(?:^|[\s:!])!?overflow(?:-[xy])?-(?:auto|scroll)!?(?=$|[\s"'`])/;
// Columns on the grid itself at every width: a variant (sm:, [&>div]:) leaves it unconstrained somewhere.
const COLUMNS_CLASS = /(?:^|[\s"'`])!?grid-cols-/;
// shortcut: one class string at a time, so a grid and its overflow split across cn() arguments pass; read the joined list if that happens.
const scrollsWithoutColumns = (classes) => GRID_CLASS.test(classes) && SCROLL_CLASS.test(classes) && !COLUMNS_CLASS.test(classes);
const CLASS_HELPERS = new Set(["cn", "cva", "clsx", "cx", "twMerge", "tv", "classNames"]);
const CLASS_NAMES = /(class(name)?(es|s)?|styles?|variants?|texttransform)$/i;
// The characters, and the entities JSX text keeps undecoded.
const DOT = /[·•]|&(?:middot|bull|#183|#x0*b7|#8226|#x2022);/i;
// A short status label ("Loading", "Loading author profile..."), not a sentence that mentions loading.
const LOADING = /^loading\b[^.!?]{0,40}(…|\.\.\.)?$/i;
// The translation functions: `t`, and `tc` or `tUI` for a second namespace.
const TRANSLATE = /^t([a-z]|[A-Z]\w*)?$/;
const TRANSLATION_APIS = new Set(["useTranslations", "getTranslations"]);
/** Whether an expression makes a translator: `useTranslations(...)`, or `await getTranslations(...)`. */
function translationFactory(node) {
  const value = node && unwrap(node);
  const call = value && (ts.isAwaitExpression(value) ? unwrap(value.expression) : value);
  return !!call && ts.isCallExpression(call) && ts.isIdentifier(call.expression) && TRANSLATION_APIS.has(call.expression.text);
}
// next-intl's ways to read a message besides calling the translator: `t.rich("key")`, `t.markup("key")`, `t.raw("key")`.
const TRANSLATION_METHODS = new Set(["rich", "markup", "raw"]);
/** Whether a called expression translates: named like `t`, `tc` or `tUI`, bound to a translation factory, one called directly, or one of its message methods. */
function translates(callee) {
  if (ts.isPropertyAccessExpression(callee)) return TRANSLATION_METHODS.has(callee.name.text) && translates(callee.expression);
  if (!ts.isIdentifier(callee)) return translationFactory(callee);
  return TRANSLATE.test(callee.text) || translationFactory(declaredValue(callee));
}
// The libraries components/ui wraps. Importing one anywhere else rebuilds a
// dialog, popover or picker the app already has.
const PRIMITIVE = /^(radix-ui|@radix-ui\/.+|vaul|cmdk)$/;
const COOLIFY = /coolify/i;
// Names the app can act on, read from `author.name`, `authors[0].display_name` or `authorName`.
const ENTITY_HOLDER = /^(author|authorship|institution|funder|journal|topic)s?$/i;
const ENTITY_FIELD = new Set(["name", "display_name", "displayName"]);
const ENTITY_VARIABLE = /^(author|institution|funder|journal|topic)Name$/;
// Elements that already make what they hold do something.
const ACTIONABLE = /^(a|button|Link|FilterName|CommandItem|SelectItem|DropdownMenuItem)$|(Link|Button|Trigger|HoverCard)$/;
// A country by name or code, and the helpers that turn a code into a name.
const COUNTRY = /^country(Name|Code|_name|_code)?$/;
const COUNTRY_NAMERS = new Set(["getRegionDisplayName", "regionName"]);
const COUNTRY_FLAG = /^Country(Filter)?Flag$/;
// Attributes whose words people read or hear.
const SPOKEN = new Set(["placeholder", "aria-label", "aria-description", "title", "alt", "label", "description"]);

// A picture beside text: an icon, an avatar, a cover or an image.
const PICTURE = /^(img|Image|PaperCover|PublicationCover)$|(Icon|Avatar|Flag|Tile)$/;
// A control that sits beside its label: a switch, a checkbox or a radio.
const CONTROL = /^(Switch|Checkbox|RadioGroupItem)$/;
const PICTURE_VALUE = /^(icon|avatar|cover|logo|picture|image)$|(Icon|Avatar|Cover|Logo)$/;
// Where icons come from: the app's own set re-exports lucide-react's.
const ICON_MODULE = /^(@\/components\/icons(\/.*)?|lucide-react|@hugeicons\/.+|@solar-icons\/.+)$/;
// The tags that take a line of their own.
const BLOCK_TAG = /^(p|div|h[1-6]|ul|ol|dl|section|header|footer)$/;
/** Whether a class list holds this utility with no variant: `items-center`, not `sm:items-center`. */
const hasUtility = (list, name) => list.split(/[\s"'`{}()]+/).includes(name);
const SR_ONLY = /(?:^|[\s"'`])sr-only(?=$|[\s"'`])/;
const allowed = (line, rule) => new RegExp(`ui-rules-allow:\\s*${rule}\\s+--\\s*\\S`).test(line ?? "");

const FIX = {
  "animation-clash": "animates and transitions opacity or transform; put the animation on a wrapper, or transition only colours, borders and shadows.",
  uppercase: "no uppercase labels; build hierarchy with weight, size and colour.",
  "native-title": "native title tooltip; use TooltipHint or Tooltip from components/ui/tooltip and keep the name in aria-label.",
  "dot-separator": "no dot separators; use spacing, a divider or an icon.",
  initials: "AvatarFallback shows an icon when there is no photo, never initials or text (see IdentityAvatar and AuthorAvatar).",
  "loading-text": "no \"Loading\" text; show the shared Spinner, or hold the final size until the data is there.",
  "raw-primitive": "raw primitive import; use the shared part in components/ui (Dialog, Popover, Command), or add what is missing there.",
  coolify: "\"Coolify\" is our hosting tool, not something people see; say what is happening instead.",
  "entity-name": "a name people can act on is bare text; use AuthorHoverCard, InstitutionHoverCard or TopicHoverCard, or a link or filter (see FilterName).",
  "country-flag": "a country is named without its flag; put CountryFlag from components/ui/country-flag before it.",
  "icon-top": "an icon, picture, switch or checkbox is centred beside a title with a line under it; put self-start on it, with the margin that centres it on a text-sm line: mt-0.5 on a size-4 icon, mt-px on a Switch, mt-0.75 on a small one.",
  "grid-scroll": "a scrolling grid with no columns sizes its column to its widest unwrapped line and scrolls sideways; add grid-cols-[minmax(0,1fr)] (or its real columns).",
  "collapse-gap": "a part that collapses to no height sits in a parent with a gap, space-y or divide-y, which stays beside it until it leaves and then jumps away; give it a negative margin the size of that space (-mt-3 in a gap-3) with the same padding inside, DIVIDED_ROW in a divided list, or move the spacing into the children's own margins.",
  "step-nav": "a step's NextButton sits outside StepNav; pass it as StepNav's next, with Back as onBack (components/reports/form.tsx), so both share the step's bottom row.",
};

/** Every string in a messages file, with the key that holds it. */
const strings = (value, key) =>
  typeof value === "string" ? [[key, value]] : value && typeof value === "object" ? Object.entries(value).flatMap(([inner, child]) => strings(child, inner)) : [];

// The message keys that are Loading labels, so a translated label is caught
// where it is rendered. A key counts only when every message of that name is
// one, since the namespace a call reads from isn't known here.
const english = strings(JSON.parse(readFileSync("messages/en-US.json", "utf8")), "");
const loadingMessage = ([, value]) => LOADING.test(value.trim());
const otherKeys = new Set(english.filter((message) => !loadingMessage(message)).map(([key]) => key));
const loadingKeys = new Set(english.filter((message) => loadingMessage(message) && !otherKeys.has(message[0])).map(([key]) => key));

function files(dir, extensions) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) return files(file, extensions);
    return extensions.some((extension) => file.endsWith(extension)) ? [file] : [];
  });
}

function check(file) {
  const text = readFileSync(file, "utf8");
  const lines = text.split("\n");
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const found = [];
  const shared = file.startsWith(path.join("components", "ui") + path.sep);
  // The class lists each constant adds, read once.
  const constantLists = new Map();
  // What a logical operator can give: `a && b` gives b or nothing, `a || b` and `a ?? b` give one side.
  const logicalLists = (node, seen) => {
    const kind = node.operatorToken.kind;
    if (kind === ts.SyntaxKind.AmpersandAmpersandToken) return capped([...classLists(node.right, seen), ""]);
    if (kind !== ts.SyntaxKind.BarBarToken && kind !== ts.SyntaxKind.QuestionQuestionToken) return undefined;
    return capped([...classLists(node.left, seen), ...classLists(node.right, seen)]);
  };
  // The class lists a constant adds. One that clashes by itself is reported where it is written, so it adds none here.
  const listsOfConstant = (value, seen) => {
    if (seen.has(value)) return [""];
    if (!constantLists.has(value)) {
      const lists = classLists(value, new Set([...seen, value]));
      constantLists.set(value, classValue(value) && lists.some((list) => clashes(list, false)) ? [""] : lists);
    }
    return constantLists.get(value);
  };
  // Every class list a className can produce: the two sides of `a ? b : c`
  // never apply together, and a same-file constant adds the classes it holds.
  const classLists = (node, seen = new Set()) => {
    if (!node) return [""];
    if (ts.isConditionalExpression(node)) return capped([...classLists(node.whenTrue, seen), ...classLists(node.whenFalse, seen)]);
    const logical = ts.isBinaryExpression(node) ? logicalLists(node, seen) : undefined;
    if (logical) return logical;
    const value = constantValue(node);
    if (value) return listsOfConstant(value, seen);
    const children = node.getChildren(source);
    if (children.length === 0) return [node.getText(source)];
    return children.reduce((lists, child) => {
      const texts = classLists(child, seen);
      return capped(lists.flatMap((list) => texts.map((text) => `${list} ${text}`)));
    }, [""]);
  };
  // Whether a class value clashes by itself, wherever it is used.
  const clashesAlone = (node) => classValue(node) && classLists(node, new Set([node])).some((list) => clashes(list, false));
  // Whether a node is part of a larger class list: an element's className, a joining call, or a template.
  const insideClassList = (node) => {
    for (let parent = node.parent; parent && !ts.isSourceFile(parent); parent = parent.parent) {
      if (joins(parent) || ts.isTemplateExpression(parent) || (ts.isJsxAttribute(parent) && parent.name.getText(source) === "className")) return true;
    }
    return false;
  };
  const report = (node, rule) => {
    const line = source.getLineAndCharacterOfPosition(node.getStart(source)).line;
    if (allowed(lines[line - 1], rule)) return;
    found.push(`${file}:${line + 1} ${rule}: ${FIX[rule]}`);
  };
  // Whether a string sits where classes are written: a className, a class
  // helper's arguments, or a variable or property named for classes or styles.
  const classContext = (node) => {
    for (let parent = node.parent; parent && !ts.isSourceFile(parent); parent = parent.parent) {
      if (ts.isJsxAttribute(parent) && parent.name.getText(source) === "className") return true;
      if (ts.isCallExpression(parent) && ts.isIdentifier(parent.expression) && CLASS_HELPERS.has(parent.expression.text)) return true;
      if ((ts.isVariableDeclaration(parent) || ts.isPropertyAssignment(parent)) && CLASS_NAMES.test(parent.name.getText(source))) return true;
    }
    return false;
  };
  // Whether a value passes through this parent on its way to being rendered: `a && b` shows only b, a is its condition.
  const passesThrough = (parent, child) => {
    if (ts.isParenthesizedExpression(parent) || ts.isAsExpression(parent) || ts.isSatisfiesExpression(parent) || ts.isNonNullExpression(parent)) return true;
    if (ts.isConditionalExpression(parent)) return parent.condition !== child;
    if (!ts.isBinaryExpression(parent)) return false;
    if (parent.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken) return parent.right === child;
    return [ts.SyntaxKind.BarBarToken, ts.SyntaxKind.QuestionQuestionToken].includes(parent.operatorToken.kind);
  };
  // The node a value lands in once it passes through parentheses, type assertions and conditions.
  const destination = (node) => {
    let child = node;
    let parent = node.parent;
    while (parent && passesThrough(parent, child)) {
      child = parent;
      parent = parent.parent;
    }
    return parent;
  };
  // Whether a value is rendered as a JSX child, directly or through a condition.
  const renderedInJsx = (node) => {
    const target = destination(node);
    return !!target && ts.isJsxExpression(target) && !ts.isJsxAttribute(target.parent);
  };
  // The statement directly in the file that holds a node: properties are matched by name only within it.
  const topLevel = (node) => {
    let current = node;
    while (current.parent && !ts.isSourceFile(current.parent)) current = current.parent;
    return current;
  };
  // The key a rendered property is matched by: its object's variable when the object is written into one
  // (`const config = { label }`), otherwise its name within the top-level declaration, for an object a function returns.
  const propertyKey = (holder, name) => (ts.isVariableDeclaration(holder) ? `variable ${holder.pos}:${name}` : `top ${topLevel(holder).pos}:${name}`);
  const objectHolder = (object) => {
    const target = destination(object);
    return target && ts.isVariableDeclaration(target) ? target : object;
  };
  const readObjectHolder = (access) => {
    const base = unwrap(access.expression);
    const declaration = ts.isIdentifier(base) ? declarationOf(base) : undefined;
    const value = declaration?.initializer && unwrap(declaration.initializer);
    return declaration && value && ts.isObjectLiteralExpression(value) ? declaration : access;
  };
  // What the file renders as text: `{status}` marks the variable `status` (and any it was copied from),
  // `{config.label}` the property `label` in that top-level declaration. Screen-reader-only text marks nothing.
  let rendered;
  const renderedValues = () => {
    if (rendered) return rendered;
    rendered = { variables: new Set(), properties: new Set() };
    const markVariable = (identifier) => {
      for (let declaration = declarationOf(identifier); declaration && !rendered.variables.has(declaration); ) {
        rendered.variables.add(declaration);
        const value = declaration.initializer && unwrap(declaration.initializer);
        declaration = value && ts.isIdentifier(value) ? declarationOf(value) : undefined;
      }
    };
    const collect = (node) => {
      const visible = (ts.isIdentifier(node) || ts.isPropertyAccessExpression(node)) && renderedInJsx(node) && !screenReaderOnly(node);
      if (visible && ts.isIdentifier(node) && !ts.isPropertyAccessExpression(node.parent)) markVariable(node);
      if (visible && ts.isPropertyAccessExpression(node)) rendered.properties.add(propertyKey(readObjectHolder(node), node.name.text));
      ts.forEachChild(node, collect);
    };
    collect(source);
    return rendered;
  };
  // The variable or property a value is assigned to after its declaration: `status = value`, `config.label = value`.
  const assignedTo = (target, node) => {
    if (!ts.isBinaryExpression(target) || target.operatorToken.kind !== ts.SyntaxKind.EqualsToken) return undefined;
    let child = node;
    while (child.parent && child.parent !== target) child = child.parent;
    if (target.right !== child) return undefined;
    const left = unwrap(target.left);
    if (ts.isIdentifier(left)) return declarationOf(left);
    return ts.isPropertyAccessExpression(left) ? propertyKey(readObjectHolder(left), left.name.text) : undefined;
  };
  // Whether a value is shown as text: rendered as a JSX child, or held in a variable or property the file renders.
  const shown = (node) => {
    const target = destination(node);
    if (!target) return false;
    if (ts.isJsxExpression(target)) return !ts.isJsxAttribute(target.parent);
    if (ts.isVariableDeclaration(target)) return renderedValues().variables.has(target);
    if (ts.isPropertyAssignment(target)) return renderedValues().properties.has(propertyKey(objectHolder(target.parent), target.name.getText(source)));
    const assigned = assignedTo(target, node);
    return typeof assigned === "string" ? renderedValues().properties.has(assigned) : !!assigned && renderedValues().variables.has(assigned);
  };
  // Whether a string is the key of a translation call, `t("loading")`, whose message is a Loading label.
  const translatedLoading = (node) => {
    const call = node.parent;
    if (!ts.isStringLiteral(node) || !ts.isCallExpression(call) || call.arguments[0] !== node) return false;
    return translates(call.expression) && loadingKeys.has(node.text.split(".").at(-1)) && shown(call);
  };
  // Whether a node sits in an element only screen readers get, in every class its condition can give, where a Loading label names a spinner.
  const screenReaderOnly = (node) => {
    for (let parent = node.parent; parent && !ts.isSourceFile(parent); parent = parent.parent) {
      if (!ts.isJsxElement(parent)) continue;
      const className = parent.openingElement.attributes.properties.find((attribute) => ts.isJsxAttribute(attribute) && attribute.name.getText(source) === "className");
      // `not-sr-only` under any variant shows the text again, as `sr-only md:not-sr-only` does on wide screens.
      return classLists(className?.initializer).every((list) => SR_ONLY.test(list) && !/not-sr-only/.test(list));
    }
    return false;
  };
  // Whether what a node renders can hold text: words, or a value that isn't JSX.
  const rendersText = (node) => {
    if (ts.isJsxText(node)) return node.text.trim() !== "";
    if (ts.isJsxElement(node) || ts.isJsxFragment(node)) return node.children.some(rendersText);
    if (ts.isJsxSelfClosingElement(node)) return false;
    if (ts.isJsxExpression(node)) return !!node.expression && rendersText(node.expression);
    if (ts.isParenthesizedExpression(node)) return rendersText(node.expression);
    if (ts.isConditionalExpression(node)) return rendersText(node.whenTrue) || rendersText(node.whenFalse);
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken) return rendersText(node.right);
    if (ts.isBinaryExpression(node) && [ts.SyntaxKind.BarBarToken, ts.SyntaxKind.QuestionQuestionToken].includes(node.operatorToken.kind)) return rendersText(node.left) || rendersText(node.right);
    return !(node.kind === ts.SyntaxKind.NullKeyword || node.kind === ts.SyntaxKind.FalseKeyword || (ts.isIdentifier(node) && node.text === "undefined"));
  };
  // The words an attribute holds when they are written out: `label="…"` or `label={"…"}`.
  const written = (initializer) => {
    const value = initializer && ts.isJsxExpression(initializer) ? initializer.expression : initializer;
    return value && (ts.isStringLiteral(value) || ts.isNoSubstitutionTemplateLiteral(value)) ? value.text : "";
  };
  // The last name in an expression: `paper.author` is `author`, `authors[0]` is `authors`.
  const lastName = (node) => {
    const value = unwrap(node);
    if (ts.isIdentifier(value)) return value.text;
    if (ts.isPropertyAccessExpression(value)) return value.name.text;
    return ts.isElementAccessExpression(value) ? lastName(value.expression) : "";
  };
  // Whether a node is inside StepNav's `next`.
  const inStepNav = (node) => {
    for (let parent = node.parent; parent && !ts.isSourceFile(parent); parent = parent.parent) {
      if (ts.isJsxAttribute(parent) && parent.name.getText(source) === "next" && parent.parent.parent.tagName.getText(source) === "StepNav") return true;
    }
    return false;
  };
  // The JSX elements and fragments around a node, nearest first.
  const jsxAround = (node) => {
    const elements = [];
    for (let parent = node.parent; parent && !ts.isSourceFile(parent); parent = parent.parent) if (ts.isJsxElement(parent) || ts.isJsxFragment(parent)) elements.push(parent);
    return elements;
  };
  const hasFlag = (node) => ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) && COUNTRY_FLAG.test(node.tagName.getText(source))) || !!ts.forEachChild(node, (child) => hasFlag(child) || undefined);
  const shownAsText = (node) => renderedInJsx(node) && !screenReaderOnly(node);
  // ponytail: a flag counts within three elements of the name, so a far-off flag can pass; a whole-file check would pass more.
  const missingFlag = (node) => !jsxAround(node).slice(0, 3).some(hasFlag);
  // The icons this file imports, which are named for what they show (`CreditCard`), not `…Icon`.
  const icons = new Set(
    source.statements.flatMap((statement) =>
      ts.isImportDeclaration(statement) && ICON_MODULE.test(statement.moduleSpecifier.text) && statement.importClause?.namedBindings && ts.isNamedImports(statement.importClause.namedBindings)
        ? statement.importClause.namedBindings.elements.map((element) => element.name.text)
        : [],
    ),
  );
  // A JSX element, or a value passed in to render (`{icon}`, `{subtitle}`), which has no tag or classes of its own.
  const jsx = (node) => ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node);
  const opening = (element) => (ts.isJsxElement(element) ? element.openingElement : element);
  const tagOf = (element) => (jsx(element) ? opening(element).tagName.getText(source) : "");
  const classesOf = (element) => {
    const attribute = jsx(element) ? opening(element).attributes.properties.find((property) => ts.isJsxAttribute(property) && property.name.getText(source) === "className") : undefined;
    return attribute ? classLists(attribute.initializer) : [""];
  };
  // What a child can render, through conditions: `a ? <X /> : <Y />` gives both, `a && <X />` gives X, `{icon}` gives itself.
  const renderable = (node) => {
    if (jsx(node)) return [node];
    if (ts.isJsxExpression(node)) return node.expression ? renderable(node.expression) : [];
    if (ts.isParenthesizedExpression(node)) return renderable(node.expression);
    if (ts.isConditionalExpression(node)) return [...renderable(node.whenTrue), ...renderable(node.whenFalse)];
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken) return renderable(node.right);
    return ts.isIdentifier(node) || ts.isPropertyAccessExpression(node) || ts.isCallExpression(node) ? [node] : [];
  };
  // An element's children, each as what it can render; text renders none.
  // A fragment's children count as the element's own: `<>{label}<Switch /></>` is two parts.
  const flatten = (children) => children.flatMap((child) => (ts.isJsxFragment(child) ? flatten([...child.children]) : [child]));
  const slots = (element) => (ts.isJsxElement(element) ? flatten([...element.children]).map(renderable).filter((slot) => slot.length > 0) : []);
  // A picture, a value named for one (`{icon}`, `{avatar}`), or a tile around one picture (`<span className="flex size-9 …"><CreditCard /></span>`).
  const isPicture = (element) => {
    if (!jsx(element)) return (ts.isIdentifier(element) || ts.isPropertyAccessExpression(element)) && PICTURE_VALUE.test(lastName(element));
    const tag = tagOf(element);
    if (PICTURE.test(tag) || icons.has(tag) || /\.icon$/.test(tag)) return true;
    const inner = slots(element);
    return /^[a-z]/.test(tag) && inner.length === 1 && inner[0].every(isPicture);
  };
  const takesLine = (element) => BLOCK_TAG.test(tagOf(element)) || classesOf(element).some((list) => ["block", "flex", "grid"].some((name) => hasUtility(list, name)));
  // Text that runs to a second line: a title with a line under it, stacked by a column or by elements that take a line each.
  const stacks = (element) => {
    if (!ts.isJsxElement(element)) return false;
    const lists = classesOf(element);
    if (lists.some((list) => hasUtility(list, "truncate"))) return false;
    const column = lists.some((list) => hasUtility(list, "flex-col") || /(^|\s)space-y-/.test(list));
    if (!column && lists.some((list) => hasUtility(list, "flex") || hasUtility(list, "inline-flex"))) return false;
    return slots(element).filter((slot) => column || slot.some(takesLine)).length >= 2;
  };
  // A row of a set height keeps its text centred however it is aligned, so self-start there would lift the picture off
  // the text instead; it is left alone. `height: auto` sets nothing.
  const setHeight = (element) =>
    classesOf(element).every((list) => /(^|[\s"'`])h-(\d|\[)/.test(list)) ||
    opening(element).attributes.properties.some(
      (property) => ts.isJsxAttribute(property) && property.name.getText(source) === "style" && /\bheight\s*:(?!\s*["'`]?auto\b)/.test(property.initializer?.getText(source) ?? ""),
    );
  // A row that centres its items at any screen size (`items-center`, `sm:items-center`), unless it is a column there.
  const centresRow = (element) =>
    classesOf(element).some((list) => {
      const tokens = list.split(/[\s"'`{}()]+/);
      const row = !hasUtility(list, "flex-col") || tokens.some((token) => utility(token) === "flex-row");
      return row && tokens.some((token) => utility(token) === "items-center");
    }) && !setHeight(element);
  const anchored = (element) => classesOf(element).every((list) => hasUtility(list, "self-start"));
  // The picture that leads a centred row whose text after it stacks; a picture after the text, such as a chevron, may stay centred.
  const floatingPicture = (row) => {
    const children = slots(row);
    const at = children.findIndex((slot) => slot.some(isPicture));
    const pictures = at < 0 ? [] : children[at].filter(isPicture);
    return pictures.length > 0 && !pictures.every(anchored) && children.slice(at + 1).some((slot) => slot.some(stacks)) ? pictures[0] : undefined;
  };
  // A switch or checkbox beside its stacked label, before or after it. A row with more parts, such as a
  // model's price and meter, keeps them all centred on one line, so the control stays with them.
  const floatingControl = (row) => {
    const children = slots(row);
    if (children.length !== 2) return undefined;
    const at = children.findIndex((slot) => slot.some((element) => CONTROL.test(tagOf(element))));
    const controls = at < 0 ? [] : children[at].filter((element) => CONTROL.test(tagOf(element)));
    return controls.length > 0 && !controls.every(anchored) && children[1 - at].some(stacks) ? controls[0] : undefined;
  };
  // A value that can be 0: `0`, `"0px"`, or either side of a condition.
  const canBeZero = (node) => {
    const value = unwrap(node);
    if (ts.isNumericLiteral(value)) return Number(value.text) === 0;
    if (ts.isStringLiteral(value) || ts.isNoSubstitutionTemplateLiteral(value)) return /^0(px)?$/.test(value.text);
    return ts.isConditionalExpression(value) && (canBeZero(value.whenTrue) || canBeZero(value.whenFalse));
  };
  // An animation target whose own `height` (not one inside `transition`) can be 0.
  const heightGoesToZero = (node) => {
    const value = unwrap(node);
    if (ts.isConditionalExpression(value)) return heightGoesToZero(value.whenTrue) || heightGoesToZero(value.whenFalse);
    return ts.isObjectLiteralExpression(value) && value.properties.some((property) => ts.isPropertyAssignment(property) && (ts.isIdentifier(property.name) || ts.isStringLiteral(property.name)) && property.name.text === "height" && canBeZero(property.initializer));
  };
  // A part that collapses by its height: `Opening` (not `across`), or a motion element whose height animates to 0.
  const attributesOf = (element) => opening(element).attributes.properties.filter(ts.isJsxAttribute);
  const collapses = (element) => {
    const tag = tagOf(element);
    if (tag === "Opening") return !attributesOf(element).some((attribute) => attribute.name.getText(source) === "across");
    return MOTION_TAG.test(tag) && attributesOf(element).some((attribute) => ["initial", "animate", "exit"].includes(attribute.name.getText(source)) && attribute.initializer && ts.isJsxExpression(attribute.initializer) && !!attribute.initializer.expression && heightGoesToZero(attribute.initializer.expression));
  };
  // The element that lays a part out: the nearest one around it, past fragments and AnimatePresence.
  const layoutParent = (element) => jsxAround(element).find((around) => ts.isJsxElement(around) && tagOf(around) !== "AnimatePresence");
  // popLayout on the AnimatePresence that runs a part's exit takes it out of the flow, so nothing is left to jump.
  const pops = (element) => {
    const presence = jsxAround(element).find((around) => ts.isJsxElement(around) && tagOf(around) === "AnimatePresence");
    return !!presence && /\bmode=["{]*["']popLayout/.test(opening(presence).getText(source));
  };
  // Space a parent puts between stacked children; zero spaces nothing.
  const spacing = (token) => (/^(gap|gap-y|space-y)-[^x]/.test(token) && !/-0$/.test(token)) || (/^divide-y(-|$)/.test(token) && token !== "divide-y-0");
  // LIST (components/settings/parts.tsx) is the shared divided list, imported where it's used.
  const spacesChildren = (element) =>
    /\bLIST\b/.test(attributesOf(element).find((attribute) => attribute.name.getText(source) === "className")?.getText(source) ?? "") ||
    classesOf(element).some((list) => {
      const tokens = list.split(/[\s"'`{}()]+/).map(utility);
      const row = (tokens.includes("flex") || tokens.includes("inline-flex")) && !tokens.includes("flex-col") && !tokens.includes("flex-col-reverse");
      return tokens.some((token) => spacing(token) && !(row && /^gap-/.test(token)));
    });
  // A negative margin at every width, on the element itself: `md:-mt-3` leaves narrow screens out, `after:-mt-3` styles another box.
  const takesSpaceOff = (element) => classesOf(element).some((list) => list.split(/[\s"'`{}()]+/).some((token) => /^!?-m[tby]-/.test(token))) || /DIVIDED_ROW/.test(attributesOf(element).find((attribute) => attribute.name.getText(source) === "className")?.getText(source) ?? "");
  const readsValue = (node) => ts.isPropertyAccessExpression(node) || (ts.isIdentifier(node) && !(ts.isPropertyAccessExpression(node.parent) && node.parent.name === node));
  const namesEntity = (node) => (ts.isPropertyAccessExpression(node) ? ENTITY_FIELD.has(node.name.text) && ENTITY_HOLDER.test(lastName(node.expression)) : false) || ENTITY_VARIABLE.test(lastName(node));
  const visit = (node) => {
    if (classValue(node) && !insideClassList(node) && clashesAlone(node)) report(node, "animation-clash");
    if (readsValue(node) && shownAsText(node)) {
      if (namesEntity(node) && !jsxAround(node).some((element) => ts.isJsxElement(element) && ACTIONABLE.test(element.openingElement.tagName.getText(source)))) report(node, "entity-name");
      if (COUNTRY.test(lastName(node)) && missingFlag(node)) report(node, "country-flag");
    }
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && COUNTRY_NAMERS.has(node.expression.text) && shownAsText(node) && missingFlag(node)) report(node, "country-flag");
    if (ts.isImportDeclaration(node) && !shared && PRIMITIVE.test(node.moduleSpecifier.text)) report(node, "raw-primitive");
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)) {
      if (UPPERCASE_CSS.test(node.text) || (UPPERCASE_CLASS.test(node.text) && classContext(node))) report(node, "uppercase");
      if (scrollsWithoutColumns(node.text) && classContext(node)) report(node, "grid-scroll");
      if (DOT.test(node.text)) report(node, "dot-separator");
      const whole = ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node);
      if (((whole && LOADING.test(node.text.trim()) && shown(node)) || translatedLoading(node)) && !screenReaderOnly(node)) report(node, "loading-text");
      if (whole && COOLIFY.test(node.text) && shown(node)) report(node, "coolify");
    }
    // The written parts of an interpolated string, never the names it interpolates.
    if (ts.isTemplateExpression(node) && [node.head, ...node.templateSpans.map((span) => span.literal)].some((part) => COOLIFY.test(part.text)) && shown(node)) report(node, "coolify");
    if (ts.isJsxText(node)) {
      if (DOT.test(node.text)) report(node, "dot-separator");
      if (COOLIFY.test(node.text)) report(node, "coolify");
      if (LOADING.test(node.text.trim()) && !screenReaderOnly(node)) report(node, "loading-text");
    }
    const floating = ts.isJsxElement(node) && centresRow(node) ? (floatingPicture(node) ?? floatingControl(node)) : undefined;
    if (floating) report(floating, "icon-top");
    if (jsx(node) && collapses(node) && !takesSpaceOff(node) && !pops(node)) {
      const parent = layoutParent(node);
      if (parent && spacesChildren(parent)) report(node, "collapse-gap");
    }
    if (ts.isJsxElement(node) && node.openingElement.tagName.getText(source) === "AvatarFallback") {
      if (node.children.some(rendersText)) report(node, "initials");
    }
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const tag = node.tagName.getText(source);
      if (tag === "NextButton" && !inStepNav(node)) report(node, "step-nav");
      let classes = [""];
      let framer = false;
      let style = "";
      let title = null;
      for (const attribute of node.attributes.properties) {
        if (!ts.isJsxAttribute(attribute)) continue;
        const name = attribute.name.getText(source);
        if (name === "className") classes = classLists(attribute.initializer);
        if (name === "style" && attribute.initializer) style = attribute.initializer.getText(source);
        // A prop set to a literal false (`layout={false}`) turns its animation off.
        const switchedOff = attribute.initializer && ts.isJsxExpression(attribute.initializer) && attribute.initializer.expression?.kind === ts.SyntaxKind.FalseKeyword;
        if (FRAMER_PROPS.has(name) && MOTION_TAG.test(tag) && !switchedOff) framer = true;
        if (name === "title") title = attribute;
        if (SPOKEN.has(name) && COOLIFY.test(written(attribute.initializer))) report(attribute, "coolify");
        if (tag === "AvatarFallback" && name === "children" && attribute.initializer && rendersText(attribute.initializer)) report(attribute, "initials");
      }
      if (classes.some((list) => clashes(list, framer))) report(node, "animation-clash");
      // Built-in elements only; an iframe's title is its accessible name, and
      // the hidden Z3988 spans carry citation data for Zotero.
      const coins = tag === "span" && classes.every((list) => /(?:^|[\s"'`])Z3988(?=$|[\s"'`])/.test(list)) && /display:\s*["']none["']/.test(style);
      if (title && /^[a-z]/.test(tag) && tag !== "iframe" && !coins) report(title, "native-title");
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

const scanLines = (paths, pattern, rule, fix) =>
  paths.flatMap((file) => {
    const lines = readFileSync(file, "utf8").split("\n");
    return lines.flatMap((line, index) => (pattern.test(line) && !allowed(lines[index - 1], rule) ? [`${file}:${index + 1} ${rule}: ${fix}`] : []));
  });
// Shared parts name what they transition, so animating any of them is safe.
const broad = scanLines(files("components/ui", [".tsx"]), BROAD_TRANSITION, "animation-clash", "a shared part uses transition or transition-all; name the properties it transitions.");
const cssFiles = [...files("app", [".css"]), ...files("components", [".css"])];
const stylesheets = scanLines(cssFiles, UPPERCASE_CSS, "uppercase", FIX.uppercase);
const stylesheetClashes = cssFiles.flatMap((file) => {
  const text = readFileSync(file, "utf8");
  const lines = text.split("\n");
  // Comments blanked with their newlines kept, so a brace in one can't open a rule.
  const plain = text.replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, " "));
  return cssRules(plain)
    .filter((rule) => cssClashes(rule.body))
    .map((rule) => plain.slice(0, rule.start).split("\n").length)
    .sort((a, b) => a - b)
    .filter((line) => !allowed(lines[line - 2], "animation-clash"))
    .map((line) => `${file}:${line} animation-clash: ${FIX["animation-clash"]}`);
});

const COPY_RULES = [
  ["dot-separator", DOT],
  ["coolify", COOLIFY],
];
// Copy shown in the app lives in messages/. Values are read decoded, so an
// escaped \u00b7 counts too; the line is the one that holds the key.
const copy = files("messages", [".json"]).flatMap((file) => {
  const text = readFileSync(file, "utf8");
  const lines = text.split("\n");
  return strings(JSON.parse(text), "").flatMap(([key, value]) =>
    COPY_RULES.filter(([, pattern]) => pattern.test(value)).map(([rule]) => `${file}:${lines.findIndex((line) => line.includes(`"${key}"`)) + 1} ${rule}: ${FIX[rule]}`),
  );
});

// The legal pages are Markdown rendered as written.
const legal = scanLines(files("content", [".md"]), COOLIFY, "coolify", FIX.coolify);

const scanned = [...files("components", [".ts", ".tsx"]), ...files("app", [".ts", ".tsx"]), ...files("lib", [".tsx"]), ...files("hooks", [".tsx"])];
const problems = scanned.flatMap(check).concat(broad, stylesheets, stylesheetClashes, copy, legal);
if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log("UI rules hold: no animation clashes, uppercase labels, native title tooltips, dot separators, initials, Loading text, raw primitives, host names, dead names, countries without flags, icons or switches centred beside two lines, scrolling grids without columns, collapsing parts beside a parent's gap or step footers outside StepNav.");
