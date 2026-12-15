import { act, render, screen, within } from "@testing-library/react";
import type userEvent from "@testing-library/user-event";
import { ConvexError } from "convex/values";
import { NuqsTestingAdapter } from "nuqs/adapters/testing";
import { TooltipProvider } from "@/components/ui/tooltip";
import { beforeAll, vi } from "vitest";

// Shared by the configuration workspace tests. Every test renders all fifteen
// configuration sections. A case takes about two seconds alone, and up to 22
// seconds in CI, where the type check and the browser job's build share the
// CPU. The tests are spread over several files so Vitest runs them at once.
vi.setConfig({ testTimeout: 60_000 });

/** What the mocked Convex hooks answer; each test sets what it needs. */
export const harness = {
  manualDigestAvailable: false as boolean | undefined,
  // What the platform says a publish needs from the library's software.
  publishRuntimeAnswer: undefined as "current" | "update" | "unreleased" | undefined,
  /** The credential rows the page reads; a test may add the OpenRouter key. */
  storedCredentials: [] as { credentialKey: string }[],
  // One action callback per test, as Convex gives one per mounted section; the
  // Versions section caches its update check by that callback.
  checkAction: (() => undefined) as (args: unknown) => unknown,
};

const queryMock = vi.hoisted(() => vi.fn());

const mutationMock = vi.hoisted(() => vi.fn());
// The Versions section checks for software updates when the page opens.
const checkMock = vi.hoisted(() =>
  vi.fn(async () => ({
    running: "aaaaaaa1234",
    latest: "aaaaaaa1234",
    changes: [],
    checkedAt: Date.UTC(2026, 7, 26, 12, 0),
  })),
);
const pushMock = vi.hoisted(() => vi.fn());
const toastMock = vi.hoisted(() => {
  const toast = Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() });
  return toast;
});

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  useParams: () => ({}),
  useRouter: () => ({ push: pushMock }),
}));

vi.mock("next-intl", async () => { const messages = (await import("@/messages/en-US.json")).default as unknown as Record<string, unknown>; const english = (namespace: string, key: string) => `${namespace}.${key}`.split(".").reduce<unknown>((at, part) => (at as Record<string, unknown>)?.[part], messages); return ({
  useLocale: () => "en-US",
  // Keys under the page namespace come back as-is ("identity.nameLabel"); the sections with their own namespace read in English.
  useTranslations: (namespace: string) => (key: string) => {
    if (/^(library(Home|Team|Notification)|richText|sharedControls)/.test(namespace)) return english(namespace, key) as string;
    const full = `${namespace}.${key}`;
    const prefix = "evidenceLibraryConfiguration.";
    return full.startsWith(prefix) ? full.slice(prefix.length) : full;
  },
  useFormatter: () => ({ dateTime: (date: Date) => date.toISOString() }),
  useNow: () => new Date("2026-09-27T12:10:00.000Z"),
}); });;

vi.mock("sonner", () => ({ toast: toastMock }));

// The Team section opens Clerk's organisation modal from its manage button, and marks you in its list.
vi.mock("@clerk/nextjs", () => ({
  useClerk: () => ({ openOrganizationProfile: vi.fn() }),
  useUser: () => ({ user: { id: "user_me" } }),
}));

vi.mock("@/convex/_generated/api", () => ({
  api: {
    evidenceLibraries: {
      assistant: { setVisibility: "setVisibility", addedPapers: "addedPapers" },
      digests: { manual: { available: "manualDigestAvailable" }, manualActions: { send: "sendManualDigest" } },
      publicationProviders: {get: "getPublicationProviders"},
      publicationProviderActions: {verifyAndSave: "verifyPublicationProviders"},
      queries: { getDraft: "getDraft", listTeam: "listTeam" },
      team: { addOrganizationMember: "addOrganizationMember", changeRole: "changeRole", removeMember: "removeMember" },
      invitations: { change: "changeInvitation" },
      invitationActions: { invite: "inviteMember" },
      organizationGrants: { grant: "grantOrganization", changeRole: "changeOrganizationRole", remove: "removeOrganization", grantable: "grantableOrganizations" },
      credentials: { listCredentials: "listCredentials" },
      credentialActions: { writeCredential: "writeCredential" },
      aiProviderKey: { removeAiProviderKey: "removeAiProviderKey" },
      openAlexSourceKey: { removeOpenAlexKey: "removeOpenAlexKey" },
      sourceStatus: { listForLibrary: "listSourceStatus" },
      collectionSources: {
        listCollectionSources: "listCollectionSources",
        connectCollectionSource: "connectCollectionSource",
      },
      mutations: {
        activateConfiguration: "activateConfiguration",
        saveDraftSections: "saveDraftSections",
      },
      teardown: { requestDevelopmentTeardown: "requestDevelopmentTeardown" },
      uploads: { generateUploadUrl: "generateUploadUrl" },
      uploadActions: { upload: "upload", remove: "remove" },
      updates: { check: "check", getAddressNotice: "getAddressNotice", lastCheck: "lastCheck", publishRuntime: "publishRuntime" },
      applications: { setOpen: "setOpenApplications", waiting: "waitingApplications", waitingCounts: "waitingApplicationCounts" },
      addressActions: { moveLibraryAddress: "moveLibraryAddress" },
      configurationDeployment: {
        retryConfigurationDeployment: "retryConfigurationDeployment",
      },
      domains: {
        listDomains: "listDomains",
        chooseMainAddress: "chooseMainAddress",
        stageMainDomainRemoval: "stageMainDomainRemoval",
      },
      domainActions: {
        addDomain: "addDomain",
        checkDomains: "checkDomains",
        removeDomain: "removeDomain",
      },
      versions: {
        listVersionRows: "listVersionRows",
        countVersions: "countVersions",
        startRuntimeUpdate: "startRuntimeUpdate",
        restoreRevision: "restoreRevision",
        setDomainPrimary: "setDomainPrimary",
      },
    },
    workspaces: { move: { held: "moveHeld", move: "moveItem", refusals: "moveRefusals" } },
    zotero: {
      actions: { startOAuth: "startOAuth" },
      mutations: { disconnect: "disconnect" },
      queries: { getConnectionStatus: "getConnectionStatus" },
      libraryGroups: { listZoteroGroups: "listZoteroGroups", removeZoteroGroup: "removeZoteroGroup" },
      libraryGroupActions: { listMyZoteroGroups: "listMyZoteroGroups", connectZoteroGroup: "connectZoteroGroup" },
      runtimeReadActions: {
        listCollections: "listRuntimeCollections",
        listInstitutions: "listInstitutions",
        resolveLibraryCollections: "resolveLibraryCollections",
        listPublications: "listPublications",
        readPublication: "readPublication",
        readHomeQuestions: "readHomeQuestions",
        requestSourceRun: "requestSourceRun",
      },
    },
    library: { collections: { listCollections: "listCollections" } },
    models: {
      queries: {
        listCatalogOptions: "listCatalogOptions",
      },
    },
  },
}));


// The page asks the library to name the collections it shows.
const resolveCollectionsMock = vi.hoisted(() => vi.fn(async () => ({ items: [] })));
// The Home card asks the library for its own questions and reviewed publications.
const homeQuestionsMock = vi.hoisted(() =>
  vi.fn(async () => ({ questions: ["What does the evidence say about literacy?", null, null] })),
);
const reviewedPublicationsMock = vi.hoisted(() => vi.fn(async () => ({ page: [], isDone: true, continueCursor: "" })));

// OpenAlex is not asked during tests.
vi.mock("@/lib/hooks/use-history-count", () => ({
  useOpenAlexQueryCounts: () => [],
}));
vi.mock("@/components/providers/convex-provider", () => ({
  useAuthReadiness: () => ({ canRunProtectedQueries: true, phase: "ready" }),
}));
vi.mock("convex-helpers/react/cache/hooks", async () => ({
  useQuery: (await import("convex/react")).useQuery,
}));
vi.mock("convex/react", () => ({
  useConvex: () => ({ query: async () => [] }),
  useMutation: (mutation: unknown) => mutationMock(mutation),
  // No library has reported source status in these cases.
  useQueries: () => ({}),
  useQuery: (query: unknown) =>
    query === "publishRuntime"
      ? harness.publishRuntimeAnswer
      : query === "listCatalogOptions"
      ? [...TEST_AI_MODELS, "meta-llama/llama-4-maverick"].map((modelId, index) => ({
          _id: `display_model_${index}`,
          modelId,
          name: modelId,
          provider: modelId.split("/")[0],
          inputPricePerMillion: 1,
          outputPricePerMillion: 2,
        }))
      : undefined,
  useAction: (action: unknown) =>
    action === "check"
      ? harness.checkAction
      : action === "resolveLibraryCollections"
        ? resolveCollectionsMock
        : action === "readHomeQuestions"
          ? homeQuestionsMock
          : action === "listPublications"
            ? reviewedPublicationsMock
            : action === "addedPapers"
              ? async () => ({ papers: [], next: null, counts: { total: 0, live: 0, waiting: 0 }, settings: { enabled: true, downloadPdfs: true } })
              : mutationMock(action),
}));

vi.mock("@/lib/auth/use-auth-query", () => ({
  useProtectedStreamPaginatedQuery: () => ({ results: [], status: "Exhausted", isInitialLoading: false, loadMore: vi.fn() }),
  useProtectedQuery: (query: unknown, args: unknown) =>
    query === "manualDigestAvailable" ? {data: harness.manualDigestAvailable, isReady: harness.manualDigestAvailable !== undefined} : query === "getPublicationProviders" ? {data: undefined, isReady: false} : query === "getConnectionStatus"
      ? { data: { connected: false }, isReady: true }
      : query === "listZoteroGroups" || query === "listCollectionSources"
        ? { data: { page: [], isDone: true, continueCursor: "" }, isReady: true }
        : query === "countVersions"
        ? { data: 0, isReady: true }
        : query === "getAddressNotice" || query === "lastCheck"
        ? { data: null, isReady: true }
        : query === "waitingApplicationCounts"
        ? { data: { page: [], isDone: true, continueCursor: "" }, isReady: true }
        : query === "listCredentials"
          ? { data: { page: harness.storedCredentials, isDone: true, continueCursor: "" }, isReady: true }
          : query === "listTeam"
            ? {
                data: { organizationName: "Test Org", owners: [], editors: [], creators: [], invitations: [], organizations: [], availablePeople: [] },
                isReady: true,
              }
            : query === "listDomains"
              ? {
                  data: {
                    platformAddress: savedIdentity.baseUrl,
                    canonicalAddress: savedIdentity.baseUrl,
                    mainAddress: savedIdentity.baseUrl,
                    mainNeedsAttention: false,
                    live: true,
                    domains: [],
                  },
                  isReady: true,
                }
              : queryMock(query, args),
}));

// The Team section reads the workspace the page is in: the library's organization, whose other members view it.
vi.mock("@/components/workspaces/parts", async (original) => ({
  ...(await original<typeof import("@/components/workspaces/parts")>()),
  useCurrentWorkspace: () => ({ kind: "organization", name: "Test Org", members: 2 }),
}));

vi.mock("@/components/auth/auth-state-panel", () => ({
  AuthStatePanel: ({ variant }: { variant: string }) => <p>{variant}</p>,
}));

import { ConfigurationWorkspace } from "@/components/evidence-libraries/configuration/configuration-workspace";
import {
  AI_PROVIDER_CREDENTIAL_KEY,
} from "@/lib/evidence-libraries/configuration/ai";
import { TEST_AI_MODELS } from "@/lib/evidence-libraries/configuration/test-models";

export const savedIdentity = {
  name: "Saved Library",
  shortName: "saved-library",
  baseUrl: "https://saved-library.libraries.example.test",
  assets: {
    logoLight: "https://assets.example.test/logo-light.svg",
    favicon: "https://assets.example.test/favicon.svg",
  },
};
export const savedTheme = {
  layout: "small",
  defaultMode: "dark",
  colors: {
    accent: "#e68124",
    tertiary: "#2b4c7e",
    link: "#c2410c",
    backgroundDark: "#0f0f0f",
    backgroundLight: "#F4F2EE",
    cardDark: "#141414",
    cardLight: "#FFFFFF",
  },
  fonts: {
    heading: { source: "google", family: "Montserrat" },
    body: { source: "google", family: "Ubuntu" },
  },
};

export const savedRows = [
  { sectionKey: "identity", payload: savedIdentity },
  { sectionKey: "theme", payload: savedTheme },
  { sectionKey: "institutions", payload: [{ id: "inst_1", name: "EdTech Hub" }] },
  { sectionKey: "localization", payload: { locales: ["en-GB"], defaultLocale: "en-GB" } },
  { sectionKey: "navigation", payload: { links: [] } },
  { sectionKey: "features", payload: {} },
  { sectionKey: "footer", payload: {} },
  { sectionKey: "contact", payload: {} },
  { sectionKey: "email", payload: { takedownRecipient: "takedown@example.org" } },
  { sectionKey: "legal", payload: {} },
  { sectionKey: "notifications", payload: {} },
  { sectionKey: "collections", payload: [] },
  { sectionKey: "search", payload: {} },
  { sectionKey: "filters", payload: {} },
  { sectionKey: "topics", payload: {} },
  { sectionKey: "sources", payload: [] },
  { sectionKey: "content", payload: {} },
  { sectionKey: "citations", payload: {} },
  { sectionKey: "exports", payload: {} },
  { sectionKey: "analytics", payload: {} },
  { sectionKey: "ai", payload: {} },
  { sectionKey: "home", payload: {} },
];

export function draftResult(
  overrides: {
    operation?: unknown;
    state?: string;
    hasUnpublishedChanges?: boolean;
    sections?: { sectionKey: string; payload: unknown }[];
    editVersion?: number;
    role?: "owner" | "editor" | "creator" | "viewer";
    editable?: boolean;
  } = {},
) {
  return {
    data: {
      library: {
        _id: "library_123",
        name: "Saved Library",
        state: overrides.state ?? "active",
        organizationId: "organization_123",
      },
      draft: {
        _id: "draft_123",
        libraryId: "library_123",
        editVersion: overrides.editVersion ?? 4,
      },
      operation: overrides.operation ?? null,
      hasUnpublishedChanges: overrides.hasUnpublishedChanges ?? false,
      liveAddress: "https://saved-library.example.test",
      sections: overrides.sections ?? savedRows,
      role: overrides.role ?? "owner",
      editable: overrides.editable ?? true,
    },
    isReady: true,
  };
}

/**
 * The Versions section suspends until the update check answers. React retries
 * a suspended tree only inside an awaited act, so render and settle there.
 */
// A fresh element every time: React skips a re-render when it is given the
// exact element it already rendered.
export const workspaceTree = () => (
  <NuqsTestingAdapter>
    <TooltipProvider>
      <ConfigurationWorkspace libraryId="library_123" />
    </TooltipProvider>
  </NuqsTestingAdapter>
);

/** Renders the page and returns a way to make the page re-read the draft. */
export async function renderWorkspace() {
  let result: ReturnType<typeof render> | undefined;
  await act(async () => {
    result = render(workspaceTree());
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  return {
    unmount: () => result?.unmount(),
    // The Convex query is mocked, so a fresh read needs a render from the top.
    reread: async () => {
      await act(async () => {
        result?.rerender(workspaceTree());
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
    },
  };
}

export function card(key: string) {
  return within(document.getElementById(`sec-${key}`)!);
}

/** Look up a workspace action without computing the accessible name of every section button. */
export function headerButton(name: string | RegExp) {
  return within(document.querySelector<HTMLElement>("[data-sticky-page-header]")!).getByRole("button", { name });
}

export function confirmationButton(name: string) {
  return within(screen.getByRole("alertdialog")).getByRole("button", { name });
}

// Radix Select uses Pointer Events that JSDOM does not ship.
beforeAll(() => {
  for (const name of ["hasPointerCapture", "releasePointerCapture", "setPointerCapture"] as const) {
    if (!Element.prototype[name]) {
      Element.prototype[name] = (() => false) as never;
    }
  }
});

/**
 * Enters a value in one event. The page re-renders on every keystroke, so
 * typing a long value character by character costs seconds and proves
 * nothing these tests are about.
 */
export async function fillField(
  user: ReturnType<typeof userEvent.setup>,
  field: HTMLElement,
  value: string,
) {
  await user.click(field);
  await user.paste(value);
}

/** Resets every mock and returns the saves and activations the page sends. */
export function resetWorkspace() {
  const saved: unknown[] = [];
  const activated: unknown[] = [];
  harness.storedCredentials = [];
  harness.manualDigestAvailable = false;
  harness.publishRuntimeAnswer = undefined;
  harness.checkAction = () => checkMock();
  queryMock.mockReset();
  mutationMock.mockReset();
  pushMock.mockReset();
  toastMock.mockReset();
  toastMock.error.mockReset();
  toastMock.success.mockReset();
  queryMock.mockReturnValue(draftResult());
  mutationMock.mockImplementation((reference: unknown) => {
    if (reference === "saveDraftSections") {
      return async (input: unknown) => {
        saved.push(input);
        return { editVersion: 5 };
      };
    }
    if (reference === "activateConfiguration") {
      return async (input: unknown) => {
        activated.push(input);
        return { editVersion: 6, kind: "publish", revisionKey: "r2", status: "queued" };
      };
    }
    return async () => null;
  });
  return { saved, activated };
}

/** Every save is refused, with a pointer that belongs to the Identity card. */
export function refuseNextSave() {
  mutationMock.mockImplementation((reference: unknown) => {
    if (reference === "saveDraftSections") {
      return async () => {
        throw new ConvexError({
          code: "VALIDATION_ERROR",
          message: "/identity/name: This name is already taken.",
          pointer: "/identity/name",
        });
      };
    }
    return async () => null;
  });
  return Promise.resolve();
}

// Declared with vi.hoisted above, which cannot be exported where it is declared.
export {
  checkMock,
  homeQuestionsMock,
  mutationMock,
  pushMock,
  queryMock,
  resolveCollectionsMock,
  reviewedPublicationsMock,
  toastMock,
};
