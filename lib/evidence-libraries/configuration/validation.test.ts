import { describe, expect, test, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { assembleEvidenceLibraryConfiguration } from "./assembly";
import { ConfigurationAssemblyError } from "./assembly-error";
import { TEST_AI_MODELS } from "./test-models";
import {
  AI_PROVIDER,
  PLATFORM_EMBEDDING_KEY_MISSING_MESSAGE,
  platformEmbeddingKey,
  platformSearchEmbedder,
} from "./ai";
import { createAiProviderKey } from "@/convex/evidenceLibraries/aiProviderKey";
import { initialLocalizationPayload } from "./initial-sections";
import { validateOwnerSection, validateOwnerSections } from "./owner-rules";
import { REQUIRED_OWNER_SECTION_KEYS } from "./section-registry";
import { validateLibraryConfigStructure } from "./generated-validation";

const ownerSections = {
  identity: {
    name: "Climate Evidence Library",
    shortName: "Climate Evidence",
    tagline: "Evidence for climate decisions",
    description: "A curated library of climate research.",
    baseUrl: "https://climate-lib.libraries.example.test",
    assets: {
      logoDark: "https://assets.example.test/climate-logo.svg",
      favicon: "https://assets.example.test/climate-favicon.ico",
      shareImage: "https://assets.example.test/climate-share.png",
    },
  },
  theme: { colors: { accent: "#005A9C", tertiary: "#F2A900" } },
  localization: { locales: ["en-GB", "fr"], defaultLocale: "en-GB" },
  footer: { poweredBy: true, disclaimer: "Views are the authors' own." },
  navigation: {
    links: [{ id: "home", label: "Home", href: "/", target: "blank" }],
  },
  filters: { years: { enabled: true } },
  features: { collections: false, countryFocus: false },
};

const managedConfiguration = {
  revision: "r2",
  updatedAt: "2026-08-24T19:00:00.000Z",
  libraryId: "j57climate32",
  convexSiteUrl: "https://lane.example.convex.site",
  libraryUrl: "https://app.example.test/evidence-libraries/j57climate32",
  accountUrl: "https://accounts.example.test/user",
  oauth: {
    issuer: "https://clerk.example.test",
    clientId: "climate-client",
    clientSecret: "climate-client-secret",
  },
  machineCredential: `els_${"a".repeat(43)}`,
  authenticationSecret: "a".repeat(32),
  databaseUrl: "postgresql://library:password@db.example.test:5432/library",
  searchHost: "https://search.example.test",
  searchKey: "search-key",
  searchIndex: "climate_library",
  storageUrl: "https://storage.example.test",
  storageServiceRoleKey: "storage-service-role-key",
  storagePrivateBucket: "climate-private",
  storagePublicBucket: "climate-public",
  storageMaxPdfBytes: 52_428_800,
  allowedAiModels: TEST_AI_MODELS,
  aiModelMetadata: {},
  aiModelCatalogReady: true,
  zoteroTranslationUrl: "https://translation.example.test",
  team: [] as { id: string; name: string; photo?: string }[],
};

const platformMail = {
  host: "smtp.example.test",
  port: 465,
  security: "tls" as const,
  from: "no-reply@example.test",
  username: "mailer",
  password: "mail-password",
};

const platformBrand = {
  logoUrl: "https://storage.example.test/storage/v1/object/public/openscholar/platform/openscholar-logo.svg",
  logoDarkUrl: "https://storage.example.test/storage/v1/object/public/openscholar/platform/openscholar-logo-dark.svg",
  faviconUrl: "https://storage.example.test/storage/v1/object/public/openscholar/platform/openscholar-favicon.ico",
  iconUrls: [
    "https://storage.example.test/storage/v1/object/public/openscholar/platform/openscholar-icon.svg",
    "https://storage.example.test/storage/v1/object/public/openscholar/platform/openscholar-icon-96.png",
  ],
};

const emailWithRecipients = {
  contactRecipient: "team@example.org",
  takedownRecipient: "takedown@example.org",
};

describe("validateLibraryConfigStructure", () => {
  test("normalizes required, format, and enum failures to stable field pointers", () => {
    const result = validateLibraryConfigStructure({
      schemaVersion: 1,
      revision: "candidate-1",
      updatedAt: "2026-08-11T10:00:00Z",
      identity: { name: 42, baseUrl: "not a uri" },
      theme: { colors: {}, layout: "boxed" },
      localization: { defaultLocale: "en-GB" },
      services: {},
    });

    expect(result.valid).toBe(false);
    expect(result.issues).toEqual(
      expect.arrayContaining([
        {
          pointer: "/identity/assets",
          section: "identity",
          keyword: "required",
          message: "Required field is missing.",
        },
        {
          pointer: "/identity/baseUrl",
          section: "identity",
          keyword: "format",
          message: "Value must match the uri format.",
        },
        {
          pointer: "/identity/name",
          section: "identity",
          keyword: "type",
          message: "Value must be a string.",
        },
        {
          pointer: "/theme/layout",
          section: "theme",
          keyword: "enum",
          message: "Value must be one of: small, wide.",
        },
      ]),
    );
  });
});

describe("validateOwnerSection", () => {
  test("keeps large icon-enum failures small", () => {
    const result = validateOwnerSection("navigation", {
      links: [{ id: "home", label: "Home", href: "/", icon: "LegacyIcon" }],
    });
    expect(result.issues).toContainEqual({
      pointer: "/navigation/links/0/icon",
      section: "navigation",
      keyword: "enum",
      message: "Value must be one of 6,025 allowed values.",
    });
  });

  test("checks a payload against its own schema slice with root pointers", () => {
    const result = validateOwnerSection("navigation", {
      links: [{ id: "home", label: "Home", href: "/", target: "nowhere" }],
      unexpected: true,
    });
    expect(result.valid).toBe(false);
    expect(result.issues.map((issue) => issue.pointer)).toEqual(
      expect.arrayContaining([
        "/navigation/links/0/target",
        "/navigation/unexpected",
      ]),
    );
    expect(validateOwnerSection("footer", ownerSections.footer).valid).toBe(
      true,
    );
  });

  test("keeps the footer credit on and the public address fixed", () => {
    expect(
      validateOwnerSection("footer", { poweredBy: false }).issues,
    ).toContainEqual({
      pointer: "/footer/poweredBy",
      section: "footer",
      keyword: "plan",
      message: "Available on paid plans.",
    });
    expect(
      validateOwnerSection("identity", ownerSections.identity, {
        expectedBaseUrl: "https://other.libraries.example.test",
      }).issues.map((issue) => issue.pointer),
    ).toEqual(["/identity/baseUrl"]);
  });

  test("refuses funding partners on a current identity row, and never sends the key to a community", () => {
    // The footer's funders are the one list. The runtime's schema still allows the old key, for older settings.
    expect(
      validateOwnerSection("identity", { ...ownerSections.identity, fundingPartners: [{ id: "fp", name: "FCDO" }] }).issues.map((issue) => issue.pointer),
    ).toEqual(["/identity/fundingPartners"]);
    const configuration = assembleEvidenceLibraryConfiguration({ sections: ownerSections, managed: managedConfiguration, now: new Date("2026-08-24T19:00:00.000Z") });
    expect(configuration.identity).not.toHaveProperty("fundingPartners");
  });

  test("leaves out who gets new records' files while it is anyone, which a community on an older release refuses", () => {
    const configuration = assembleEvidenceLibraryConfiguration({ sections: ownerSections, managed: managedConfiguration, now: new Date("2026-08-24T19:00:00.000Z") });
    const services = configuration.services as unknown as { publication: { zenodo: Record<string, unknown> } };
    expect(services.publication.zenodo).not.toHaveProperty("defaultFileAccess");
  });

  test("names the R2 buckets only once they are set, as a community on an older release refuses them", () => {
    const files = { endpoint: "https://account.r2.example.test", accessKeyId: "files-key", secretAccessKey: "files-secret", publicBucket: "community-files", privateBucket: "community-private", publicUrl: "https://files.example.test" };
    const assemble = (managed: Partial<Parameters<typeof assembleEvidenceLibraryConfiguration>[0]["managed"]>) =>
      assembleEvidenceLibraryConfiguration({ sections: ownerSections, managed: { ...managedConfiguration, ...managed }, now: new Date("2026-08-24T19:00:00.000Z") });

    expect(assemble({}).services.storage).not.toHaveProperty("r2");
    const moved = assemble({ files });
    expect(validateLibraryConfigStructure(moved)).toEqual({ valid: true, issues: [] });
    expect(moved.services.storage).toMatchObject({ publicBucket: "climate-public", r2: files });
  });

  test("sends the Turnstile keys only to a community at an address the widget accepts, as its visitors could pass nowhere else", () => {
    const turnstile = (baseUrl: string, domains = ["openscholar.ai", "ju.edu.et"]) =>
      (assembleEvidenceLibraryConfiguration({
        sections: { ...ownerSections, identity: { ...ownerSections.identity, baseUrl } },
        managed: { ...managedConfiguration, turnstile: { siteKey: "site-key", secretKey: "secret-key", domains } },
        now: new Date("2026-08-24T19:00:00.000Z"),
      }).services as unknown as { turnstile?: unknown }).turnstile;

    const keys = { siteKey: "site-key", secretKey: "secret-key" };
    expect(turnstile("https://aied.openscholar.ai")).toEqual(keys);
    expect(turnstile("https://research-portal.ju.edu.et")).toEqual(keys);
    expect(turnstile("https://evidence.example.org")).toBeUndefined();
    expect(turnstile("https://notopenscholar.ai")).toBeUndefined();
  });

  // Only the live deployment sets it: a test community must not announce itself to search engines.
  test("turns IndexNow on for a community only when the deployment says so", () => {
    const assemble = (indexNow?: boolean) =>
      assembleEvidenceLibraryConfiguration({ sections: ownerSections, managed: { ...managedConfiguration, indexNow }, now: new Date("2026-08-24T19:00:00.000Z") });

    const live = assemble(true);
    expect(validateLibraryConfigStructure(live)).toEqual({ valid: true, issues: [] });
    expect(live.generation).toMatchObject({ indexNow: true, sitemap: true });
    expect(assemble(false).generation).toMatchObject({ indexNow: false, sitemap: true });
    expect(assemble().generation).toMatchObject({ indexNow: false, sitemap: true });
  });

  test("lets a draft carry a source without its write-only key", () => {
    expect(
      validateOwnerSection("sources", [
        {
          key: "zotero-42",
          provider: "zotero",
          groupId: "42",
          enabled: true,
          writebackEnabled: false,
        },
      ]).issues,
    ).toEqual([]);
    expect(
      validateOwnerSection("sources", [{ groupId: "42" }]).issues.map(
        (issue) => issue.pointer,
      ),
    ).toEqual(["/sources/0/key", "/sources/0/provider"]);
  });

  test("names the bad field of an OpenAlex source, not every Zotero rule", () => {
    expect(
      validateOwnerSection("sources", [
        {
          key: "openalex-education",
          provider: "openalex",
          enabled: true,
          writebackEnabled: false,
          settings: {
            name: "Education",
            apiKeyMode: "platform",
            searchUrl: "/results/saved-search-1?q=education",
            unknownField: "x",
            approvedQuery: {
              version: "v1",
              approvedAt: "2026-09-24T10:00:00.000Z",
              query: { search: "education" },
            },
          },
        },
      ]).issues.map((issue) => issue.pointer),
    ).toEqual(["/sources/0/settings/unknownField"]);
  });
});

describe("validateOwnerSection brand assets", () => {
  test("accepts an identity without a logo or favicon; the platform fills them", () => {
    const { assets: _assets, ...withoutAssets } = ownerSections.identity;
    expect(validateOwnerSection("identity", withoutAssets).issues).toEqual([]);
    expect(
      validateOwnerSection("identity", { ...withoutAssets, assets: {} }).issues,
    ).toEqual([]);
    expect(
      validateOwnerSection("identity", {
        ...withoutAssets,
        assets: { logoDark: "not a URL" },
      }).issues.map((issue) => issue.pointer),
    ).toEqual(["/identity/assets/logoDark"]);
  });
});

describe("validateOwnerSection email rules", () => {
  test("refuses a mail server in the owner row", () => {
    const result = validateOwnerSection("email", {
      ...emailWithRecipients,
      smtp: { host: "owner.example.test" },
    });
    expect(result.valid).toBe(false);
    expect(result.issues).toEqual([
      expect.objectContaining({ pointer: "/email/smtp", keyword: "platformValue" }),
    ]);
  });

  test("refuses recipients when the platform has no mail service", () => {
    const withoutMail = validateOwnerSection("email", emailWithRecipients, {
      platformMailConfigured: false,
    });
    expect(withoutMail.issues).toEqual([
      expect.objectContaining({
        pointer: "/email/smtp/host",
        keyword: "platformMail",
      }),
    ]);
    expect(
      validateOwnerSection("email", {}, { platformMailConfigured: false }).valid,
    ).toBe(true);
    expect(
      validateOwnerSection("email", emailWithRecipients, {
        platformMailConfigured: true,
      }).valid,
    ).toBe(true);
  });
});

describe("validateOwnerSection home rules", () => {
  test("refuses a team directory in the owner row", () => {
    expect(validateOwnerSection("home", { directory: [] }).issues).toEqual([]);
    expect(
      validateOwnerSection("home", {
        directory: [{ id: "user_a", name: "Ada Lovelace" }],
      }).issues,
    ).toEqual([
      expect.objectContaining({ pointer: "/home/directory", keyword: "platformValue" }),
    ]);
  });
});

describe("validateOwnerSections", () => {
  test("refuses a Zotero PDF rule the library would refuse, and a publish tag that is also hidden whatever its case", () => {
    const zotero = (pdfPublishing: unknown) => ({
      key: "zotero-42", provider: "zotero", groupId: "42", enabled: true, writebackEnabled: false,
      settings: { downloadPdfs: true, pdfPublishing },
    });
    const issues = (pdfPublishing: unknown, content?: unknown) =>
      validateOwnerSections([
        { sectionKey: "sources", payload: [zotero(pdfPublishing)] },
        ...(content ? [{ sectionKey: "content" as const, payload: content }] : []),
      ]).issues.filter((issue) => issue.keyword === "pdfPublishing");
    const pointer = "/sources/0/settings/pdfPublishing/tags";

    expect(issues({ mode: "tagged", tags: [] })).toEqual([expect.objectContaining({ pointer })]);
    expect(issues({ mode: "every", tags: [] })).toEqual([]);
    expect(issues({ mode: "tagged", tags: ["approved", "approved"] })).toEqual([expect.objectContaining({ pointer })]);
    const content = { tags: { hidden: ["hide"], internal: ["staff"] }, openAccessLabel: "open" };
    expect(issues({ mode: "tagged", tags: ["HIDE"] }, content)).toEqual([expect.objectContaining({ pointer })]);
    expect(issues({ mode: "every", tags: ["Staff"] }, content)).toEqual([expect.objectContaining({ pointer })]);
    expect(issues({ mode: "tagged", tags: ["approved"] }, content)).toEqual([]);
  });

  test("accepts export switches and refuses the old file addresses", () => {
    expect(
      validateOwnerSections([{ sectionKey: "exports", payload: { ris: true, bibtex: false, atom: true } }]).issues,
    ).toEqual([]);
    expect(
      validateOwnerSections([{ sectionKey: "exports", payload: { ris: "https://feeds.example.test/library.ris" } }])
        .issues,
    ).toEqual([expect.objectContaining({ pointer: "/exports/ris" })]);
  });

  test("reports duplicate rows and, when asked, the required sections that are missing", () => {
    expect(REQUIRED_OWNER_SECTION_KEYS).toEqual([
      "identity",
      "theme",
      "localization",
    ]);
    const partial = validateOwnerSections([
      { sectionKey: "footer", payload: ownerSections.footer },
      { sectionKey: "footer", payload: ownerSections.footer },
      { sectionKey: "services", payload: {} },
      { sectionKey: "authentication", payload: {} },
    ]);
    expect(partial.issues).toEqual([
      expect.objectContaining({ pointer: "/footer", keyword: "duplicate" }),
      expect.objectContaining({ pointer: "/services", keyword: "platformSection" }),
      expect.objectContaining({
        pointer: "/authentication",
        keyword: "platformSection",
      }),
    ]);
    const complete = validateOwnerSections(
      [
        { sectionKey: "identity", payload: ownerSections.identity },
        { sectionKey: "localization", payload: initialLocalizationPayload() },
      ],
      { requireComplete: true },
    );
    expect(complete.issues).toEqual([
      expect.objectContaining({ pointer: "/theme", keyword: "required" }),
    ]);
  });
});

describe("assembleEvidenceLibraryConfiguration", () => {
  test("merges every saved section over schema defaults and platform values", () => {
    const configuration = assembleEvidenceLibraryConfiguration({
      sections: ownerSections,
      managed: managedConfiguration,
      now: new Date("2026-08-24T19:00:00.000Z"),
    });

    expect(validateLibraryConfigStructure(configuration)).toEqual({
      valid: true,
      issues: [],
    });
    expect(configuration).toMatchObject({
      identity: ownerSections.identity,
      localization: ownerSections.localization,
      navigation: ownerSections.navigation,
      footer: { poweredBy: true, disclaimer: "Views are the authors' own." },
      filters: { years: { enabled: true } },
      features: { collections: false, countryFocus: false, readerAccounts: false },
      // Sections that were never saved come from the schema defaults.
      institutions: [],
      contact: {},
      citations: { showUrl: false },
      search: { embedder: null },
      services: {
        database: { url: managedConfiguration.databaseUrl },
        search: {
          host: managedConfiguration.searchHost,
          index: managedConfiguration.searchIndex,
          key: managedConfiguration.searchKey,
        },
        zotero: { translationUrl: managedConfiguration.zoteroTranslationUrl },
      },
      authentication: {
        openScholar: {
          convexSiteUrl: managedConfiguration.convexSiteUrl,
          libraryId: managedConfiguration.libraryId,
          libraryUrl: managedConfiguration.libraryUrl,
          accountUrl: managedConfiguration.accountUrl,
          machineCredential: managedConfiguration.machineCredential,
          oauth: managedConfiguration.oauth,
        },
        secret: managedConfiguration.authenticationSecret,
      },
    });

    const withoutZotero = assembleEvidenceLibraryConfiguration({
      sections: ownerSections,
      managed: { ...managedConfiguration, zoteroTranslationUrl: undefined },
      now: new Date("2026-08-24T19:00:00.000Z"),
    });
    expect(
      (withoutZotero.services as Record<string, unknown>).zotero,
    ).not.toHaveProperty("translationUrl");
    expect(withoutZotero.services).not.toHaveProperty("openAlex");
    expect(withoutZotero).toMatchObject({ content: { openAccessLabel: "open" } });

    // With OpenScholar's OpenAlex key the library looks up the open access of records from other sources.
    const withOpenAlex = assembleEvidenceLibraryConfiguration({
      sections: ownerSections,
      managed: { ...managedConfiguration, openAlexApiKey: "openalex-platform-key" },
      now: new Date("2026-08-24T19:00:00.000Z"),
    });
    expect(validateLibraryConfigStructure(withOpenAlex).valid).toBe(true);
    expect(withOpenAlex.services).toMatchObject({ openAlex: { apiKey: "openalex-platform-key" } });
  });

  test("ignores owner rows for platform sections and hands sources to the credential hook", () => {
    const configuration = assembleEvidenceLibraryConfiguration({
      sections: {
        ...ownerSections,
        services: { database: { url: "postgresql://owner-wrote-this" } },
        sources: [
          { key: "main", provider: "zotero", groupId: "12345" },
        ],
      },
      managed: managedConfiguration,
      applySourceCredentials: (sources) =>
        sources.map((source) => ({ ...source, apiKey: `key-${source.groupId}` })),
    });
    expect(configuration.services.database.url).toBe(
      managedConfiguration.databaseUrl,
    );
    expect(configuration.sources).toEqual([
      expect.objectContaining({
        key: "main",
        groupId: "12345",
        apiKey: "key-12345",
      }),
    ]);
  });

  test("gives only the switched-on OpenRouter entry the stored key", () => {
    const apply = createAiProviderKey("sk-or-stored");
    expect(
      apply([
        {
          provider: AI_PROVIDER,
          enabled: true,
          models: [TEST_AI_MODELS[0]],
          defaultModel: TEST_AI_MODELS[0],
        },
      ]),
    ).toEqual([
      {
        provider: AI_PROVIDER,
        enabled: true,
        models: [TEST_AI_MODELS[0]],
        defaultModel: TEST_AI_MODELS[0],
        apiKey: "sk-or-stored",
      },
    ]);
    // A switched-off entry never needs a key and never receives one.
    expect(
      createAiProviderKey(undefined)([{ provider: AI_PROVIDER, enabled: false }]),
    ).toEqual([{ provider: AI_PROVIDER, enabled: false }]);
    expect(() =>
      createAiProviderKey(undefined)([{ provider: AI_PROVIDER, enabled: true }]),
    ).toThrow(ConfigurationAssemblyError);
  });

  test("never hands the key to another vendor, a second provider, or none", () => {
    const apply = createAiProviderKey("sk-or-stored");
    expect(() => apply([])).toThrow(ConfigurationAssemblyError);
    expect(() => apply([{ provider: "openai", enabled: true }])).toThrow(
      ConfigurationAssemblyError,
    );
    expect(() =>
      apply([
        { provider: AI_PROVIDER, enabled: true, defaultModel: TEST_AI_MODELS[0] },
        { provider: AI_PROVIDER, enabled: true, defaultModel: TEST_AI_MODELS[0] },
      ]),
    ).toThrow(ConfigurationAssemblyError);
  });

  test("explains when OpenRouter models have not synced yet", () => {
    try {
      assembleEvidenceLibraryConfiguration({
        sections: {
          ...ownerSections,
          features: { ...ownerSections.features, ai: true },
          ai: {
            providers: [
              {
                provider: AI_PROVIDER,
                enabled: true,
                models: [TEST_AI_MODELS[0]],
                defaultModel: TEST_AI_MODELS[0],
              },
            ],
          },
        },
        managed: {
          ...managedConfiguration,
          allowedAiModels: [],
          aiModelCatalogReady: false,
        },
      });
      throw new Error("Expected assembly to refuse an empty model catalog");
    } catch (error) {
      expect(error).toBeInstanceOf(ConfigurationAssemblyError);
      expect((error as ConfigurationAssemblyError).issues).toContainEqual(
        expect.objectContaining({
          pointer: "/ai/providers/0/models",
          message:
            "OpenRouter models have not synced to Openscholar yet. Try again shortly.",
        }),
      );
    }
  });

  test.each([
    [
      "another vendor",
      [{ provider: "openai", enabled: true, defaultModel: "gpt-5.4" }],
      true,
      "/ai/providers/0/provider",
    ],
    [
      "two providers",
      [
        { provider: AI_PROVIDER, enabled: true, defaultModel: TEST_AI_MODELS[0] },
        { provider: AI_PROVIDER, enabled: false },
      ],
      true,
      "/ai/providers",
    ],
    [
      "no model on a switched-on entry",
      [{ provider: AI_PROVIDER, enabled: true }],
      true,
      "/ai/providers/0/models",
    ],
    [
      "a model outside the synced OpenRouter catalog",
      [
        {
          provider: AI_PROVIDER,
          enabled: true,
          models: ["made-up/model"],
          defaultModel: "made-up/model",
        },
      ],
      true,
      "/ai/providers/0/models/0",
    ],
    [
      "a provider switched on while AI answers are off",
      [
        {
          provider: AI_PROVIDER,
          enabled: true,
          models: [TEST_AI_MODELS[0]],
          defaultModel: TEST_AI_MODELS[0],
        },
      ],
      false,
      "/ai/providers/0/enabled",
    ],
    ["AI answers on with no provider at all", [], true, "/ai/providers"],
    // An AI row that is there must hold one provider, even with AI off. Only
    // a library that never saved the row has none.
    ["a saved AI row with no provider", [], false, "/ai/providers"],
  ])(
    "refuses %s when the configuration is assembled",
    (_name, providers, featuresAi, pointer) => {
      const input = {
        sections: {
          ...ownerSections,
          features: { ...ownerSections.features, ai: featuresAi },
          ai: { providers },
        },
        managed: managedConfiguration,
        applyAiProviderKey: createAiProviderKey("sk-or-stored"),
      };
      expect(() => assembleEvidenceLibraryConfiguration(input)).toThrow(
        ConfigurationAssemblyError,
      );
      try {
        assembleEvidenceLibraryConfiguration(input);
      } catch (error) {
        expect((error as ConfigurationAssemblyError).issues).toContainEqual(
          expect.objectContaining({ pointer, section: "ai" }),
        );
      }
    },
  );

  test(
    "puts the AI key into the assembled configuration and nowhere else",
    () => {
      const configuration = assembleEvidenceLibraryConfiguration({
        sections: {
          ...ownerSections,
          features: { ...ownerSections.features, ai: true },
          ai: {
            providers: [
              {
                provider: AI_PROVIDER,
                enabled: true,
                models: [TEST_AI_MODELS[0]],
                defaultModel: TEST_AI_MODELS[0],
              },
            ],
          },
        },
        managed: {
          ...managedConfiguration,
          embeddingApiKey: "sk-or-embed",
          aiModelMetadata: {
            [TEST_AI_MODELS[0]]: { name: "GPT-5.6 Luna", company: "OpenAI" },
            "not/selected": { name: "Not selected", company: "Other" },
          },
        },
        applyAiProviderKey: createAiProviderKey("sk-or-stored"),
      });
      expect(validateLibraryConfigStructure(configuration)).toEqual({
        valid: true,
        issues: [],
      });
      expect(configuration.ai).toEqual({
        providers: [
          {
            provider: AI_PROVIDER,
            enabled: true,
            models: [TEST_AI_MODELS[0]],
            defaultModel: TEST_AI_MODELS[0],
            apiKey: "sk-or-stored",
            modelMetadata: {
              [TEST_AI_MODELS[0]]: { name: "GPT-5.6 Luna", company: "OpenAI" },
            },
          },
        ],
        prompts: {},
      });
    },
  );

  test("writes the platform embedder and switches AI search on with AI answers", () => {
    const configuration = assembleEvidenceLibraryConfiguration({
      sections: {
        ...ownerSections,
        features: { ...ownerSections.features, ai: true },
        ai: {
          providers: [
            {
              provider: AI_PROVIDER,
              enabled: true,
              models: [TEST_AI_MODELS[0]],
              defaultModel: TEST_AI_MODELS[0],
            },
          ],
        },
      },
      managed: { ...managedConfiguration, embeddingApiKey: "sk-or-embed" },
      applyAiProviderKey: createAiProviderKey("sk-or-stored"),
    });
    expect(validateLibraryConfigStructure(configuration)).toEqual({
      valid: true,
      issues: [],
    });
    expect(configuration.search).toMatchObject({
      embedder: {
        source: "rest",
        url: "https://openrouter.ai/api/v1/embeddings",
        apiKey: "sk-or-embed",
        dimensions: 1024,
        request: {
          model: "perplexity/pplx-embed-v1-0.6b",
          input: ["{{text}}", "{{..}}"],
        },
        response: { data: [{ embedding: "{{embedding}}" }, "{{..}}"] },
      },
    });
    expect(configuration.features).toMatchObject({
      ai: true,
      aiSearch: true,
      deepResearch: false,
    });
  });

  test("leaves the embedder out and AI search off when AI answers are off", () => {
    const configuration = assembleEvidenceLibraryConfiguration({
      sections: {
        ...ownerSections,
        features: { ...ownerSections.features, ai: false, aiSearch: true },
      },
      managed: { ...managedConfiguration, embeddingApiKey: "sk-or-embed" },
    });
    expect(validateLibraryConfigStructure(configuration).valid).toBe(true);
    expect(configuration.search).toMatchObject({ embedder: null });
    expect(configuration.features).toMatchObject({
      ai: false,
      aiSearch: false,
    });
  });

  test("refuses AI answers when the platform has no embedding key", () => {
    const input = {
      sections: {
        ...ownerSections,
        features: { ...ownerSections.features, ai: true },
        ai: {
          providers: [
            {
              provider: AI_PROVIDER,
              enabled: true,
              models: [TEST_AI_MODELS[0]],
              defaultModel: TEST_AI_MODELS[0],
            },
          ],
        },
      },
      managed: managedConfiguration,
      applyAiProviderKey: createAiProviderKey("sk-or-stored"),
    };
    expect(() => assembleEvidenceLibraryConfiguration(input)).toThrow(
      ConfigurationAssemblyError,
    );
    try {
      assembleEvidenceLibraryConfiguration(input);
    } catch (error) {
      expect((error as ConfigurationAssemblyError).issues).toContainEqual({
        pointer: "/search/embedder",
        section: "ai",
        keyword: "platformEmbedder",
        message: PLATFORM_EMBEDDING_KEY_MISSING_MESSAGE,
      });
    }
  });

  test("keeps deep research off even when a saved row asks for it", () => {
    const configuration = assembleEvidenceLibraryConfiguration({
      sections: {
        ...ownerSections,
        features: { ...ownerSections.features, ai: true, deepResearch: true },
        ai: {
          providers: [
            {
              provider: AI_PROVIDER,
              enabled: true,
              models: [TEST_AI_MODELS[0]],
              defaultModel: TEST_AI_MODELS[0],
            },
          ],
        },
      },
      managed: { ...managedConfiguration, embeddingApiKey: "sk-or-embed" },
      applyAiProviderKey: createAiProviderKey("sk-or-stored"),
    });
    expect(validateLibraryConfigStructure(configuration).valid).toBe(true);
    expect(configuration.features).toMatchObject({
      ai: true,
      aiSearch: true,
      deepResearch: false,
    });
  });

  test("keeps people written in by hand, cleaned as the runtime reads them, as people a step may name", () => {
    const configuration = assembleEvidenceLibraryConfiguration({
      sections: {
        ...ownerSections,
        home: {
          curation: { steps: [{ type: "check", editor: "custom_laila" }] },
          people: [
            { id: "custom_laila", name: "  Laila\nFriese ", photo: "https://photos.example.test/laila.webp", title: "Senior Editor" },
            { id: "custom_blank", name: "   " },
            { id: "custom_yomna", name: "Yomna El-Serafy", photo: "http://photos.example.test/yomna.webp" },
          ],
        },
      },
      managed: { ...managedConfiguration, team: [] },
    });
    expect(validateLibraryConfigStructure(configuration).valid).toBe(true);
    expect(configuration.home).toMatchObject({
      people: [
        { id: "custom_laila", name: "Laila Friese", photo: "https://photos.example.test/laila.webp", title: "Senior Editor" },
        { id: "custom_yomna", name: "Yomna El-Serafy" },
      ],
      curation: { steps: [{ type: "check", editor: "custom_laila" }] },
    });
    // A photo the page could not show is left out rather than breaking it.
    expect((configuration.home as { people: object[] }).people[1]).not.toHaveProperty("photo");
  });

  test("asks for a name and an https photo for people written in by hand", () => {
    const issues = validateOwnerSection("home", {
      people: [{ id: "custom_x", name: "", photo: "http://photos.example.test/x.webp" }],
    }).issues;
    expect(issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ pointer: "/home/people/0/name", message: "Write the name of each person shown." }),
        expect.objectContaining({ pointer: "/home/people/0/photo", message: "Use a photo address that starts with https://." }),
      ]),
    );
    // A team member's photo is their account's and is never checked here.
    expect(
      validateOwnerSection("home", { people: [{ id: "user_ada", name: "Ada", photo: "http://img.example.test/a.png" }] }).issues
        .filter((issue) => issue.pointer.endsWith("/photo") && issue.keyword === "format" && issue.message.includes("https://")),
    ).toEqual([]);
  });

  test("fills the home page from the team and leaves out whoever left it", () => {
    const configuration = assembleEvidenceLibraryConfiguration({
      sections: {
        ...ownerSections,
        home: {
          curation: {
            steps: [
              { type: "check", editor: "user_ada" },
              { type: "check", editor: "user_gone" },
              { type: "text", title: "Read" },
            ],
          },
          people: [
            { id: "user_gone", name: "Gone", title: "Founder" },
            {
              id: "user_ada",
              name: "Old name",
              photo: "https://img.example.test/old.png",
              title: "Editor in chief",
              location: "London",
            },
            { id: "user_alan", name: "Alan", photo: "https://img.example.test/stale.png" },
          ],
        },
      },
      managed: {
        ...managedConfiguration,
        team: [
          { id: "user_ada", name: "Ada Lovelace", photo: "https://img.example.test/ada.png" },
          { id: "user_alan", name: "Alan Turing" },
        ],
      },
    });
    expect(validateLibraryConfigStructure(configuration).valid).toBe(true);
    expect(configuration.home).toMatchObject({
      directory: [
        { id: "user_ada", name: "Ada Lovelace", photo: "https://img.example.test/ada.png" },
        { id: "user_alan", name: "Alan Turing" },
      ],
      people: [
        {
          id: "user_ada",
          name: "Ada Lovelace",
          photo: "https://img.example.test/ada.png",
          title: "Editor in chief",
          location: "London",
        },
        { id: "user_alan", name: "Alan Turing" },
      ],
      curation: {
        steps: [
          { type: "check", editor: "user_ada" },
          { type: "check" },
          { type: "text", title: "Read" },
        ],
      },
    });
    const home = configuration.home as { people: object[]; directory: object[] };
    expect(home.people[1]).not.toHaveProperty("photo");
    expect(home.directory[1]).not.toHaveProperty("photo");

    const odd = assembleEvidenceLibraryConfiguration({
      sections: { ...ownerSections, home: { people: [{ id: "user_nameless", name: "Old name" }] } },
      managed: {
        ...managedConfiguration,
        team: [
          { id: "user_lines", name: "Ada\nLovelace", photo: "https://img.example.test/ada.png#photo" },
          { id: "user_nameless", name: "   " },
        ],
      },
    });
    expect(validateLibraryConfigStructure(odd).valid).toBe(true);
    expect(odd.home).toMatchObject({ directory: [{ id: "user_lines", name: "Ada Lovelace" }], people: [] });
    expect((odd.home as { directory: object[] }).directory[0]).not.toHaveProperty("photo");

    // The last member edits a step, so the capped directory names them first.
    const crowded = assembleEvidenceLibraryConfiguration({
      sections: {
        ...ownerSections,
        home: { people: [], curation: { steps: [{ type: "check", editor: "user_500" }] } },
      },
      managed: {
        ...managedConfiguration,
        team: Array.from({ length: 501 }, (_, index) => ({
          id: `user_${index}`,
          name: index === 0 ? "A".repeat(200) : `Person ${index}`,
          photo: index === 0 ? "http://img.example.test/plain.png" : undefined,
        })),
      },
    });
    expect(validateLibraryConfigStructure(crowded).valid).toBe(true);
    const directory = (crowded.home as { directory: { id: string; name: string; photo?: string }[] }).directory;
    expect(directory).toHaveLength(500);
    expect(directory[0]!.id).toBe("user_500");
    expect(directory[1]!.name).toHaveLength(120);
    expect(directory[1]).not.toHaveProperty("photo");

    const withoutHome = assembleEvidenceLibraryConfiguration({
      sections: ownerSections,
      managed: { ...managedConfiguration, team: [{ id: "user_ada", name: "Ada" }] },
    });
    expect(withoutHome).not.toHaveProperty("home");
  });

  test("refuses a text-only step without a name, as the runtime would", () => {
    const result = validateOwnerSection("home", {
      curation: { steps: [{ type: "arrival" }, { type: "text", text: "Words only" }] },
    });
    expect(result.valid).toBe(false);
    expect(result.issues).toContainEqual(expect.objectContaining({ pointer: "/home/curation/steps/1/title" }));
  });

  test("refuses a figure on a step that counts its own, as the runtime would", () => {
    const result = validateOwnerSection("home", {
      curation: { steps: [{ type: "search", figure: { value: "2", label: "terms" } }, { type: "text", title: "Screened", figure: { value: "2", label: "terms" } }] },
    });
    expect(result.valid).toBe(false);
    expect(result.issues.map((issue) => issue.pointer)).toEqual(["/home/curation/steps/0/figure"]);
  });

  test("adds the platform mail service under the owner's recipients", () => {
    const configuration = assembleEvidenceLibraryConfiguration({
      sections: {
        ...ownerSections,
        email: { ...emailWithRecipients, smtp: { host: "owner.example.test" } },
      },
      managed: { ...managedConfiguration, mail: platformMail },
    });
    expect(configuration.email).toEqual({
      ...emailWithRecipients,
      smtp: platformMail,
    });
    expect(validateLibraryConfigStructure(configuration).valid).toBe(true);
  });

  test("fills the platform icon set until the owner uploads a favicon", () => {
    const { assets: _assets, ...identityWithoutAssets } = ownerSections.identity;
    const filled = assembleEvidenceLibraryConfiguration({
      sections: { ...ownerSections, identity: identityWithoutAssets },
      managed: { ...managedConfiguration, brand: platformBrand },
    });
    expect(validateLibraryConfigStructure(filled).valid).toBe(true);
    expect(filled.identity).toMatchObject({
      assets: {
        logoLight: platformBrand.logoUrl,
        logoDark: platformBrand.logoDarkUrl,
        favicon: platformBrand.faviconUrl,
        icons: platformBrand.iconUrls,
      },
    });

    const partial = assembleEvidenceLibraryConfiguration({
      sections: {
        ...ownerSections,
        identity: {
          ...identityWithoutAssets,
          assets: { favicon: "https://assets.example.test/own-favicon.svg" },
        },
      },
      managed: { ...managedConfiguration, brand: platformBrand },
    });
    expect(partial.identity).toMatchObject({
      assets: {
        logoLight: platformBrand.logoUrl,
        logoDark: platformBrand.logoDarkUrl,
        favicon: "https://assets.example.test/own-favicon.svg",
      },
    });
    expect(
      (partial.identity as { assets: Record<string, unknown> }).assets.icons,
    ).toEqual([]);

    const lightOnly = assembleEvidenceLibraryConfiguration({
      sections: {
        ...ownerSections,
        identity: {
          ...identityWithoutAssets,
          assets: { logoLight: "https://assets.example.test/own-logo.svg" },
        },
      },
      managed: { ...managedConfiguration, brand: platformBrand },
    });
    expect(lightOnly.identity).toMatchObject({
      assets: {
        logoLight: "https://assets.example.test/own-logo.svg",
        logoDark: "https://assets.example.test/own-logo.svg",
      },
    });

    // Without a dark version set, dark mode shows the light logo.
    const { logoDarkUrl: _dark, ...lightBrandOnly } = platformBrand;
    const oneLogo = assembleEvidenceLibraryConfiguration({
      sections: { ...ownerSections, identity: identityWithoutAssets },
      managed: { ...managedConfiguration, brand: lightBrandOnly },
    });
    expect(oneLogo.identity).toMatchObject({ assets: { logoLight: platformBrand.logoUrl, logoDark: platformBrand.logoUrl } });

    const own = assembleEvidenceLibraryConfiguration({
      sections: ownerSections,
      managed: { ...managedConfiguration, brand: platformBrand },
    });
    expect(own.identity).toMatchObject({ assets: ownerSections.identity.assets });
  });

  test("refuses a missing logo when the platform brand is not set up", () => {
    const { assets: _assets, ...identityWithoutAssets } = ownerSections.identity;
    const input = {
      sections: { ...ownerSections, identity: identityWithoutAssets },
      managed: managedConfiguration,
    };
    expect(() => assembleEvidenceLibraryConfiguration(input)).toThrow(
      ConfigurationAssemblyError,
    );
    try {
      assembleEvidenceLibraryConfiguration(input);
    } catch (error) {
      expect((error as ConfigurationAssemblyError).issues).toEqual([
        expect.objectContaining({
          pointer: "/identity/assets/logoDark",
          section: "identity",
          keyword: "platformBrand",
        }),
        expect.objectContaining({
          pointer: "/identity/assets/favicon",
          section: "identity",
          keyword: "platformBrand",
        }),
      ]);
    }
  });

  test("refuses recipients when the platform mail service is not set up", () => {
    const withRecipients = {
      sections: { ...ownerSections, email: emailWithRecipients },
      managed: managedConfiguration,
    };
    expect(() => assembleEvidenceLibraryConfiguration(withRecipients)).toThrow(
      ConfigurationAssemblyError,
    );
    try {
      assembleEvidenceLibraryConfiguration(withRecipients);
    } catch (error) {
      expect((error as ConfigurationAssemblyError).issues).toEqual([
        expect.objectContaining({
          pointer: "/email/smtp/host",
          section: "email",
          keyword: "platformMail",
        }),
      ]);
    }
    // No recipients: the library deploys without a mail service.
    const withoutRecipients = assembleEvidenceLibraryConfiguration({
      sections: { ...ownerSections, email: {} },
      managed: managedConfiguration,
    });
    expect(withoutRecipients.email).toEqual({ smtp: { port: 587, security: "starttls" } });
  });

  test("reports owner and platform failures with field pointers", () => {
    const broken = {
      sections: {
        ...ownerSections,
        identity: {
          ...ownerSections.identity,
          assets: { ...ownerSections.identity.assets, favicon: "not a URL" },
        },
      },
      managed: { ...managedConfiguration, authenticationSecret: "" },
    };
    expect(() => assembleEvidenceLibraryConfiguration(broken)).toThrow(
      ConfigurationAssemblyError,
    );
    try {
      assembleEvidenceLibraryConfiguration(broken);
    } catch (error) {
      expect(
        (error as ConfigurationAssemblyError).issues.map((issue) => issue.pointer),
      ).toEqual(
        expect.arrayContaining([
          "/authentication/secret",
          "/identity/assets/favicon",
        ]),
      );
    }
    expect(() =>
      assembleEvidenceLibraryConfiguration({
        sections: { identity: ownerSections.identity },
        managed: managedConfiguration,
      }),
    ).toThrow(ConfigurationAssemblyError);
  });
});


describe("the platform embedding key", () => {
  test("prefers the embedding key, then the shared OpenRouter key", () => {
    expect(
      platformEmbeddingKey({
        EL_EMBEDDING_OPENROUTER_KEY: "sk-or-embed",
        OPENROUTER_API_KEY: "sk-or-shared",
      }),
    ).toBe("sk-or-embed");
    expect(
      platformEmbeddingKey({ OPENROUTER_API_KEY: "sk-or-shared" }),
    ).toBe("sk-or-shared");
    expect(
      platformEmbeddingKey({
        EL_EMBEDDING_OPENROUTER_KEY: "   ",
        OPENROUTER_API_KEY: "sk-or-shared",
      }),
    ).toBe("sk-or-shared");
    expect(platformEmbeddingKey({})).toBeUndefined();
    expect(
      platformEmbeddingKey({ EL_EMBEDDING_OPENROUTER_KEY: " sk-or-embed " }),
    ).toBe("sk-or-embed");
  });

  test("builds the REST block the runtime accepts", () => {
    expect(platformSearchEmbedder("sk-or-embed")).toEqual({
      source: "rest",
      url: "https://openrouter.ai/api/v1/embeddings",
      apiKey: "sk-or-embed",
      dimensions: 1024,
      request: {
        model: "perplexity/pplx-embed-v1-0.6b",
        input: ["{{text}}", "{{..}}"],
      },
      response: { data: [{ embedding: "{{embedding}}" }, "{{..}}"] },
    });
  });
});

describe("platform-owned fields an owner may not save", () => {
  test.each([
    ["aiSearch", { ai: true, aiSearch: true }, "/features/aiSearch"],
    ["deepResearch", { ai: true, deepResearch: true }, "/features/deepResearch"],
  ])("refuses a features row carrying %s", (_name, payload, pointer) => {
    const result = validateOwnerSection("features", payload);
    expect(result.valid).toBe(false);
    expect(result.issues).toContainEqual(
      expect.objectContaining({ pointer, section: "features" }),
    );
    // The switches an owner does own still save.
    expect(validateOwnerSection("features", { ai: true }).valid).toBe(true);
  });

  test("refuses a search row carrying an embedder", () => {
    const result = validateOwnerSection("search", {
      embedder: {
        source: "rest",
        url: "https://openrouter.ai/api/v1/embeddings",
        request: { input: ["{{text}}"] },
        response: { data: [{ embedding: "{{embedding}}" }] },
      },
    });
    expect(result.valid).toBe(false);
    expect(result.issues).toContainEqual(
      expect.objectContaining({ pointer: "/search/embedder", section: "search" }),
    );
    expect(validateOwnerSection("search", { fullText: true }).valid).toBe(true);
  });

  test.each(["largeModel", "smallModel"])(
    "refuses an AI provider entry carrying %s",
    (field) => {
      const result = validateOwnerSection(
        "ai",
        {
          providers: [
            {
              provider: AI_PROVIDER,
              enabled: true,
              models: [TEST_AI_MODELS[0]],
              defaultModel: TEST_AI_MODELS[0],
              [field]: TEST_AI_MODELS[0],
            },
          ],
        },
        { featuresAi: true },
      );
      expect(result.valid).toBe(false);
      expect(result.issues).toContainEqual(
        expect.objectContaining({
          pointer: `/ai/providers/0/${field}`,
          section: "ai",
        }),
      );
    },
  );
});


test("assembles enabled notification delivery with the runtime private Redis service", () => {
  const result = assembleEvidenceLibraryConfiguration({
    sections: {...ownerSections, notifications: {enabled: true, schedule: {frequency: "weekly", weekday: 1, time: "09:00", timezone: "UTC"}}},
    managed: {...managedConfiguration, mail: platformMail},
  });
  expect(result.services).toMatchObject({redis: {url: "redis://evidence-library-redis:6379"}});
});
