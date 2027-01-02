/**
 * Draft model and rules for the configuration page.
 *
 * The page keeps one draft object built from the saved section rows. The
 * rules here decide which sections changed, which have problems, and what
 * gets sent to `saveDraftSections`. Limits, choices and defaults come from
 * the pinned runtime schema so nothing is written by hand twice.
 *
 * Two lists matter: the cards the page shows (`PAGE_SECTION_KEYS`) and the
 * runtime rows they write (`ROW_KEYS`). A card can write more than one row
 * (Contact & legal writes `contact`, `email` and `legal`) and a row can be
 * shared by cards (the Navigation card owns `features.navbarSearch`).
 */

import { AI_PROVIDER, PLATFORM_FEATURE_KEYS } from "./ai";
import { DEFAULT_THEME_COLOURS } from "./theme";
import schema from "./generated/library-config.client.schema.json";
import {
  HTTPS_URL,
  type LinkDraft,
  type LinkProblem,
  linkPayload,
  linkProblems,
  readLink,
} from "./links";
import { resolveSchemaPointer } from "./section-registry";
import { DEFAULT_ZOTERO_PUBLISH_TAGS, type ZoteroPdfPublishing, type ZoteroSourceEntry } from "@/convex/zotero/sourceEntry";
import {
  collectionSourceKey,
  type EvidenceSourceEntry,
  type OpenAlexSourceEntry,
  type OpenScholarCollectionSourceEntry,
  SCREENING_GRADES,
  type ScreeningGrade,
  type SourceScreeningSettings,
} from "./sources";
import {
  TAG_RULE_KEYS,
  type TagRuleKey,
  type TagRules,
  blockedPublishTags,
  pdfPublishingIssue,
  tagRuleIssue,
} from "@/components/evidence-libraries/configuration/sections/tag-rules";
import { isHandEntered } from "./home-people";

export type SectionRow = { sectionKey: string; payload: unknown };

/** Cards this version of the page shows, in rail order. */
export const PAGE_SECTION_KEYS = [
  "identity",
  "theme",
  "institutions",
  "home",
  "navigation",
  "footer",
  "contact",
  "collections",
  "search",
  "citations",
  "features",
  "sources",
  "ai",
  "languages",
  "analytics",
] as const;
export type PageSectionKey = (typeof PAGE_SECTION_KEYS)[number];

/** Runtime rows the page writes. */
const ROW_KEYS = [
  "identity",
  "theme",
  "institutions",
  "navigation",
  "features",
  "footer",
  "contact",
  "email",
  "notifications",
  "legal",
  "collections",
  "search",
  "filters",
  "topics",
  "sources",
  "content",
  "citations",
  "exports",
  "localization",
  "analytics",
  "ai",
  "home",
] as const;
type RowKey = (typeof ROW_KEYS)[number];

export type SectionState = "complete" | "edited" | "attention";

type SectionProblem =
  | "nameMissing"
  | "shortNameMissing"
  | "badColour"
  | "institutionName"
  | LinkProblem
  | "footerTitle"
  | "socialUrl"
  | "funderName"
  | "funderUrl"
  | "takedownRecipient"
  | "contactRecipient"
  | "notificationSchedule"
  | "contactEmail"
  | "phone"
  | "legalUrl"
  | "searchScopes"
  | "defaultScope"
  | "featuredInstitution"
  | "sourcesLabel"
  | "tagFilters"
  | "tagRules"
  | "pdfPublishing"
  | "featureDependency"
  | "languages"
  | "posthog"
  | "posthogUiHost"
  | "consentVersion"
  | "google"
  | "aiKey"
  | "aiModel"
  | "aiModelUnknown"
  | "legalText"
  | "homeStepName"
  | "homeLimit";

/* ------------------------------------------------------------------ */
/* Schema facts                                                        */
/* ------------------------------------------------------------------ */

function schemaNode(pointer: string): Record<string, unknown> {
  const node = resolveSchemaPointer(schema, pointer);
  if (!node || typeof node !== "object") {
    throw new Error(`Configuration schema is missing ${pointer}`);
  }
  return node as Record<string, unknown>;
}

function schemaNumber(pointer: string, key: "maxLength" | "maxItems"): number {
  const value = schemaNode(pointer)[key];
  if (typeof value !== "number") {
    throw new Error(`Configuration schema has no ${key} at ${pointer}`);
  }
  return value;
}

function schemaBoolean(pointer: string, key: "default"): boolean {
  const value = schemaNode(pointer)[key];
  if (typeof value !== "boolean") {
    throw new Error(`Configuration schema has no boolean ${key} at ${pointer}`);
  }
  return value;
}

function schemaDefault(pointer: string): string {
  const value = schemaNode(pointer).default;
  if (typeof value !== "string") {
    throw new Error(`Configuration schema has no default at ${pointer}`);
  }
  return value;
}

function schemaPattern(pointer: string): RegExp {
  const value = schemaNode(pointer).pattern;
  if (typeof value !== "string") {
    throw new Error(`Configuration schema has no pattern at ${pointer}`);
  }
  return new RegExp(value);
}

function schemaEnum<T extends string>(pointer: string): readonly T[] {
  const values = schemaNode(pointer).enum;
  if (!Array.isArray(values) || values.length === 0) {
    throw new Error(`Configuration schema has no choices at ${pointer}`);
  }
  return values as T[];
}

export { AI_PROVIDER };

/** The consent version every library starts from, as the runtime sets it. */
export const CONSENT_POLICY_VERSION_DEFAULT = schemaNode(
  "/analytics/consentPolicyVersion",
).default as number;

export const SCHEMA_LIMITS = {
  identity: {
    name: schemaNumber("/identity/name", "maxLength"),
    shortName: schemaNumber("/identity/shortName", "maxLength"),
    tagline: schemaNumber("/identity/tagline", "maxLength"),
    searchTitle: schemaNumber("/identity/searchTitle", "maxLength"),
    description: schemaNumber("/identity/description", "maxLength"),
  },
  institutions: {
    items: schemaNumber("/institutions", "maxItems"),
    name: schemaNumber("/institutions/*/name", "maxLength"),
  },
  navigation: {
    links: schemaNumber("/navigation/links", "maxItems"),
    children: schemaNumber("/navigation/links/*/children", "maxItems"),
    label: schemaNumber("/navigation/links/*/label", "maxLength"),
  },
  footer: {
    sections: schemaNumber("/footer/sections", "maxItems"),
    sectionTitle: schemaNumber("/footer/sections/*/title", "maxLength"),
    sectionLinks: schemaNumber("/footer/sections/*/links", "maxItems"),
    funders: schemaNumber("/footer/funders", "maxItems"),
    funderName: schemaNumber("/footer/funders/*/name", "maxLength"),
    disclaimer: schemaNumber("/footer/disclaimer", "maxLength"),
    attribution: schemaNumber("/footer/attribution", "maxLength"),
  },
  contact: {
    address: schemaNumber("/contact/address", "maxLength"),
  },
  filters: {
    institutionLabel: schemaNumber("/filters/institution/label", "maxLength"),
    sourcesLabel: schemaNumber("/filters/sources/label", "maxLength"),
    tagFilters: schemaNumber("/filters/tagFilters", "maxItems"),
    tagFilterDefaults: schemaNumber("/filters/tagFilters/*/defaults", "maxItems"),
    tagFilterTag: schemaNumber("/filters/tagFilters/*/options/*/value", "maxLength"),
    tagFilterOptions: schemaNumber("/filters/tagFilters/*/options", "maxItems"),
  },
  home: {
    intro: schemaNumber("/home/intro", "maxLength"),
    statement: schemaNumber("/home/curation/text", "maxLength"),
    steps: schemaNumber("/home/curation/steps", "maxItems"),
    stepTitle: schemaNumber("/home/curation/steps/*/title", "maxLength"),
    stepText: schemaNumber("/home/curation/steps/*/text", "maxLength"),
    figureValue: schemaNumber("/home/curation/steps/*/figure/value", "maxLength"),
    figureLabel: schemaNumber("/home/curation/steps/*/figure/label", "maxLength"),
    team: schemaNumber("/home/team", "maxLength"),
    people: schemaNumber("/home/people", "maxItems"),
    personName: schemaNumber("/home/people/*/name", "maxLength"),
    personTitle: schemaNumber("/home/people/*/title", "maxLength"),
    personLocation: schemaNumber("/home/people/*/location", "maxLength"),
    questions: schemaNumber("/home/questions", "maxItems"),
    question: schemaNumber("/home/questions/*", "maxLength"),
    extraTitle: schemaNumber("/home/extra/title", "maxLength"),
    extra: schemaNumber("/home/extra/text", "maxLength"),
    headings: {
      curation: schemaNumber("/home/headings/curation", "maxLength"),
      team: schemaNumber("/home/headings/team", "maxLength"),
      involvement: schemaNumber("/home/headings/involvement", "maxLength"),
    },
  },
} as const;

export const LOCALES = schemaEnum<
  "en-GB" | "en-US" | "de" | "ar" | "hi" | "fr" | "cn" | "sw" | "pt" | "es" | "af" | "zu"
>("/localization/locales/*");
export type Locale = (typeof LOCALES)[number];
export const EXPORT_FORMATS = ["ris", "bibtex", "atom"] as const;
type ExportFormat = (typeof EXPORT_FORMATS)[number];
const EXPORT_DEFAULTS: Record<ExportFormat, boolean> = {
  ris: schemaBoolean("/exports/ris", "default"),
  bibtex: schemaBoolean("/exports/bibtex", "default"),
  atom: schemaBoolean("/exports/atom", "default"),
};
const POSTHOG_KEY_PATTERN = schemaPattern("/analytics/posthog/key");
const POSTHOG_KEY_MIN_LENGTH = (() => {
  const value = schemaNode("/analytics/posthog/key").minLength;
  if (typeof value !== "number")
    throw new Error("Configuration schema has no PostHog key length");
  return value;
})();
/** A PostHog project key the runtime accepts: `phc_` prefix and the schema's minimum length. */
export const isPosthogKey = (key: string) =>
  POSTHOG_KEY_PATTERN.test(key) && key.length >= POSTHOG_KEY_MIN_LENGTH;
export const MEASUREMENT_ID = schemaPattern("/analytics/google/measurementId");

export const SEARCH_SCOPES = schemaEnum<
  | "title_abstract_author_and_keywords"
  | "title_abstract_and_keywords"
  | "title_and_abstract"
  | "title"
  | "authors"
  | "fields"
  | "documents"
  | "everywhere"
>("/search/scopes/*");
export type SearchScope = (typeof SEARCH_SCOPES)[number];
export const INSTITUTION_MODES = schemaEnum<
  "hidden" | "facet" | "facet-with-featured-value"
>("/filters/institution/mode");
export type InstitutionMode = (typeof INSTITUTION_MODES)[number];
/** The runtime's default scope list: every scope, minus full text when full-text search is off. */
const defaultScopes = (fullText: boolean): SearchScope[] =>
  SEARCH_SCOPES.filter((scope) => fullText || scope !== "documents");
/** An email address the runtime accepts. */
export const EMAIL = schemaPattern("/contact/email");
/** A phone number in international format, as the runtime requires. */
export const PHONE = schemaPattern("/contact/phone");
/** A tag filter's address name the runtime accepts: never the name of one of its search options. */
export const TAG_FILTER_ID = schemaPattern("/filters/tagFilters/*/id");
/** A tag a tag filter can hold: never "*", the address's mark for a filter a reader emptied. */
export const TAG_FILTER_TAG = schemaPattern("/filters/tagFilters/*/options/*/value");

export const THEME_LAYOUTS = schemaEnum<"small" | "wide">("/theme/layout");
type ThemeLayout = (typeof THEME_LAYOUTS)[number];

export const THEME_MODES = schemaEnum<"light" | "dark" | "system">(
  "/theme/defaultMode",
);
type ThemeMode = (typeof THEME_MODES)[number];

export const FONT_FAMILIES = schemaEnum<string>("/theme/fonts/heading/family");
export type FontFamily = (typeof FONT_FAMILIES)[number];

export const SOCIAL_PROVIDERS = schemaEnum<
  "github" | "twitter" | "linkedin" | "youtube" | "bluesky"
>("/footer/socialLinks/*/provider");
export type SocialProvider = (typeof SOCIAL_PROVIDERS)[number];

const COLOUR_KEYS = [
  "accent",
  "tertiary",
  "link",
  "backgroundDark",
  "backgroundLight",
  "cardDark",
  "cardLight",
] as const;
export type ColourKey = (typeof COLOUR_KEYS)[number];

/** Dark mode's own accent, secondary and link. Empty: dark mode uses the light colour. */
export const DARK_COLOUR_KEYS = ["accentDark", "tertiaryDark", "linkDark"] as const;
export type DarkColourKey = (typeof DARK_COLOUR_KEYS)[number];

const colourPattern = schemaNode("/theme/colors/accent").pattern;
if (typeof colourPattern !== "string") {
  throw new Error("Configuration schema has no colour pattern");
}
/** A colour the runtime accepts: #rrggbb or #rrggbbaa. */
export const HEX_COLOUR = new RegExp(colourPattern);

export const THEME_DEFAULTS = {
  layout: schemaDefault("/theme/layout") as ThemeLayout,
  defaultMode: schemaDefault("/theme/defaultMode") as ThemeMode,
  colors: {
    ...DEFAULT_THEME_COLOURS,
    backgroundDark: schemaDefault("/theme/colors/backgroundDark"),
    backgroundLight: schemaDefault("/theme/colors/backgroundLight"),
    cardDark: schemaDefault("/theme/colors/cardDark"),
    cardLight: schemaDefault("/theme/colors/cardLight"),
  } satisfies Record<ColourKey, string>,
  fonts: { heading: "Montserrat", body: "Ubuntu" },
} as const;

/** Every runtime feature switch with its schema default. */
export type FeatureKey = keyof typeof schema.properties.features.properties;
const FEATURE_DEFAULTS = Object.fromEntries(
  Object.entries(schema.properties.features.properties).map(([key, node]) => [
    key,
    (node as { default?: boolean }).default === true,
  ]),
) as Record<FeatureKey, boolean>;
const FEATURE_KEYS = Object.keys(FEATURE_DEFAULTS) as FeatureKey[];

/** `content.openAccessLabel`: which records say whether they are open access. Edited on the Features card. */
export const OPEN_ACCESS_LABELS = schemaEnum<"open" | "both" | "off">("/content/openAccessLabel");
export type OpenAccessLabel = (typeof OPEN_ACCESS_LABELS)[number];
const OPEN_ACCESS_LABEL_DEFAULT = schemaDefault("/content/openAccessLabel") as OpenAccessLabel;

export const HOME_STEP_TYPES = schemaEnum<
  "arrival" | "check" | "publication" | "search" | "sync" | "duplicates" | "fulltext" | "text"
>("/home/curation/steps/*/type");
export type HomeStepType = (typeof HOME_STEP_TYPES)[number];
const HOME_INVOLVEMENT_DEFAULTS = {
  suggestions: schemaBoolean("/home/involvement/suggestions", "default"),
  editors: schemaBoolean("/home/involvement/editors", "default"),
};

/* ------------------------------------------------------------------ */
/* Draft shape                                                         */
/* ------------------------------------------------------------------ */

type IdentityDraft = {
  name: string;
  shortName: string;
  /** The name beside the header logo; off for a logo that already spells it. */
  showName: boolean;
  baseUrl: string;
  tagline: string;
  /** The home page's title in search results; empty keeps the name and tagline. */
  searchTitle: string;
  description: string;
  assets: {
    logoLight: string;
    logoDark: string;
    favicon: string;
    faviconDark: string;
    shareImage: string;
  };
};

export type ThemeDraft = {
  layout: ThemeLayout;
  defaultMode: ThemeMode;
  colors: Record<ColourKey | DarkColourKey, string>;
  fonts: { heading: FontFamily; body: FontFamily };
};

type InstitutionDraft = { id: string; name: string; logoUrl: string };

export type FooterSectionDraft = {
  id: string;
  title: string;
  links: LinkDraft[];
};
export type FunderDraft = {
  id: string;
  name: string;
  logoUrl: string;
  href: string;
};
type FooterDraft = {
  sections: FooterSectionDraft[];
  social: Partial<Record<SocialProvider, string>>;
  funders: FunderDraft[];
  disclaimer: string;
  attribution: string;
  poweredBy: boolean;
};

export type ContactDraft = { email: string; phone: string; address: string };
/** A recipient is null while its switch is off; on and empty is a problem. */
export type EmailDraft = {
  contactRecipient: string | null;
  takedownRecipient: string | null;
};

/**
 * Where a legal page comes from: nothing, uploaded text, or an address
 * elsewhere. Text may be empty while the owner has chosen to upload a file
 * but has not done so yet; nothing is written until the text arrives.
 */
export type LegalSource =
  | { kind: "none" }
  | { kind: "text"; text: string }
  | { kind: "url"; url: string };
export const LEGAL_KEYS = ["privacy", "cookie", "terms"] as const;
export type LegalKey = (typeof LEGAL_KEYS)[number];
type LegalDraft = Record<LegalKey, LegalSource>;

export type SearchDraft = {
  fullText: boolean;
  tags: boolean;
  country: boolean;
  scopes: SearchScope[];
  defaultScope: SearchScope;
};
/** One entry of a tag filter: a tag, or every tag starting with a prefix, which readers see without the prefix. */
export type TagFilterOptionDraft = { value: string; prefix: boolean; label: string };
/** A filter readers tick Zotero tags in, shown as a card or a picker under More filters, with tags ticked at first. */
export type TagFilterDraft = {
  id: string;
  label: string;
  enabled: boolean;
  placement: "card" | "picker";
  options: TagFilterOptionDraft[];
  defaults: string[];
};
export type CollectionsMatch = "any" | "all";

export type FiltersDraft = {
  tagFilters: TagFilterDraft[];
  /** Whether ticked collections show records in any (Or) or all (And) of them, and whether readers can switch. */
  collectionsMatch: { default: CollectionsMatch; readerSwitch: boolean };
  /** The Study types card beside the results. */
  studyTypes: { enabled: boolean };
  institution: { mode: InstitutionMode; label: string; featuredValue: string };
  /** Readers filter by the library's sources, once it has two or more, under this heading. */
  sources: { enabled: boolean; label: string };
  collectionsExpanded: boolean;
  /** Where a study type the AI was less than 60% sure of shows: marked beside its type, or apart as Uncertain. */
  uncertainStudyTypes: (typeof UNCERTAIN_STUDY_TYPES)[number];
  years: { enabled: boolean };
};
const UNCERTAIN_STUDY_TYPES = ["marked", "separate"] as const;
type CollectionDraft = {
  id: string;
  title?: string;
  enabled?: boolean;
  order?: number;
};

type LocalizationDraft = {
  locales: Locale[];
  defaultLocale: Locale;
  detectLocale: boolean;
  localePriority: Locale[];
};
/** PostHog and Google Analytics are independent switches; both may be on. */
export type AnalyticsDraft = {
  posthog: { enabled: boolean; host: string; uiHost: string; key: string };
  google: { enabled: boolean; measurementId: string };
  /** Raising this asks every visitor for consent again. */
  consentPolicyVersion: number;
};

/**
 * The AI card. The switch itself is `features.ai` and the key is never here.
 * `keySaved` says whether the credential store holds an OpenRouter key for
 * this library, so the card can ask for one. It is in no saved row.
 */
type AiDraft = {
  keySaved: boolean;
  models: string[];
  defaultModel: string;
};

/**
 * `editor` is a team member's id; empty shows whoever approved the publication. `icon` is a Hugeicon id; empty shows
 * the type's own icon, or none on a text step. A text step's figure is published only with both its number and label.
 */
export type HomeStepDraft = {
  id: string;
  type: HomeStepType;
  title: string;
  text: string;
  editor: string;
  icon: string;
  figureValue: string;
  figureLabel: string;
};
/** Name and photo are as last seen on the team; the platform refreshes them at publish. */
export type HomePersonDraft = {
  id: string;
  name: string;
  photo: string;
  title: string;
  location: string;
};
export type HomeHeadingKey = "curation" | "team" | "involvement";
export type HomeDraft = {
  intro: string;
  /** `curation.text` */
  statement: string;
  steps: HomeStepDraft[];
  team: string;
  people: HomePersonDraft[];
  /** Always one entry per slot; an empty slot keeps the page's own question. */
  questions: string[];
  /** The item key of the publication the steps follow; empty follows the latest reviewed one. */
  followed: string;
  involvement: { suggestions: boolean; editors: boolean };
  extra: { title: string; text: string };
  headings: Record<HomeHeadingKey, string>;
};

type DigestScheduleDraft = { time: string; timezone: string } & (
  | { frequency: "weekly"; weekday: number }
  | { frequency: "monthly"; dayOfMonth: number }
);

export type ConfigurationDraft = {
  identity: IdentityDraft;
  theme: ThemeDraft;
  institutions: InstitutionDraft[];
  navigation: { links: LinkDraft[] };
  features: Record<FeatureKey, boolean>;
  footer: FooterDraft;
  contact: ContactDraft;
  email: EmailDraft;
  notifications: {
    enabled: boolean;
    /** What a digest covers: publications dated in its period, or added in it. */
    digestCovers: "published" | "added";
    /** When digests were paused, or null while they go out. */
    pausedSince: string | null;
    /** A written digest waits in the library's admin until an Editor or Owner publishes it. */
    approval: boolean;
    /** Readers are told who checked each digest. */
    attribution: boolean;
    schedule: DigestScheduleDraft;
  };
  legal: LegalDraft;
  collections: CollectionDraft[];
  search: SearchDraft;
  filters: FiltersDraft;
  topics: { enabled: boolean };
  sources: EvidenceSourceEntry[];
  /** `content.tags`: which Zotero tags mean hidden, coming soon, and so on. Edited on the Sources card. */
  content: { tags: TagRules; openAccessLabel: OpenAccessLabel };
  citations: { showUrl: boolean };
  /** `exports.<format>`: which download formats the library generates from its records. */
  exports: Record<ExportFormat, boolean>;
  localization: LocalizationDraft;
  analytics: AnalyticsDraft;
  ai: AiDraft;
  home: HomeDraft;
};

/** Feature switches the page shows, in their groups. AI has its own section. */
export const FEATURE_GROUPS = [
  { key: "appearance", features: ["themeSwitcher", "languageSwitcher"] },
  {
    key: "discovery",
    features: [
      "collections",
      "collectionNotes",
      "countryFocus",
      "authorFilter",
      "yearsDropdown",
    ],
  },
  { key: "exports", features: ["downloads", "atomFeed"] },
  { key: "accounts", features: ["readerAccounts"] },
] as const satisfies readonly {
  key: string;
  features: readonly FeatureKey[];
}[];
export type ShownFeature = (typeof FEATURE_GROUPS)[number]["features"][number];

/**
 * Why a feature cannot be on right now, or null. Each rule is one the runtime
 * enforces at load time in new-el `src/config/library-config/schema.ts`
 * lines 1569-1750 (main, 7c269e10); the pinned JSON schema does not carry cross-field rules
 * (`catalogs.validation.crossFieldRulesInJsonSchema` is false).
 */
export type FeatureBlock =
  | { kind: "feature"; feature: ShownFeature }
  | { kind: "search"; option: "country" }
  | { kind: "years" }
  | { kind: "exports" }
  | { kind: "atom" }
  | { kind: "languages" };

export function featureBlock(
  draft: Pick<ConfigurationDraft, "features" | "search" | "filters" | "exports" | "localization">,
  feature: ShownFeature,
): FeatureBlock | null {
  switch (feature) {
    case "collectionNotes":
      // schema.ts:1702 "Collection notes require collections"
      return draft.features.collections
        ? null
        : { kind: "feature", feature: "collections" };
    case "countryFocus":
      // schema.ts:1710 "Country focus requires country search"
      return draft.search.country
        ? null
        : { kind: "search", option: "country" };
    case "yearsDropdown":
      // schema.ts:1726 "Years dropdown requires the years filter"
      return draft.filters.years.enabled ? null : { kind: "years" };
    case "downloads":
      // schema.ts "Downloads require RIS or BibTeX" (new-el 122a7e55)
      return draft.exports.ris || draft.exports.bibtex
        ? null
        : { kind: "exports" };
    case "atomFeed":
      // schema.ts "Atom feed requires the Atom export" (new-el 122a7e55)
      return draft.exports.atom ? null : { kind: "atom" };
    case "languageSwitcher":
      // schema.ts:1595 "Language switcher requires at least two enabled locales"
      return draft.localization.locales.length >= 2
        ? null
        : { kind: "languages" };
    default:
      return null;
  }
}

const SHOWN_FEATURES = FEATURE_GROUPS.flatMap(
  (group) => group.features,
) as ShownFeature[];

/** Turns off every shown feature whose requirement no longer holds. Call after a change that can break one. */
export function settleFeatures(draft: ConfigurationDraft): ConfigurationDraft {
  for (const feature of SHOWN_FEATURES) {
    if (draft.features[feature] && featureBlock(draft, feature))
      draft.features[feature] = false;
  }
  return draft;
}

/**
 * Collections as link targets. `title` is only the owner's own title for
 * the site; a link editor names the rest from the library itself.
 */
export const collectionOptions = (draft: Pick<ConfigurationDraft, "collections">) =>
  draft.collections.map((collection) => ({
    id: collection.id,
    title: collection.title?.trim() ? collection.title : undefined,
  }));

export const newId = (prefix: string) =>
  `${prefix}_${Math.random().toString(36).slice(2, 8)}`;

/* ------------------------------------------------------------------ */
/* Reading saved rows                                                  */
/* ------------------------------------------------------------------ */

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function list(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function text(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function choice<T extends string>(
  value: unknown,
  allowed: readonly T[],
  fallback: T,
): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}

function payloadOf(rows: readonly SectionRow[], sectionKey: string) {
  return rows.find((row) => row.sectionKey === sectionKey)?.payload;
}

function readIdentity(payload: unknown): IdentityDraft {
  const identity = record(payload);
  const assets = record(identity.assets);
  // The light file is the main one and dark mode falls back to it. Older rows
  // could hold only a dark logo or a separate light icon; read them into the
  // same files visitors already see.
  const logoLight = text(assets.logoLight) || text(assets.logoDark);
  const logoDark = text(assets.logoDark);
  const favicon = text(assets.faviconLight) || text(assets.favicon);
  const faviconDark = text(assets.faviconDark) || text(assets.favicon);
  return {
    name: text(identity.name),
    shortName: text(identity.shortName),
    showName: flag(identity.showName, true),
    baseUrl: text(identity.baseUrl),
    tagline: text(identity.tagline),
    searchTitle: text(identity.searchTitle),
    description: text(identity.description),
    assets: {
      logoLight,
      logoDark: logoDark === logoLight ? "" : logoDark,
      favicon,
      faviconDark: faviconDark === favicon ? "" : faviconDark,
      shareImage: text(assets.shareImage),
    },
  };
}

function readFont(value: unknown, fallback: FontFamily): FontFamily {
  const font = record(value);
  return choice(font.family, FONT_FAMILIES, fallback);
}

function readTheme(payload: unknown): ThemeDraft {
  const theme = record(payload);
  const colors = record(theme.colors);
  const fonts = record(theme.fonts);
  return {
    layout: choice(theme.layout, THEME_LAYOUTS, THEME_DEFAULTS.layout),
    defaultMode: choice(
      theme.defaultMode,
      THEME_MODES,
      THEME_DEFAULTS.defaultMode,
    ),
    colors: Object.fromEntries([
      ...COLOUR_KEYS.map((key) => [
        key,
        text(colors[key], THEME_DEFAULTS.colors[key]),
      ]),
      ...DARK_COLOUR_KEYS.map((key) => [key, text(colors[key])]),
    ]) as ThemeDraft["colors"],
    fonts: {
      heading: readFont(fonts.heading, THEME_DEFAULTS.fonts.heading),
      body: readFont(fonts.body, THEME_DEFAULTS.fonts.body),
    },
  };
}

function readInstitutions(payload: unknown): InstitutionDraft[] {
  return list(payload).map((item) => {
    const row = record(item);
    return {
      id: text(row.id) || newId("inst"),
      name: text(row.name),
      logoUrl: text(row.logoUrl),
    };
  });
}

function readLinks(value: unknown, prefix: string): LinkDraft[] {
  return list(value).map((link) => readLink(link, newId(prefix)));
}

function readFeatures(payload: unknown): Record<FeatureKey, boolean> {
  const features = record(payload);
  return Object.fromEntries(
    FEATURE_KEYS.map((key) => [
      key,
      typeof features[key] === "boolean"
        ? features[key]
        : FEATURE_DEFAULTS[key],
    ]),
  ) as Record<FeatureKey, boolean>;
}

function readFooter(payload: unknown): FooterDraft {
  const footer = record(payload);
  const social: FooterDraft["social"] = {};
  for (const entry of list(footer.socialLinks)) {
    const row = record(entry);
    if (SOCIAL_PROVIDERS.includes(row.provider as SocialProvider)) {
      social[row.provider as SocialProvider] = text(row.href);
    }
  }
  return {
    sections: list(footer.sections).map((entry) => {
      const row = record(entry);
      return {
        id: text(row.id) || newId("fs"),
        title: text(row.title),
        links: readLinks(row.links, "fl"),
      };
    }),
    social,
    funders: list(footer.funders).map((entry) => {
      const row = record(entry);
      return {
        id: text(row.id) || newId("fu"),
        name: text(row.name),
        logoUrl: text(row.logoUrl),
        href: text(row.href),
      };
    }),
    disclaimer: text(footer.disclaimer),
    attribution: text(footer.attribution),
    // There is no plan model yet; the credit stays on (owner-rules.ts).
    poweredBy: true,
  };
}

function readContact(payload: unknown): ContactDraft {
  const contact = record(payload);
  return {
    email: text(contact.email),
    phone: text(contact.phone),
    address: text(contact.address),
  };
}

function readRecipient(value: unknown): string | null {
  return typeof value === "string" && value !== "" ? value : null;
}

function readNotifications(
  payload: unknown,
): ConfigurationDraft["notifications"] {
  const value = record(payload);
  const schedule = record(value.schedule);
  const clock = {
    time: text(schedule.time) || "09:00",
    timezone: text(schedule.timezone) || "UTC",
  };
  return {
    enabled: flag(value.enabled, false),
    digestCovers: value.digestCovers === "added" ? "added" : "published",
    pausedSince: text(value.pausedSince) || null,
    approval: flag(value.approval, false),
    attribution: flag(value.attribution, false),
    schedule:
      schedule.frequency === "monthly"
        ? {
            ...clock,
            frequency: "monthly",
            dayOfMonth:
              typeof schedule.dayOfMonth === "number" ? schedule.dayOfMonth : 1,
          }
        : {
            ...clock,
            frequency: "weekly",
            weekday:
              typeof schedule.weekday === "number" ? schedule.weekday : 1,
          },
  };
}

function readEmail(payload: unknown): EmailDraft {
  const email = record(payload);
  return {
    contactRecipient: readRecipient(email.contactRecipient),
    takedownRecipient: readRecipient(email.takedownRecipient),
  };
}

// Runtime field names per legal page: the link and the uploaded text.
const LEGAL_FIELDS: Record<LegalKey, { link: string; markdown: string }> = {
  privacy: { link: "privacyPolicy", markdown: "privacyMarkdown" },
  cookie: { link: "cookiePolicy", markdown: "cookieMarkdown" },
  terms: { link: "termsOfService", markdown: "termsMarkdown" },
};

function readLegal(payload: unknown): LegalDraft {
  const legal = record(payload);
  return Object.fromEntries(
    LEGAL_KEYS.map((key) => {
      const markdown = text(legal[LEGAL_FIELDS[key].markdown]);
      const link = text(legal[LEGAL_FIELDS[key].link]);
      const source: LegalSource = markdown
        ? { kind: "text", text: markdown }
        : HTTPS_URL.test(link)
          ? { kind: "url", url: link }
          : { kind: "none" };
      return [key, source];
    }),
  ) as LegalDraft;
}

function readCollections(payload: unknown): CollectionDraft[] {
  return list(payload).map((entry) => {
    const row = record(entry);
    return compact({
      id: text(row.id),
      title: optional(text(row.title)),
      enabled: typeof row.enabled === "boolean" ? row.enabled : undefined,
      order: typeof row.order === "number" ? row.order : undefined,
    });
  });
}

function flag(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function readSearch(payload: unknown): SearchDraft {
  const search = record(payload);
  const fullText = flag(search.fullText, true);
  const scopes = Array.isArray(search.scopes)
    ? search.scopes.filter((scope): scope is SearchScope =>
        SEARCH_SCOPES.includes(scope),
      )
    : defaultScopes(fullText);
  return {
    fullText,
    tags: flag(search.tags, true),
    country: flag(search.country, true),
    scopes,
    defaultScope: choice(
      search.defaultScope,
      SEARCH_SCOPES,
      scopes[0] ?? SEARCH_SCOPES[0]!,
    ),
  };
}

function readFilters(payload: unknown): FiltersDraft {
  const filters = record(payload);
  const institution = record(filters.institution);
  const sources = record(filters.sources);
  const years = record(filters.years);
  const collectionsMatch = record(filters.collectionsMatch);
  return {
    tagFilters: list(filters.tagFilters).map(readTagFilter),
    collectionsMatch: {
      default: choice(collectionsMatch.default, ["any", "all"] as const, "all"),
      readerSwitch: flag(collectionsMatch.readerSwitch, false),
    },
    studyTypes: { enabled: flag(record(filters.studyTypes).enabled, true) },
    institution: {
      mode: choice(institution.mode, INSTITUTION_MODES, "facet"),
      label: text(
        institution.label,
        schemaDefault("/filters/institution/label"),
      ),
      featuredValue: text(institution.featuredValue),
    },
    sources: {
      enabled: flag(sources.enabled, true),
      label: text(sources.label, schemaDefault("/filters/sources/label")),
    },
    collectionsExpanded: flag(filters.collectionsExpanded, true),
    uncertainStudyTypes: choice(filters.uncertainStudyTypes, UNCERTAIN_STUDY_TYPES, "marked"),
    years: {
      enabled: flag(years.enabled, true),
    },
  };
}

function readTagFilter(value: unknown): TagFilterDraft {
  const filter = record(value);
  return {
    id: text(filter.id),
    label: text(filter.label),
    enabled: flag(filter.enabled, true),
    placement: choice(filter.placement, ["card", "picker"] as const, "card"),
    options: list(filter.options).map((entry) => {
      const option = record(entry);
      return { value: text(option.value), prefix: flag(option.prefix, false), label: text(option.label) };
    }),
    defaults: list(filter.defaults).map((tag) => text(tag)).filter(Boolean),
  };
}

function readTopics(payload: unknown): ConfigurationDraft["topics"] {
  return { enabled: flag(record(payload).enabled, false) };
}

/** A source's screening as saved; none for a source saved before screening, which the library reads as off. */
function readScreening(value: unknown): { screening?: SourceScreeningSettings } {
  if (value === undefined || value === null) return {};
  const screening = record(value);
  return {
    screening: {
      enabled: flag(screening.enabled, false),
      subject: text(screening.subject),
      // The library keeps "not about it" out when nothing is said.
      keptOut: screening.keptOut === undefined
        ? ["not-about"]
        : list(screening.keptOut).filter((grade): grade is ScreeningGrade => SCREENING_GRADES.includes(grade as ScreeningGrade)),
    },
  };
}

// A source saved without a rule publishes as the library reads it: tagged, with the library's publish tags.
function readPdfPublishing(payload: unknown, libraryTags: readonly string[]): ZoteroPdfPublishing {
  const rule = record(payload);
  const tags = Array.isArray(rule.tags)
    ? rule.tags.filter((tag): tag is string => typeof tag === "string")
    : [...libraryTags];
  return { mode: rule.mode === "every" ? "every" : "tagged", tags };
}

function readSources(payload: unknown, libraryPublishTags: readonly string[]): EvidenceSourceEntry[] {
  return list(payload)
    .map((entry) => record(entry))
    .flatMap((row): EvidenceSourceEntry[] => {
      if (row.provider === "openalex") {
        const settings = record(row.settings);
        const approvedQuery = record(settings.approvedQuery);
        const query = record(approvedQuery.query);
        const parsed: OpenAlexSourceEntry = {
          key: text(row.key),
          provider: "openalex",
          enabled: flag(row.enabled, true),
          writebackEnabled: false,
          settings: {
            name: text(settings.name),
            searchUrl: text(settings.searchUrl),
            apiKeyMode:
              settings.apiKeyMode === "custom" ? "custom" : "platform",
            approvedQuery: {
              version: text(approvedQuery.version),
              approvedAt: text(approvedQuery.approvedAt),
              query: {
                ...(text(query.filter) ? { filter: text(query.filter) } : {}),
                ...(text(query.search) ? { search: text(query.search) } : {}),
                ...(text(query.oql) ? { oql: text(query.oql) } : {}),
              },
            },
            downloadPdfs: flag(settings.downloadPdfs, false),
          },
          ...readScreening(row.screening),
        };
        // Kept even when incomplete: dropping it would rewrite the row
        // without it on the next save. Validation names what is missing.
        return [parsed];
      }
      if (row.provider === "openscholar") {
        const settings = record(row.settings);
        const collectionId = text(row.collectionId);
        if (!collectionId) return [];
        const parsed: OpenScholarCollectionSourceEntry = {
          key: text(row.key) || collectionSourceKey(collectionId),
          provider: "openscholar",
          collectionId,
          enabled: flag(row.enabled, true),
          writebackEnabled: false,
          settings: {
            name: text(settings.name),
            apiKeyMode: settings.apiKeyMode === "custom" ? "custom" : "platform",
            downloadPdfs: flag(settings.downloadPdfs, false),
          },
          ...readScreening(row.screening),
        };
        return [parsed];
      }
      const groupId = text(row.groupId);
      if (!groupId) return [];
      const settings = record(row.settings);
      const parsed: ZoteroSourceEntry = {
        key: text(row.key) || `zotero-${groupId}`,
        provider: "zotero",
        groupId,
        enabled: flag(row.enabled, true),
        writebackEnabled: flag(row.writebackEnabled, false),
        settings: { downloadPdfs: flag(settings.downloadPdfs, true), pdfPublishing: readPdfPublishing(settings.pdfPublishing, libraryPublishTags) },
        ...readScreening(row.screening),
      };
      return [parsed];
    });
}

// Only the tag rules the runtime knows; anything else would fail the strict `content` row.
function readContent(payload: unknown): ConfigurationDraft["content"] {
  const content = record(payload);
  const tags = record(content.tags);
  const known: TagRules = {};
  for (const key of TAG_RULE_KEYS) {
    const value = tags[key];
    if (Array.isArray(value))
      known[key] = value.filter(
        (tag): tag is string => typeof tag === "string",
      );
  }
  const label = OPEN_ACCESS_LABELS.find((value) => value === content.openAccessLabel);
  return { tags: known, openAccessLabel: label ?? OPEN_ACCESS_LABEL_DEFAULT };
}

function readHome(payload: unknown): HomeDraft {
  const home = record(payload);
  const curation = record(home.curation);
  const involvement = record(home.involvement);
  const extra = record(home.extra);
  const headings = record(home.headings);
  const questions = list(home.questions);
  return {
    intro: text(home.intro),
    statement: text(curation.text),
    steps: list(curation.steps).map((entry) => {
      const row = record(entry);
      return {
        id: newId("st"),
        type: choice(row.type, HOME_STEP_TYPES, "text"),
        title: text(row.title),
        text: text(row.text),
        editor: text(row.editor),
        icon: text(row.icon),
        figureValue: text(record(row.figure).value),
        figureLabel: text(record(row.figure).label),
      };
    }),
    team: text(home.team),
    people: list(home.people).map((entry) => {
      const row = record(entry);
      return {
        id: text(row.id),
        name: text(row.name),
        photo: text(row.photo),
        title: text(row.title),
        location: text(row.location),
      };
    }),
    questions: Array.from(
      { length: SCHEMA_LIMITS.home.questions },
      (_, index) => text(questions[index]),
    ),
    followed: text(home.followed),
    involvement: {
      suggestions: flag(
        involvement.suggestions,
        HOME_INVOLVEMENT_DEFAULTS.suggestions,
      ),
      editors: flag(involvement.editors, HOME_INVOLVEMENT_DEFAULTS.editors),
    },
    extra: { title: text(extra.title), text: text(extra.text) },
    headings: {
      curation: text(headings.curation),
      team: text(headings.team),
      involvement: text(headings.involvement),
    },
  };
}

/** Builds the page draft from the saved rows. Missing rows get defaults. */
export function readDraft(rows: readonly SectionRow[]): ConfigurationDraft {
  const content = readContent(payloadOf(rows, "content"));
  return {
    identity: readIdentity(payloadOf(rows, "identity")),
    theme: readTheme(payloadOf(rows, "theme")),
    institutions: readInstitutions(payloadOf(rows, "institutions")),
    navigation: {
      links: readLinks(record(payloadOf(rows, "navigation")).links, "nav"),
    },
    features: readFeatures(payloadOf(rows, "features")),
    footer: readFooter(payloadOf(rows, "footer")),
    contact: readContact(payloadOf(rows, "contact")),
    email: readEmail(payloadOf(rows, "email")),
    notifications: readNotifications(payloadOf(rows, "notifications")),
    legal: readLegal(payloadOf(rows, "legal")),
    collections: readCollections(payloadOf(rows, "collections")),
    search: readSearch(payloadOf(rows, "search")),
    filters: readFilters(payloadOf(rows, "filters")),
    topics: readTopics(payloadOf(rows, "topics")),
    sources: readSources(payloadOf(rows, "sources"), content.tags.publish ?? DEFAULT_ZOTERO_PUBLISH_TAGS),
    content,
    citations: {
      showUrl: flag(record(payloadOf(rows, "citations")).showUrl, false),
    },
    exports: readExports(payloadOf(rows, "exports")),
    localization: readLocalization(payloadOf(rows, "localization")),
    analytics: readAnalytics(payloadOf(rows, "analytics")),
    ai: readAi(payloadOf(rows, "ai")),
    home: readHome(payloadOf(rows, "home")),
  };
}

function readExports(payload: unknown): Record<ExportFormat, boolean> {
  const exports = record(payload);
  return Object.fromEntries(
    EXPORT_FORMATS.map((format) => [
      format,
      flag(exports[format], EXPORT_DEFAULTS[format]),
    ]),
  ) as Record<ExportFormat, boolean>;
}

function readLocales(value: unknown): Locale[] {
  return list(value).filter((locale): locale is Locale =>
    LOCALES.includes(locale as Locale),
  );
}

function readLocalization(payload: unknown): LocalizationDraft {
  const localization = record(payload);
  const locales = readLocales(localization.locales);
  const priority = readLocales(localization.localePriority).filter((locale) =>
    locales.includes(locale),
  );
  return {
    locales,
    defaultLocale: choice(
      localization.defaultLocale,
      LOCALES,
      locales[0] ?? LOCALES[0]!,
    ),
    detectLocale: flag(localization.detectLocale, false),
    localePriority: [
      ...priority,
      ...locales.filter((locale) => !priority.includes(locale)),
    ],
  };
}

function readAnalytics(payload: unknown): AnalyticsDraft {
  const analytics = record(payload);
  const posthog = record(analytics.posthog);
  const google = record(analytics.google);
  const key = text(posthog.key);
  const measurementId = text(google.measurementId);
  const version = analytics.consentPolicyVersion;
  return {
    posthog: {
      enabled: key !== "",
      host: text(posthog.host),
      uiHost: text(posthog.uiHost),
      key,
    },
    google: { enabled: measurementId !== "", measurementId },
    consentPolicyVersion:
      typeof version === "number" ? version : CONSENT_POLICY_VERSION_DEFAULT,
  };
}

/** The saved OpenRouter entry, or an empty card. The key never travels here. */
function readAi(payload: unknown): AiDraft {
  const entry = list(record(payload).providers)
    .map((provider) => record(provider))
    .find((provider) => provider.provider === AI_PROVIDER);
  return {
    keySaved: false,
    models: list(entry?.models).filter(
      (model): model is string => typeof model === "string",
    ),
    defaultModel: text(entry?.defaultModel),
  };
}

/**
 * The draft the page renders: the edited draft plus whether the credential
 * store holds an OpenRouter key. It stays out of the saved rows on purpose,
 * so a stored key never makes the AI card look edited.
 */
export function withAiKey(
  draft: ConfigurationDraft,
  keySaved: boolean,
): ConfigurationDraft {
  if (draft.ai.keySaved === keySaved) return draft;
  return { ...draft, ai: { ...draft.ai, keySaved } };
}

export function cloneDraft(draft: ConfigurationDraft): ConfigurationDraft {
  return structuredClone(draft);
}

/* ------------------------------------------------------------------ */
/* Payloads sent to the platform                                       */
/* ------------------------------------------------------------------ */

function optional(value: string): string | undefined {
  return value.trim() === "" ? undefined : value;
}

function compact<T extends Record<string, unknown>>(value: T): T {
  return Object.fromEntries(
    Object.entries(value).filter(([, entry]) => entry !== undefined),
  ) as T;
}

// Brand images are optional: the platform puts the OpenScholar logo and
// favicon in at assembly. An empty box therefore writes no key at all; an
// empty string would be refused as a bad web address. The name and short name
// are different: they are required, so an empty one still travels and the
// platform answers with the field it means.
function identityPayload(identity: IdentityDraft) {
  return compact({
    name: identity.name,
    shortName: identity.shortName,
    // On is the runtime's default; leaving it out keeps the row readable by library software from before the switch.
    showName: identity.showName ? undefined : false,
    baseUrl: identity.baseUrl,
    tagline: optional(identity.tagline),
    searchTitle: optional(identity.searchTitle),
    description: optional(identity.description),
    assets: compact({
      logoLight: optional(identity.assets.logoLight),
      logoDark: optional(identity.assets.logoDark),
      favicon: optional(identity.assets.favicon),
      faviconDark: optional(identity.assets.faviconDark),
      shareImage: optional(identity.assets.shareImage),
    }),
  });
}

function themePayload(theme: ThemeDraft) {
  return {
    layout: theme.layout,
    defaultMode: theme.defaultMode,
    // An empty dark colour is left out, so dark mode keeps following the light one.
    colors: Object.fromEntries(
      Object.entries(theme.colors).filter(([, value]) => value),
    ),
    fonts: {
      heading: { source: "google", family: theme.fonts.heading },
      body: { source: "google", family: theme.fonts.body },
    },
  };
}

function institutionsPayload(institutions: InstitutionDraft[]) {
  return institutions.map((institution) =>
    compact({
      id: institution.id,
      name: institution.name,
      logoUrl: optional(institution.logoUrl),
    }),
  );
}

function navigationPayload(navigation: ConfigurationDraft["navigation"]) {
  return {
    links: navigation.links.map((link) =>
      linkPayload(link, { children: true }),
    ),
  };
}

function footerPayload(footer: FooterDraft) {
  return {
    sections: footer.sections.map((section) => ({
      id: section.id,
      title: section.title,
      links: section.links.map((link) =>
        linkPayload(link, { children: false }),
      ),
    })),
    socialLinks: SOCIAL_PROVIDERS.filter(
      (provider) => footer.social[provider],
    ).map((provider) => ({ provider, href: footer.social[provider] })),
    funders: footer.funders.map((funder) =>
      compact({
        id: funder.id,
        name: funder.name,
        logoUrl: optional(funder.logoUrl),
        href: optional(funder.href),
      }),
    ),
    disclaimer: footer.disclaimer,
    attribution: footer.attribution,
    poweredBy: true,
  };
}

function contactPayload(contact: ContactDraft) {
  return compact({
    email: optional(contact.email),
    phone: optional(contact.phone),
    address: optional(contact.address),
  });
}

// A switched-off recipient writes no key at all.
function emailPayload(email: EmailDraft) {
  return compact({
    contactRecipient: optional(email.contactRecipient ?? ""),
    takedownRecipient: optional(email.takedownRecipient ?? ""),
  });
}

function legalPayload(legal: LegalDraft) {
  const payload: Record<string, string> = {};
  for (const key of LEGAL_KEYS) {
    const source = legal[key];
    if (source.kind === "text" && source.text)
      payload[LEGAL_FIELDS[key].markdown] = source.text;
    if (source.kind === "url") payload[LEGAL_FIELDS[key].link] = source.url;
  }
  return payload;
}

// Every optional string in the runtime row needs at least one character, so
// a blank box writes no key. Question slots are the exception: a blank slot
// keeps the page's own question, so only trailing blanks are dropped.
// `directory` is never written here; the platform fills it at assembly.
/** A text step's own figure, sent only when both its number and what it counts are written. */
function stepFigure(step: HomeStepDraft) {
  const value = step.figureValue.trim();
  const label = step.figureLabel.trim();
  return step.type === "text" && value && label ? { value, label } : undefined;
}

function homePayload(home: HomeDraft) {
  const questions = [...home.questions];
  while (questions.length > 0 && questions.at(-1)!.trim() === "")
    questions.pop();
  return compact({
    intro: optional(home.intro),
    curation: compact({
      text: optional(home.statement),
      steps: home.steps.map((step) =>
        compact({
          type: step.type,
          title: optional(step.title),
          text: optional(step.text),
          editor: optional(step.editor),
          icon: optional(step.icon),
          figure: stepFigure(step),
        }),
      ),
    }),
    team: optional(home.team),
    people: home.people.map((person) =>
      compact({
        id: person.id,
        name: person.name,
        photo: optional(person.photo),
        title: optional(person.title),
        location: optional(person.location),
      }),
    ),
    questions: questions.map((question) =>
      question.trim() === "" ? "" : question,
    ),
    followed: optional(home.followed),
    involvement: { ...home.involvement },
    // A heading without its text is kept, so Save can say what is missing.
    extra:
      optional(home.extra.text) || optional(home.extra.title)
        ? compact({
            title: optional(home.extra.title),
            text: optional(home.extra.text),
          })
        : undefined,
    headings: compact({
      curation: optional(home.headings.curation),
      team: optional(home.headings.team),
      involvement: optional(home.headings.involvement),
    }),
  });
}

function rowPayload(draft: ConfigurationDraft, rowKey: RowKey): unknown {
  switch (rowKey) {
    case "topics": return { ...draft.topics };
    case "identity":
      return identityPayload(draft.identity);
    case "theme":
      return themePayload(draft.theme);
    case "institutions":
      return institutionsPayload(draft.institutions);
    case "navigation":
      return navigationPayload(draft.navigation);
    case "features": {
      // The platform writes aiSearch and deepResearch at assembly, so the
      // row the page saves never carries them.
      const saved: Partial<Record<FeatureKey, boolean>> = { ...draft.features };
      for (const key of PLATFORM_FEATURE_KEYS) delete saved[key];
      // Off is the default. Leaving it out keeps the row readable by
      // backends and library software from before the home page existed.
      if (!saved.homePage) delete saved.homePage;
      return saved;
    }
    case "footer":
      return footerPayload(draft.footer);
    case "contact":
      return contactPayload(draft.contact);
    case "email":
      return emailPayload(draft.email);
    case "notifications":
      return draft.notifications;
    case "legal":
      return legalPayload(draft.legal);
    case "collections":
      return draft.collections.map((collection) => compact({ ...collection }));
    case "search":
      return { ...draft.search, scopes: [...draft.search.scopes] };
    case "filters":
      return {
        institution: compact({
          mode: draft.filters.institution.mode,
          label: draft.filters.institution.label,
          featuredValue:
            draft.filters.institution.mode === "facet-with-featured-value"
              ? optional(draft.filters.institution.featuredValue)
              : undefined,
        }),
        sources: { ...draft.filters.sources },
        tagFilters: draft.filters.tagFilters.map((filter) => ({
          ...filter,
          options: filter.options.map((option) => compact({ value: option.value, prefix: option.prefix, label: optional(option.label) })),
          defaults: [...filter.defaults],
        })),
        collectionsMatch: { ...draft.filters.collectionsMatch },
        studyTypes: { ...draft.filters.studyTypes },
        collectionsExpanded: draft.filters.collectionsExpanded,
        uncertainStudyTypes: draft.filters.uncertainStudyTypes,
        years: compact({ ...draft.filters.years }),
      };
    case "sources":
      return draft.sources.map((source) => ({ ...source }));
    case "content":
      return {
        tags: { ...draft.content.tags },
        openAccessLabel: draft.content.openAccessLabel,
      };
    case "citations":
      return { showUrl: draft.citations.showUrl };
    case "exports":
      return { ...draft.exports };
    case "localization": {
      const { locales, defaultLocale, detectLocale, localePriority } =
        draft.localization;
      return {
        locales: [...locales],
        defaultLocale,
        detectLocale,
        localePriority: [...localePriority],
      };
    }
    case "analytics": {
      const { posthog, google, consentPolicyVersion } = draft.analytics;
      return compact({
        posthog: posthog.enabled
          ? compact({
              host: posthog.host,
              // The runtime refuses a session recordings address without a
              // host, so one is never written without the other.
              uiHost:
                posthog.uiHost === "" || !HTTPS_URL.test(posthog.host)
                  ? undefined
                  : posthog.uiHost,
              key: posthog.key,
            })
          : undefined,
        google: google.enabled
          ? { measurementId: google.measurementId }
          : undefined,
        consentPolicyVersion:
          consentPolicyVersion === CONSENT_POLICY_VERSION_DEFAULT
            ? undefined
            : consentPolicyVersion,
      });
    }
    // Always exactly one OpenRouter entry, switched on with AI answers. The
    // key is added at assembly, never here.
    case "ai":
      return {
        providers: [
          compact({
            provider: AI_PROVIDER,
            enabled: draft.features.ai,
            models: draft.features.ai ? [...draft.ai.models] : [],
            defaultModel:
              draft.features.ai && draft.ai.defaultModel !== ""
                ? draft.ai.defaultModel
                : undefined,
          }),
        ],
      };
    case "home":
      return homePayload(draft.home);
  }
}

export const sameDraftValue = (a: unknown, b: unknown) =>
  a === b || JSON.stringify(a) === JSON.stringify(b);

function hasRow(rows: readonly SectionRow[], rowKey: RowKey) {
  return rows.some((row) => row.sectionKey === rowKey);
}

/**
 * Rows a library may go without: the home page's answers exist once an owner
 * gives one. Until then the page writes no row, and the runtime shows what is
 * true of every library instead of an empty page.
 */
const OPTIONAL_ROWS: ReadonlySet<RowKey> = new Set(["home"]);

/** A row the page must write because the library has none, as opposed to a row that may stay absent. */
function missingRow(rows: readonly SectionRow[], rowKey: RowKey) {
  return !OPTIONAL_ROWS.has(rowKey) && !hasRow(rows, rowKey);
}

// A saved exports row from before Evidence Library 122a7e55 holds file
// addresses, which the runtime now rejects. It reads as the defaults, so it
// must be rewritten even when nothing else changed.
function staleExportsRow(rows: readonly SectionRow[]): boolean {
  const row = rows.find((candidate) => candidate.sectionKey === "exports");
  if (!row) return false;
  return Object.values(record(row.payload)).some(
    (value) => typeof value !== "boolean",
  );
}

/** Rows to send on Save: every row whose payload differs from its saved row. */
export function changedSectionRows(
  draft: ConfigurationDraft,
  rows: readonly SectionRow[],
  saved = readDraft(rows),
): { sectionKey: RowKey; payload: unknown }[] {
  return ROW_KEYS.filter(
    (rowKey) =>
      missingRow(rows, rowKey) ||
      !sameDraftValue(rowPayload(draft, rowKey), rowPayload(saved, rowKey)) ||
      (rowKey === "exports" && staleExportsRow(rows)),
  ).map((rowKey) => ({
    sectionKey: rowKey,
    payload: rowPayload(draft, rowKey),
  }));
}

/**
 * The sections that have no row yet, each as the page reads one that was never saved. Save writes the required ones
 * with its first change (`changedSectionRows`). An `optional` one stays out until an owner changes it, and its row
 * then stays for good. Anything that reads or changes a draft off the page starts from these, so it works on what the
 * page shows.
 */
export function unsavedSectionRows(
  rows: readonly SectionRow[],
  saved = readDraft(rows),
): { sectionKey: RowKey; payload: unknown; optional: boolean }[] {
  return ROW_KEYS.filter((rowKey) => !hasRow(rows, rowKey)).map((rowKey) => ({
    sectionKey: rowKey,
    payload: rowPayload(saved, rowKey),
    optional: OPTIONAL_ROWS.has(rowKey),
  }));
}

/** Every uploaded file a draft points at: logos, favicon, share image, institution and funder logos. */
function uploadUrls(draft: ConfigurationDraft): string[] {
  return [
    ...Object.values(draft.identity.assets),
    ...draft.institutions.map((institution) => institution.logoUrl),
    ...draft.footer.funders.map((funder) => funder.logoUrl),
    // Photos uploaded for people written in by hand; a team member's photo is their account's, not ours to delete.
    ...draft.home.people.filter((person) => isHandEntered(person.id)).map((person) => person.photo),
  ].filter((url) => url !== "");
}

/**
 * Saved files the draft no longer uses. Let go of them only after the draft is
 * saved: until then the saved rows still point at them. The server keeps the
 * ones a published version uses (convex/evidenceLibraries/uploadActions.ts).
 */
export function staleUploads(
  draft: ConfigurationDraft,
  rows: readonly SectionRow[],
): string[] {
  const kept = new Set(uploadUrls(draft));
  return [...new Set(uploadUrls(readDraft(rows)))].filter(
    (url) => !kept.has(url),
  );
}

/* ------------------------------------------------------------------ */
/* What each card shows                                                */
/* ------------------------------------------------------------------ */

// The logos live in `identity.assets` on the runtime but the owner edits
// them on the Theme card, so the card slices differ from the saved rows.
const LOGO_KEYS = ["logoLight", "logoDark", "favicon", "faviconDark"] as const;

function cardSlice(draft: ConfigurationDraft, sectionKey: PageSectionKey) {
  switch (sectionKey) {
    case "identity": {
      const { assets, ...rest } = draft.identity;
      return { ...rest, shareImage: assets.shareImage };
    }
    case "theme":
      return {
        theme: draft.theme,
        logos: LOGO_KEYS.map((key) => draft.identity.assets[key]),
      };
    case "institutions":
      return draft.institutions;
    case "navigation":
      return {
        links: draft.navigation.links,
        navbarSearch: draft.features.navbarSearch,
      };
    case "citations":
      return { citations: draft.citations, exports: draft.exports };
    case "features":
      return {
        features: SHOWN_FEATURES.map((feature) => draft.features[feature]),
        openAccessLabel: draft.content.openAccessLabel,
      };
    case "languages":
      return draft.localization;
    case "analytics":
      return draft.analytics;
    case "ai":
      return {
        enabled: draft.features.ai,
        models: draft.ai.models,
        defaultModel: draft.ai.defaultModel,
      };
    case "footer":
      return draft.footer;
    case "contact":
      return {
        contact: draft.contact,
        email: draft.email,
        legal: draft.legal,
        notifications: draft.notifications,
      };
    case "collections":
      return draft.collections;
    case "search":
      return {
        search: draft.search,
        filters: draft.filters,
        topics: draft.topics,
      };
    case "sources":
      return { sources: draft.sources, tags: draft.content.tags };
    // Step ids are made up on every read, so they never count as a change.
    case "home":
      return {
        home: {
          ...draft.home,
          steps: draft.home.steps.map(({ id: _id, ...step }) => step),
        },
        homePage: draft.features.homePage,
      };
  }
}

const ROWS_FOR_CARD: Record<PageSectionKey, readonly RowKey[]> = {
  identity: ["identity"],
  theme: ["theme", "identity"],
  institutions: ["institutions"],
  home: ["home", "features"],
  navigation: ["navigation", "features"],
  footer: ["footer"],
  contact: ["contact", "email", "legal", "notifications"],
  collections: ["collections"],
  search: ["search", "filters", "topics"],
  sources: ["sources", "content"],
  citations: ["citations", "exports"],
  features: ["features", "content"],
  ai: ["ai", "features"],
  languages: ["localization"],
  analytics: ["analytics"],
};

/** The card that edits a runtime row, or null when the page has none for it. */
export function cardForRow(rowKey: string): PageSectionKey | null {
  // Several cards write `features` (Navigation owns navbarSearch, Home owns
  // homePage); issues go to the Features card. `content` is mostly the
  // Sources card's tag rules; its open-access label is matched by pointer.
  if (rowKey === "features") return "features";
  if (rowKey === "content") return "sources";
  return (
    PAGE_SECTION_KEYS.find((card) =>
      (ROWS_FOR_CARD[card] as readonly string[]).includes(rowKey),
    ) ?? null
  );
}

// The brand images sit in the identity row, but the Theme card is where the
// owner uploads them, so their problems belong there.
const BRAND_ASSET_POINTER = "/identity/assets";

/** The card that edits the value a JSON pointer names, or null when the page has none. */
export function cardForPointer(pointer: string): PageSectionKey | null {
  if (
    pointer === BRAND_ASSET_POINTER ||
    pointer.startsWith(`${BRAND_ASSET_POINTER}/`)
  ) {
    return "theme";
  }
  if (pointer === "/content/openAccessLabel") return "features";
  return cardForRow(pointer.split("/")[1] ?? "");
}

/** A save the platform refused: the card it belongs to and what to tell the owner. */
export type SaveRefusal = { card: PageSectionKey | null; message: string };

/**
 * Reads a refused save. The pointer names the runtime value, so the message
 * goes to the card that edits it. The pointer is dropped from the text the
 * owner reads.
 */
export function saveRefusal(
  pointer: unknown,
  message: unknown,
): SaveRefusal | null {
  if (typeof message !== "string" || message.trim() === "") return null;
  const path = typeof pointer === "string" ? pointer : "";
  const prefix = `${path}: `;
  return {
    card: path ? cardForPointer(path) : null,
    message:
      path && message.startsWith(prefix)
        ? message.slice(prefix.length)
        : message,
  };
}

/**
 * A card counts as edited only while Save would write one of its rows: a field Save trims, leaves out or
 * writes only with another (a lone space, PostHog's address while PostHog is off) must not mark the card
 * while Save has nothing to write.
 */
function cardChanged(
  draft: ConfigurationDraft,
  rows: readonly SectionRow[],
  sectionKey: PageSectionKey,
  saved: ConfigurationDraft,
  written: ReadonlySet<string>,
): boolean {
  if (ROWS_FOR_CARD[sectionKey].some((key) => missingRow(rows, key)))
    return true;
  return (
    ROWS_FOR_CARD[sectionKey].some((key) => written.has(key)) &&
    !sameDraftValue(cardSlice(draft, sectionKey), cardSlice(saved, sectionKey))
  );
}

/** The rows Save would write for a draft. */
const writtenRows = (
  draft: ConfigurationDraft,
  rows: readonly SectionRow[],
  saved: ConfigurationDraft,
) => new Set(changedSectionRows(draft, rows, saved).map((row) => row.sectionKey));

export function sectionChanged(
  draft: ConfigurationDraft,
  rows: readonly SectionRow[],
  sectionKey: PageSectionKey,
  saved = readDraft(rows),
): boolean {
  return cardChanged(draft, rows, sectionKey, saved, writtenRows(draft, rows, saved));
}

function allLinkProblems(links: readonly LinkDraft[]): LinkProblem[] {
  return links.flatMap((link) => [
    ...linkProblems(link),
    ...allLinkProblems(link.children),
  ]);
}

function unique<T>(items: T[]): T[] {
  return [...new Set(items)];
}

export function sectionProblems(
  draft: ConfigurationDraft,
  sectionKey: PageSectionKey,
): SectionProblem[] {
  const problems: SectionProblem[] = [];
  switch (sectionKey) {
    case "identity":
      if (!draft.identity.name.trim()) problems.push("nameMissing");
      if (!draft.identity.shortName.trim()) problems.push("shortNameMissing");
      break;
    case "theme":
      if (
        COLOUR_KEYS.some((key) => !HEX_COLOUR.test(draft.theme.colors[key])) ||
        DARK_COLOUR_KEYS.some(
          (key) => draft.theme.colors[key] && !HEX_COLOUR.test(draft.theme.colors[key]),
        )
      ) {
        problems.push("badColour");
      }
      break;
    case "institutions":
      if (draft.institutions.some((institution) => !institution.name.trim())) {
        problems.push("institutionName");
      }
      break;
    case "navigation":
      problems.push(...allLinkProblems(draft.navigation.links));
      break;
    case "footer": {
      const footer = draft.footer;
      if (footer.sections.some((section) => !section.title.trim())) {
        problems.push("footerTitle");
      }
      problems.push(
        ...allLinkProblems(footer.sections.flatMap((section) => section.links)),
      );
      if (
        Object.values(footer.social).some((url) => url && !HTTPS_URL.test(url))
      ) {
        problems.push("socialUrl");
      }
      if (footer.funders.some((funder) => !funder.name.trim()))
        problems.push("funderName");
      if (
        footer.funders.some(
          (funder) => funder.href && !HTTPS_URL.test(funder.href),
        )
      ) {
        problems.push("funderUrl");
      }
      break;
    }
    case "contact": {
      const { contact, email, legal } = draft;
      const schedule = draft.notifications.schedule;
      const { time, timezone } = schedule;
      const validDay =
        schedule.frequency === "weekly"
          ? Number.isInteger(schedule.weekday) &&
            schedule.weekday >= 0 &&
            schedule.weekday <= 6
          : Number.isInteger(schedule.dayOfMonth) &&
            schedule.dayOfMonth >= 1 &&
            schedule.dayOfMonth <= 31;
      let validTimezone = true;
      try {
        new Intl.DateTimeFormat("en", { timeZone: timezone });
      } catch {
        validTimezone = false;
      }
      if (
        !validDay ||
        !/^([01]\d|2[0-3]):[0-5]\d$/.test(time) ||
        !timezone ||
        !validTimezone
      )
        problems.push("notificationSchedule");
      if (
        email.takedownRecipient !== null &&
        !EMAIL.test(email.takedownRecipient)
      ) {
        problems.push("takedownRecipient");
      }
      if (
        email.contactRecipient !== null &&
        !EMAIL.test(email.contactRecipient)
      ) {
        problems.push("contactRecipient");
      }
      if (contact.email && !EMAIL.test(contact.email))
        problems.push("contactEmail");
      if (contact.phone && !PHONE.test(contact.phone)) problems.push("phone");
      if (
        LEGAL_KEYS.some((key) => {
          const source = legal[key];
          return source.kind === "url" && !HTTPS_URL.test(source.url);
        })
      ) {
        problems.push("legalUrl");
      }
      if (
        LEGAL_KEYS.some((key) => legal[key].kind === "text" && !legal[key].text)
      ) {
        problems.push("legalText");
      }
      break;
    }
    case "collections":
      break;
    case "search": {
      const { search, filters } = draft;
      if (search.scopes.length === 0) problems.push("searchScopes");
      else if (!search.scopes.includes(search.defaultScope))
        problems.push("defaultScope");
      if (
        filters.institution.mode === "facet-with-featured-value" &&
        !filters.institution.featuredValue.trim()
      ) {
        problems.push("featuredInstitution");
      }
      if (filters.sources.enabled && !filters.sources.label.trim()) {
        problems.push("sourcesLabel");
      }
      if (filters.tagFilters.some((filter) => !filter.label.trim() || filter.options.some((option) => !option.value.trim()))) {
        problems.push("tagFilters");
      }
      break;
    }
    case "sources":
      if (
        (Object.entries(draft.content.tags) as [TagRuleKey, string[]][]).some(
          ([key, tags]) => tagRuleIssue(key, tags) !== null,
        )
      ) {
        problems.push("tagRules");
      }
      if (draft.sources.some((source) => source.provider === "zotero" && pdfPublishingIssue(source.settings.pdfPublishing, blockedPublishTags(draft.content.tags)) !== null)) {
        problems.push("pdfPublishing");
      }
      break;
    case "features":
      if (
        SHOWN_FEATURES.some(
          (feature) => draft.features[feature] && featureBlock(draft, feature),
        )
      ) {
        problems.push("featureDependency");
      }
      break;
    case "languages": {
      const { locales, defaultLocale } = draft.localization;
      if (locales.length === 0 || !locales.includes(defaultLocale))
        problems.push("languages");
      break;
    }
    case "analytics": {
      const { posthog, google, consentPolicyVersion } = draft.analytics;
      if (
        posthog.enabled &&
        (!HTTPS_URL.test(posthog.host) || !isPosthogKey(posthog.key))
      ) {
        problems.push("posthog");
      }
      if (
        posthog.enabled &&
        posthog.uiHost !== "" &&
        !HTTPS_URL.test(posthog.uiHost)
      ) {
        problems.push("posthogUiHost");
      }
      if (google.enabled && !MEASUREMENT_ID.test(google.measurementId))
        problems.push("google");
      if (
        !Number.isInteger(consentPolicyVersion) ||
        consentPolicyVersion < CONSENT_POLICY_VERSION_DEFAULT
      ) {
        problems.push("consentVersion");
      }
      break;
    }
    case "home": {
      const { home } = draft;
      const limits = SCHEMA_LIMITS.home;
      if (home.steps.some((step) => step.type === "text" && !step.title.trim()))
        problems.push("homeStepName");
      const over = (value: string, limit: number) => value.length > limit;
      if (
        over(home.intro, limits.intro) ||
        over(home.statement, limits.statement) ||
        over(home.team, limits.team) ||
        over(home.extra.title, limits.extraTitle) ||
        over(home.extra.text, limits.extra) ||
        home.steps.length > limits.steps ||
        home.steps.some(
          (step) =>
            over(step.title, limits.stepTitle) ||
            over(step.text, limits.stepText) ||
            over(step.figureValue, limits.figureValue) ||
            over(step.figureLabel, limits.figureLabel),
        ) ||
        home.people.length > limits.people ||
        home.people.some(
          (person) =>
            over(person.title, limits.personTitle) ||
            over(person.location, limits.personLocation),
        ) ||
        home.questions.some((question) => over(question, limits.question)) ||
        (Object.keys(limits.headings) as HomeHeadingKey[]).some((key) =>
          over(home.headings[key], limits.headings[key]),
        )
      ) {
        problems.push("homeLimit");
      }
      break;
    }
    // schema.ts "Enabled AI providers require an API key" and "require a
    // default model"; the model must be one the runtime catalog approves.
    case "ai": {
      const { keySaved, models, defaultModel } = draft.ai;
      if (draft.features.ai) {
        if (!keySaved) problems.push("aiKey");
        if (models.length === 0 || defaultModel === "") {
          problems.push("aiModel");
        }
      }
      if (
        new Set(models).size !== models.length ||
        (defaultModel !== "" && !models.includes(defaultModel))
      ) {
        problems.push("aiModelUnknown");
      }
      break;
    }
  }
  return unique(problems);
}

export type SectionReview = {
  state: SectionState;
  changed: boolean;
  problems: SectionProblem[];
};

/** The rail, the cards and the save controls review the same edit against the same saved rows. */
export function reviewDraft(
  draft: ConfigurationDraft,
  rows: readonly SectionRow[],
  saved = readDraft(rows),
) {
  const cards = {} as Record<PageSectionKey, SectionReview>;
  const changes = changedSectionRows(draft, rows, saved);
  const written = new Set(changes.map((row) => row.sectionKey));
  for (const key of PAGE_SECTION_KEYS) {
    const problems = sectionProblems(draft, key);
    const changed = cardChanged(draft, rows, key, saved, written);
    cards[key] = {
      changed,
      problems,
      state: problems.length ? "attention" : changed ? "edited" : "complete",
    };
  }
  return {
    cards,
    changes,
    dirty: changes.length > 0,
    hasProblems: PAGE_SECTION_KEYS.some((key) => cards[key].state === "attention"),
  };
}

/** Copies one card's values into a draft from another draft. */
function takeSection(
  draft: ConfigurationDraft,
  saved: ConfigurationDraft,
  sectionKey: PageSectionKey,
): ConfigurationDraft {
  const next = cloneDraft(draft);
  switch (sectionKey) {
    case "identity":
      next.identity = {
        ...saved.identity,
        assets: { ...saved.identity.assets },
      };
      for (const key of LOGO_KEYS) {
        next.identity.assets[key] = draft.identity.assets[key];
      }
      break;
    case "theme":
      next.theme = saved.theme;
      for (const key of LOGO_KEYS) {
        next.identity.assets[key] = saved.identity.assets[key];
      }
      break;
    case "institutions":
      next.institutions = saved.institutions;
      break;
    case "navigation":
      next.navigation = saved.navigation;
      next.features.navbarSearch = saved.features.navbarSearch;
      break;
    case "home":
      next.home = saved.home;
      next.features.homePage = saved.features.homePage;
      break;
    case "footer":
      next.footer = saved.footer;
      break;
    case "contact":
      next.contact = saved.contact;
      next.email = saved.email;
      next.notifications = saved.notifications;
      next.legal = saved.legal;
      break;
    case "collections":
      next.collections = saved.collections;
      break;
    case "search":
      next.search = saved.search;
      next.filters = saved.filters;
      next.topics = saved.topics;
      break;
    case "sources":
      next.sources = saved.sources;
      next.content = { ...next.content, tags: saved.content.tags };
      break;
    case "citations":
      next.citations = saved.citations;
      next.exports = saved.exports;
      break;
    case "features":
      for (const feature of SHOWN_FEATURES)
        next.features[feature] = saved.features[feature];
      next.content = { ...next.content, openAccessLabel: saved.content.openAccessLabel };
      break;
    case "languages":
      next.localization = saved.localization;
      break;
    case "analytics":
      next.analytics = saved.analytics;
      break;
    case "ai":
      next.features.ai = saved.features.ai;
      next.ai = {
        ...next.ai,
        models: [...saved.ai.models],
        defaultModel: saved.ai.defaultModel,
      };
      break;
  }
  return next;
}

/** Reset from the page's saved copy. Rereading an older row can give its entries fresh ids. */
export const resetSection = (
  draft: ConfigurationDraft,
  saved: ConfigurationDraft,
  sectionKey: PageSectionKey,
  // A reset can take away what a feature needs (an export, a second language, a search option).
) => settleFeatures(takeSection(draft, saved, sectionKey));

/**
 * The draft once the saved rows have changed under an open page, from `before` to `after`. `was` is the draft the
 * page's values were last in step with: the one read from the rows it was edited from, or what its own save sent.
 * It is that same reading, never a fresh one, because a row saved without ids gets new ones on every read. A card
 * whose values differ from it holds on to them, and every other card takes the new rows.
 * `base` is the reading of the new rows that those cards now hold.
 * `elsewhere` names the kept cards whose saved values changed too, to something other than what the page holds;
 * a card already in `named` stays named for as long as it is kept.
 * `replaced` names the cards that no longer show what they did.
 */
export function carryUnsaved(
  draft: ConfigurationDraft,
  was: ConfigurationDraft,
  before: readonly SectionRow[],
  after: readonly SectionRow[],
  named: readonly PageSectionKey[],
) {
  const now = readDraft(after);
  const differs = (a: ConfigurationDraft, b: ConfigurationDraft, key: PageSectionKey) =>
    !sameDraftValue(cardSlice(a, key), cardSlice(b, key));
  // Two readings of a row without ids never match, so a card's saved values changed only if one of its rows did.
  const savedAgain = (key: PageSectionKey) =>
    ROWS_FOR_CARD[key].some((rowKey) => !sameDraftValue(payloadOf(before, rowKey), payloadOf(after, rowKey))) &&
    differs(was, now, key);
  const kept = PAGE_SECTION_KEYS.filter((key) => differs(draft, was, key));
  // Features settle once every kept card is in: a feature kept on one card can need what another kept card holds.
  const next = kept.length
    ? settleFeatures(kept.reduce((merged, key) => takeSection(merged, draft, key), now))
    : now;
  // A feature switched on here and not saved yet stays on when the new rows take away what it needs. Its card then
  // says so and cannot be saved as it is, where settling it would drop the choice without a word.
  if (kept.includes("features")) {
    for (const feature of SHOWN_FEATURES) {
      if (draft.features[feature] && !was.features[feature]) next.features[feature] = true;
    }
  }
  return {
    draft: next,
    base: now,
    elsewhere: kept.filter((key) => differs(next, now, key) && (named.includes(key) || savedAgain(key))),
    replaced: PAGE_SECTION_KEYS.filter((key) => differs(draft, next, key)),
  };
}
