/** @vitest-environment jsdom */
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { NuqsTestingAdapter, type UrlUpdateEvent } from "nuqs/adapters/testing";
import { SourcesField } from "@/components/evidence-libraries/configuration/sections/sources-field";
import type { TagRules } from "@/components/evidence-libraries/configuration/sections/tag-rules";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { Id } from "@/convex/_generated/dataModel";
import { type ZoteroSourceEntry, zoteroSourceEntry } from "@/convex/zotero/sourceEntry";
import type {
  EvidenceSourceEntry,
  OpenAlexSourceEntry,
} from "@/lib/evidence-libraries/configuration/sources";
import { collectionSourceEntry, OPENALEX_API_CREDENTIAL_KEY } from "@/lib/evidence-libraries/configuration/sources";

const mocks = vi.hoisted(() => ({
  listMyGroups: vi.fn(),
  connectGroup: vi.fn(),
  removeGroup: vi.fn(),
  disconnect: vi.fn(),
  startOAuth: vi.fn(),
  writeCredential: vi.fn(),
  removeOpenAlexKey: vi.fn(),
  requestSourceRun: vi.fn(),
  query: vi.fn(),
  myCollections: vi.fn(),
  connectCollection: vi.fn(),
  gradeSource: vi.fn(),
  trySourceSubject: vi.fn(),
}));
/** What the source status query answers: a report, null, or an Error. */
const statusReport = vi.hoisted(() => ({ current: null as unknown }));
/** What a source's grading request query answers. */
const screeningRequest = vi.hoisted(() => ({ current: null as unknown }));

vi.mock("server-only", () => ({}));
vi.mock("convex/react", () => ({
  useConvex: () => ({ query: mocks.myCollections }),
  useQueries: (queries: Record<string, unknown>) =>
    "report" in queries ? { report: statusReport.current } : "request" in queries ? { request: screeningRequest.current } : {},
  useAction: (ref: string) =>
    ({
      listMyZoteroGroups: mocks.listMyGroups,
      connectZoteroGroup: mocks.connectGroup,
      startOAuth: mocks.startOAuth,
      writeCredential: mocks.writeCredential,
      requestSourceRun: mocks.requestSourceRun,
      trySourceSubject: mocks.trySourceSubject,
    })[ref],
  useMutation: (ref: string) =>
    ({
      removeZoteroGroup: mocks.removeGroup,
      disconnect: mocks.disconnect,
      removeOpenAlexKey: mocks.removeOpenAlexKey,
      connectCollectionSource: mocks.connectCollection,
      gradeSource: mocks.gradeSource,
    })[ref],
}));
vi.mock("@/components/providers/convex-provider", () => ({
  useAuthReadiness: () => ({ canRunProtectedQueries: true, phase: "ready" }),
}));
vi.mock("@/lib/auth/use-auth-query", () => ({
  useProtectedQuery: (query: string) => mocks.query(query),
}));
vi.mock("@/convex/_generated/api", () => ({
  api: {
    evidenceLibraries: {
      credentials: { listCredentials: "listCredentials" },
      credentialActions: { writeCredential: "writeCredential" },
      openAlexSourceKey: { removeOpenAlexKey: "removeOpenAlexKey" },
      sourceStatus: { listForLibrary: "listForLibrary" },
      queries: { getDraft: "getDraft" },
      assistant: { screeningRequest: "screeningRequest", gradeSource: "gradeSource", trySourceSubject: "trySourceSubject" },
      collectionSources: {
        listCollectionSources: "listCollectionSources",
        connectCollectionSource: "connectCollectionSource",
      },
    },
    library: { collections: { listCollections: "listCollections" } },
    zotero: {
      actions: { startOAuth: "startOAuth" },
      mutations: { disconnect: "disconnect" },
      queries: { getConnectionStatus: "getConnectionStatus" },
      libraryGroups: {
        listZoteroGroups: "listZoteroGroups",
        removeZoteroGroup: "removeZoteroGroup",
      },
      libraryGroupActions: {
        listMyZoteroGroups: "listMyZoteroGroups",
        connectZoteroGroup: "connectZoteroGroup",
      },
      runtimeReadActions: { requestSourceRun: "requestSourceRun" },
    },
  },
}));
vi.mock("next-intl", () => ({
  useTranslations: (namespace: string) =>
    Object.assign(
      (key: string, values?: Record<string, unknown>) => `${namespace}.${key}${values ? ` ${JSON.stringify(values)}` : ""}`,
      // As next-intl's: whether a message exists. None does here, so OpenAlex terms read as written.
      { has: () => false },
    ),
  useFormatter: () => ({
    dateTime: (date: Date) => date.toISOString().slice(0, 10),
    number: (value: number) => String(value),
    relativeTime: (date: Date) => date.toISOString(),
  }),
  useLocale: () => "en-GB",
  useNow: () => new Date("2026-09-27T12:10:00.000Z"),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
// OpenAlex is not asked during tests; a search finds this many works.
vi.mock("@/lib/hooks/use-history-count", () => ({
  useOpenAlexQueryCounts: (queries: unknown[]) => queries.map(() => 1234),
}));

const newSearch: OpenAlexSourceEntry = {
  key: "openalex-new",
  provider: "openalex",
  enabled: true,
  writebackEnabled: false,
  settings: {
    name: "New search",
    searchUrl: "/results/search-2?q=schools",
    apiKeyMode: "platform",
    approvedQuery: {
      version: "query-v1",
      approvedAt: "2026-09-25T12:00:00.000Z",
      query: { search: "schools" },
    },
    downloadPdfs: false,
  },
};
// The search workspace itself is covered elsewhere; here it only hands back a search.
vi.mock(
  "@/components/evidence-libraries/configuration/sections/openalex-search-dialog",
  () => ({
    OpenAlexSearchDialog: ({
      onApprove,
    }: {
      onApprove: (source: OpenAlexSourceEntry) => void;
    }) => (
      <button type="button" onClick={() => onApprove(newSearch)}>
        approve search
      </button>
    ),
  }),
);

const libraryId = "library_1" as Id<"evidenceLibraries">;
const ns = "evidenceLibraryConfiguration.sources";
const rowAction = (action: string, name: string) =>
  `${ns}.sourceAction ${JSON.stringify({ action, name })}`;

const openAlexSource: OpenAlexSourceEntry = {
  key: "openalex-education",
  provider: "openalex",
  enabled: true,
  writebackEnabled: false,
  settings: {
    name: "Education evidence",
    searchUrl: "/results/search-1?q=education&yf=2020&yt=2026",
    apiKeyMode: "platform",
    approvedQuery: {
      version: "query-v1",
      approvedAt: "2026-09-24T12:00:00.000Z",
      query: { search: "education", filter: "publication_year:2020-2026" },
    },
    downloadPdfs: false,
  },
};

const group42 = {
  groupId: "42",
  name: "Climate evidence",
  isPublic: true,
  itemCount: 312,
  connectedByZoteroUsername: "owner",
  scopes: { read: true, write: true },
};
const group77 = {
  ...group42,
  groupId: "77",
  name: "Private notes",
  isPublic: false,
  scopes: { read: true, write: false },
};

function queries(input: {
  connected: boolean;
  groups?: unknown[];
  credentials?: unknown[];
  /** The library's latest source status report; null before its first. */
  report?: { observedAt: number; sources: unknown[] } | null | Error;
}) {
  statusReport.current = input.report ?? null;
  mocks.query.mockImplementation((query: string) => ({
    data:
      query === "getConnectionStatus"
        ? input.connected
          ? { connected: true, zoteroUserId: "1", username: "owner" }
          : { connected: false }
        : query === "listCredentials"
          ? { page: input.credentials ?? [], isDone: true, continueCursor: "" }
          : query === "getDraft"
            ? { liveAddress: "https://library.example.test", role: "owner", library: { name: "Library", state: "draft" } }
            : { page: input.groups ?? [], isDone: true, continueCursor: "" },
    isReady: true,
  }));
}

function Harness({
  initial = [],
  onChange = vi.fn(),
  aiReady = false,
  searchParams = "",
  onUrlUpdate,
}: {
  initial?: EvidenceSourceEntry[];
  onChange?: (value: EvidenceSourceEntry[]) => void;
  aiReady?: boolean;
  searchParams?: string;
  onUrlUpdate?: (event: UrlUpdateEvent) => void;
}) {
  const [value, setValue] = useState(initial);
  const [tags, setTags] = useState<TagRules>({});
  return (
    <NuqsTestingAdapter searchParams={searchParams} onUrlUpdate={onUrlUpdate}>
      <TooltipProvider>
        <SourcesField
          libraryId={libraryId}
          value={value}
          onChange={(next) => {
            setValue(next);
            onChange(next);
          }}
          tags={tags}
          onTagsChange={setTags}
          aiReady={aiReady}
        />
      </TooltipProvider>
    </NuqsTestingAdapter>
  );
}

async function openAddMenu() {
  await userEvent.click(screen.getByRole("button", { name: `${ns}.addSource` }));
}

function zoteroGroups(count: number, capped = false) {
  return {
    connected: true,
    username: "owner",
    zoteroUserId: "1",
    capped,
    groups: Array.from({ length: count }, (_, index) => ({
      id: String(index),
      name: `Group ${index}`,
      isPublic: true,
      itemCount: index,
    })),
  };
}

async function openGroupPicker() {
  await openAddMenu();
  await userEvent.click(
    await screen.findByRole("menuitem", { name: new RegExp(`^${ns}.zoteroGroup`) }),
  );
  return screen.findByRole("table", { name: `${ns}.picker.title` });
}

describe("<SourcesField>", () => {
  beforeEach(() => {
    for (const mock of Object.values(mocks)) mock.mockReset();
    vi.stubEnv("NEXT_PUBLIC_CONVEX_SITE_URL", "https://lane.convex.site");
  });

  it("shows Zotero and OpenAlex in one source list without a total", () => {
    queries({ connected: true, groups: [group42] });
    render(<Harness initial={[zoteroSourceEntry("42"), openAlexSource]} />);
    expect(screen.getByRole("list", { name: `${ns}.listLabel` })).toBeInTheDocument();
    expect(screen.getByText("Climate evidence")).toBeInTheDocument();
    expect(screen.getByText("Education evidence")).toBeInTheDocument();
    expect(screen.getByText("education")).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "common.filters" })).toHaveTextContent(
      "2020 - 2026",
    );
    expect(screen.queryByText(/2 sources/i)).not.toBeInTheDocument();
  });

  it("shows a search's result count and switches each source's PDFs from its row", async () => {
    queries({ connected: true, groups: [group42] });
    const onChange = vi.fn();
    render(<Harness initial={[zoteroSourceEntry("42"), openAlexSource]} onChange={onChange} />);
    expect(screen.getByText("1,234")).toBeInTheDocument();
    const [zoteroPdfs, openAlexPdfs] = screen.getAllByRole("switch", { name: `${ns}.pdfs` });
    expect(zoteroPdfs).toBeChecked();
    expect(openAlexPdfs).not.toBeChecked();

    await userEvent.click(zoteroPdfs!);
    expect(onChange).toHaveBeenLastCalledWith([
      { ...zoteroSourceEntry("42"), settings: { ...zoteroSourceEntry("42").settings, downloadPdfs: false } },
      openAlexSource,
    ]);
    await userEvent.click(openAlexPdfs!);
    expect(onChange).toHaveBeenLastCalledWith([
      { ...zoteroSourceEntry("42"), settings: { ...zoteroSourceEntry("42").settings, downloadPdfs: false } },
      { ...openAlexSource, settings: { ...openAlexSource.settings, downloadPdfs: true } },
    ]);
  });

  it("pauses an approved OpenAlex source in the saved draft", async () => {
    queries({ connected: true });
    const onChange = vi.fn();
    render(<Harness initial={[openAlexSource]} onChange={onChange} />);
    await userEvent.click(
      screen.getByRole("button", {
        name: rowAction(`${ns}.pause`, "Education evidence"),
      }),
    );
    expect(onChange).toHaveBeenLastCalledWith([{ ...openAlexSource, enabled: false }]);
    expect(screen.getByText(`${ns}.health.paused`)).toBeInTheDocument();
  });

  it("offers both source types from one Add source menu", async () => {
    queries({ connected: true });
    render(<Harness />);
    await openAddMenu();
    expect(
      screen.getByRole("menuitem", { name: new RegExp(`^${ns}.zoteroGroup`) }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("menuitem", { name: new RegExp(`^${ns}.openAlexSearch`) }),
    ).toBeInTheDocument();
  });

  it("keeps provider connections separate at the bottom", async () => {
    queries({ connected: true });
    render(<Harness />);
    await userEvent.click(screen.getByRole("button", { name: `${ns}.connections` }));
    expect(
      screen.getByRole("dialog", { name: `${ns}.connectionsTitle` }),
    ).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Zotero/ })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /OpenAlex/ })).toBeInTheDocument();
  });

  it("keeps a saved API key when switching a source to OpenScholar access", async () => {
    queries({
      connected: true,
      credentials: [{ credentialKey: OPENALEX_API_CREDENTIAL_KEY, maskedHint: "••••abcd" }],
    });
    render(
      <Harness
        initial={[
          { ...openAlexSource, settings: { ...openAlexSource.settings, apiKeyMode: "custom" } },
        ]}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: `${ns}.connections` }));
    await userEvent.click(screen.getByRole("tab", { name: /OpenAlex/ }));
    await userEvent.click(screen.getByRole("tab", { name: /Openscholar/ }));
    expect(mocks.removeOpenAlexKey).not.toHaveBeenCalled();
  });

  it("adds a new search with OpenScholar access when the own-key tab was only opened", async () => {
    queries({ connected: true });
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    await userEvent.click(screen.getByRole("button", { name: `${ns}.connections` }));
    await userEvent.click(screen.getByRole("tab", { name: /OpenAlex/ }));
    await userEvent.click(screen.getByRole("tab", { name: new RegExp(`${ns}.openAlex.ownKey`) }));
    await userEvent.keyboard("{Escape}");
    await openAddMenu();
    await userEvent.click(
      screen.getByRole("menuitem", { name: new RegExp(`^${ns}.openAlexSearch`) }),
    );
    await userEvent.click(await screen.findByRole("button", { name: "approve search" }));
    expect(onChange).toHaveBeenLastCalledWith([newSearch]);
  });

  it("offers the Zotero sign-in from the Add source menu when the admin has no connection", async () => {
    queries({ connected: false });
    mocks.startOAuth.mockResolvedValue({ authorizeUrl: "https://www.zotero.org/oauth/authorize?x" });
    render(<Harness />);
    await openAddMenu();
    const zotero = screen.getByRole("menuitem", { name: new RegExp(`^${ns}.zoteroGroup`) });
    expect(zotero).toHaveTextContent(`${ns}.zoteroConnectFirst`);
    await userEvent.click(zotero);
    const dialog = await screen.findByRole("dialog", { name: `${ns}.connectionsTitle` });
    expect(within(dialog).getByText(`${ns}.notConnected`)).toBeInTheDocument();
    expect(screen.queryByRole("table", { name: `${ns}.picker.title` })).not.toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole("button", { name: `${ns}.connect` }));
    await waitFor(() => expect(mocks.startOAuth).toHaveBeenCalled());
    expect(mocks.startOAuth.mock.calls[0][0]).toEqual({
      callbackUrl: "https://lane.convex.site/api/zotero/callback",
      returnTo: expect.stringMatching(/^\//),
    });
  });

  it("comes back from a Zotero sign-in that didn't finish with the connections open and the reason, which closing them clears", async () => {
    queries({ connected: false });
    const onUrlUpdate = vi.fn<(event: UrlUpdateEvent) => void>();
    render(<Harness searchParams="?section=sources&zotero_error=failed" onUrlUpdate={onUrlUpdate} />);
    const dialog = screen.getByRole("dialog", { name: `${ns}.connectionsTitle` });
    expect(within(dialog).getByText("common.zoteroSignInFailed")).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(onUrlUpdate).toHaveBeenCalled());
    expect(onUrlUpdate.mock.lastCall![0].queryString).toBe("?section=sources");
  });

  it("ticks several groups in the picker and connects each one into the section", async () => {
    queries({ connected: true });
    mocks.listMyGroups.mockResolvedValue({
      connected: true,
      username: "owner",
      zoteroUserId: "1",
      capped: false,
      groups: [
        { id: "42", name: "Climate evidence", isPublic: true, itemCount: 312 },
        { id: "77", name: "Private notes", isPublic: false, itemCount: 5 },
        { id: "99", name: "Old group", isPublic: true, itemCount: 1 },
      ],
    });
    mocks.connectGroup.mockImplementation(async ({ groupId }: { groupId: string }) => ({ groupId, name: groupId }));
    const onChange = vi.fn();
    render(<Harness initial={[zoteroSourceEntry("99")]} onChange={onChange} />);

    const table = await openGroupPicker();
    expect(await within(table).findByRole("checkbox", { name: "Old group" })).toBeDisabled();
    expect(within(table).getByText(`${ns}.picker.added`)).toBeInTheDocument();
    await userEvent.click(within(table).getByRole("checkbox", { name: "Climate evidence" }));
    await userEvent.click(within(table).getByRole("checkbox", { name: "Private notes" }));
    await userEvent.click(screen.getByRole("button", { name: `${ns}.picker.addPicked {"count":2}` }));
    await waitFor(() => expect(mocks.connectGroup).toHaveBeenCalledTimes(2));
    expect(mocks.connectGroup).toHaveBeenCalledWith({ libraryId, groupId: "42" });
    expect(mocks.connectGroup).toHaveBeenCalledWith({ libraryId, groupId: "77" });
    await waitFor(() =>
      expect(onChange).toHaveBeenLastCalledWith([zoteroSourceEntry("99"), zoteroSourceEntry("42"), zoteroSourceEntry("77")]),
    );
  });

  it("adds the owner's collections only once each is connected, with the library's OpenAlex access", async () => {
    queries({ connected: false });
    mocks.myCollections.mockResolvedValue({
      page: [
        { _id: "c1", name: "Early grade reading", itemCount: 3, containsItem: false },
        { _id: "c2", name: "Refused", itemCount: 2, containsItem: false },
      ],
      isDone: true,
      continueCursor: "",
    });
    mocks.connectCollection.mockImplementation(async ({ collectionId }: { collectionId: string }) => {
      if (collectionId === "c2") throw new Error("Only the collection's owner can add it to a library");
      return { collectionId, name: "Early grade reading", itemCount: 3 };
    });
    const onChange = vi.fn();
    render(<Harness initial={[]} onChange={onChange} />);

    await openAddMenu();
    await userEvent.click(await screen.findByRole("menuitem", { name: new RegExp(`^${ns}.openScholarCollection`) }));
    const table = await screen.findByRole("table", { name: `${ns}.collectionPicker.title` });
    await userEvent.click(await within(table).findByRole("checkbox", { name: "Early grade reading" }));
    await userEvent.click(within(table).getByRole("checkbox", { name: "Refused" }));
    await userEvent.click(screen.getByRole("button", { name: `${ns}.collectionPicker.addPicked {"count":2}` }));

    await waitFor(() => expect(mocks.connectCollection).toHaveBeenCalledTimes(2));
    expect(onChange).toHaveBeenLastCalledWith([
      collectionSourceEntry({ collectionId: "c1", name: "Early grade reading" }, "platform"),
    ]);
  });

  it("pages the groups fifty at a time, searches them, and warns only at Zotero's ceiling", async () => {
    queries({ connected: true });
    mocks.listMyGroups.mockResolvedValue(zoteroGroups(120, true));
    render(<Harness />);
    const table = await openGroupPicker();
    expect(await within(table).findByText("Group 0")).toBeInTheDocument();
    expect(within(table).queryByText("Group 60")).not.toBeInTheDocument();
    expect(screen.getByText(`${ns}.picker.capped`)).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "evidenceLibraryConfiguration.picker.loadMore" }));
    expect(await within(table).findByText("Group 60")).toBeInTheDocument();

    await userEvent.type(screen.getByRole("textbox", { name: `${ns}.picker.search` }), "Group 119");
    // "Group 11" also finds Group 119. Wait for the result of the last keystroke.
    await waitFor(() => {
      expect(within(table).getByText("Group 119")).toBeInTheDocument();
      expect(within(table).queryByText("Group 11")).not.toBeInTheDocument();
      expect(within(table).queryByText("Group 0")).not.toBeInTheDocument();
    });
    // Zotero was asked once, not per page or per keystroke.
    expect(mocks.listMyGroups).toHaveBeenCalledTimes(1);
  });

  it.each(["success", "failure"])("ignores a late %s from a closed picker while paging through Zotero groups", async (result) => {
    queries({ connected: true });
    const account = zoteroGroups(51);
    const first = Promise.withResolvers<typeof account>();
    mocks.listMyGroups.mockReturnValueOnce(first.promise).mockResolvedValue(account);
    render(<Harness />);
    await openGroupPicker();
    await userEvent.keyboard("{Escape}");
    const table = await openGroupPicker();
    expect(await within(table).findByText("Group 0")).toBeInTheDocument();

    await act(async () => {
      if (result === "failure") first.reject(new Error("zotero is down"));
      else first.resolve(zoteroGroups(1, true));
    });
    expect(screen.queryByText(`${ns}.picker.capped`)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "evidenceLibraryConfiguration.picker.loadMore" }));
    expect(await within(table).findByText("Group 50")).toBeInTheDocument();
    expect(mocks.listMyGroups).toHaveBeenCalledTimes(2);
  });

  it("asks Zotero again when the first read failed", async () => {
    queries({ connected: true });
    mocks.listMyGroups
      .mockRejectedValueOnce(new Error("zotero is down"))
      .mockResolvedValue({
        connected: true,
        username: "owner",
        zoteroUserId: "1",
        capped: false,
        groups: [{ id: "42", name: "Climate evidence", isPublic: true, itemCount: 312 }],
      });
    render(<Harness />);
    await openGroupPicker();
    expect(await screen.findByRole("alert")).toHaveTextContent(`${ns}.picker.failed`);
    await userEvent.click(
      screen.getByRole("button", { name: "evidenceLibraryConfiguration.picker.tryAgain" }),
    );
    expect(await screen.findByText("Climate evidence")).toBeInTheDocument();
    expect(mocks.listMyGroups).toHaveBeenCalledTimes(2);
  });

  it("keeps the groups it could not connect ticked", async () => {
    queries({ connected: true });
    mocks.listMyGroups.mockResolvedValue({
      connected: true,
      username: "owner",
      zoteroUserId: "1",
      capped: false,
      groups: [
        { id: "42", name: "Climate evidence", isPublic: true, itemCount: 312 },
        { id: "77", name: "Private notes", isPublic: false, itemCount: 5 },
      ],
    });
    mocks.connectGroup.mockImplementation(async ({ groupId }: { groupId: string }) => {
      if (groupId === "77") throw new Error("no access");
      return { groupId, name: groupId };
    });
    render(<Harness />);
    const table = await openGroupPicker();
    await userEvent.click(await within(table).findByRole("checkbox", { name: "Climate evidence" }));
    await userEvent.click(within(table).getByRole("checkbox", { name: "Private notes" }));
    await userEvent.click(screen.getByRole("button", { name: `${ns}.picker.addPicked {"count":2}` }));
    expect(
      await screen.findByText('evidenceLibraryConfiguration.picker.pickedCount {"count":1}'),
    ).toBeInTheDocument();
    expect(within(table).getByRole("checkbox", { name: "Private notes" })).toBeChecked();
  });

  it("adds a public group from a pasted link and rejects other text", async () => {
    queries({ connected: true });
    mocks.listMyGroups.mockResolvedValue({ connected: true, username: "owner", zoteroUserId: "1", capped: false, groups: [] });
    mocks.connectGroup.mockResolvedValue({ groupId: "2405685", name: "Open evidence" });
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    await openGroupPicker();
    const link = screen.getByRole("textbox", { name: `${ns}.pasteLink` });
    await userEvent.type(link, "not a link{enter}");
    expect(screen.getByText(`${ns}.pasteInvalid`)).toBeInTheDocument();
    expect(mocks.connectGroup).not.toHaveBeenCalled();
    await userEvent.clear(link);
    await userEvent.type(link, "https://www.zotero.org/groups/2405685/open_evidence{enter}");
    await waitFor(() => expect(mocks.connectGroup).toHaveBeenCalledWith({ libraryId, groupId: "2405685" }));
    await waitFor(() => expect(onChange).toHaveBeenLastCalledWith([zoteroSourceEntry("2405685")]));
  });

  it("shows each group's facts, pauses it, and keeps write back off when the key cannot write", async () => {
    queries({ connected: true, groups: [group42, group77] });
    const onChange = vi.fn();
    render(<Harness initial={[zoteroSourceEntry("42"), zoteroSourceEntry("77")]} onChange={onChange} />);
    const row42 = document.querySelector<HTMLElement>('[data-group-id="42"]')!;
    const row77 = document.querySelector<HTMLElement>('[data-group-id="77"]')!;
    expect(row42).toHaveAttribute("data-health", "connected");
    expect(within(row42).getByText("312")).toBeInTheDocument();
    expect(within(row42).getByText(`${ns}.public`)).toBeInTheDocument();
    expect(within(row77).getByRole("switch", { name: `${ns}.writeback` })).toBeDisabled();
    expect(within(row77).getByRole("button", { name: `${ns}.reconnect` })).toBeInTheDocument();
    expect(within(row42).queryByRole("button", { name: `${ns}.reconnect` })).not.toBeInTheDocument();

    await userEvent.click(within(row42).getByRole("switch", { name: `${ns}.writeback` }));
    expect(onChange).toHaveBeenLastCalledWith([{ ...zoteroSourceEntry("42"), writebackEnabled: true }, zoteroSourceEntry("77")]);
    await userEvent.click(
      within(row42).getByRole("button", { name: rowAction(`${ns}.pause`, "Climate evidence") }),
    );
    expect(onChange).toHaveBeenLastCalledWith([
      { ...zoteroSourceEntry("42"), writebackEnabled: true, enabled: false },
      zoteroSourceEntry("77"),
    ]);
    expect(document.querySelector('[data-group-id="42"]')).toHaveAttribute("data-health", "paused");
  });

  it("removes a group only after the owner confirms", async () => {
    queries({ connected: true, groups: [group42] });
    mocks.removeGroup.mockResolvedValue(null);
    const onChange = vi.fn();
    render(<Harness initial={[zoteroSourceEntry("42")]} onChange={onChange} />);
    await userEvent.click(
      screen.getByRole("button", { name: rowAction("common.remove", "Climate evidence") }),
    );
    expect(await screen.findByRole("alertdialog")).toBeInTheDocument();
    expect(mocks.removeGroup).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: `${ns}.removeConfirm` }));
    await waitFor(() => expect(mocks.removeGroup).toHaveBeenCalledWith({ libraryId, groupId: "42" }));
    await waitFor(() => expect(onChange).toHaveBeenLastCalledWith([]));
  });

  it("saves which PDFs a Zotero group publishes, and its own publish tags, on that group", async () => {
    queries({ connected: true, groups: [group42] });
    const onChange = vi.fn();
    render(<Harness initial={[zoteroSourceEntry("42")]} onChange={onChange} />);
    const saved = () => (onChange.mock.lastCall![0] as ZoteroSourceEntry[])[0]!.settings;

    await userEvent.click(screen.getByRole("radio", { name: new RegExp(`${ns}.pdfPublishing.every`) }));
    expect(saved()).toEqual({ downloadPdfs: true, pdfPublishing: { mode: "every", tags: ["_publish", "publishPDF"] } });

    for (const chip of ["_publish", "publishPDF"])
      await userEvent.click(screen.getByRole("button", { name: `evidenceLibraryConfiguration.fields.removeChip {"value":"${chip}"}` }));
    // Every PDF publishes without a tag, so the group may keep none.
    expect(saved().pdfPublishing).toEqual({ mode: "every", tags: [] });
    expect(screen.queryByText(`${ns}.tagRules.issues.publishEmpty`)).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("radio", { name: new RegExp(`${ns}.pdfPublishing.tagged`) }));
    expect(screen.getByText(`${ns}.tagRules.issues.publishEmpty`)).toBeInTheDocument();
    await userEvent.type(screen.getByRole("textbox", { name: `${ns}.pdfPublishing.tags` }), "approved{enter}");
    expect(saved()).toEqual({ downloadPdfs: true, pdfPublishing: { mode: "tagged", tags: ["approved"] } });
  });

  it("keeps the publish tags out of Connections' tag rules", async () => {
    queries({ connected: true });
    render(<Harness />);
    await userEvent.click(screen.getByRole("button", { name: `${ns}.connections` }));
    await userEvent.click(screen.getByRole("button", { name: `${ns}.tagRulesHeading` }));
    expect(screen.getByRole("textbox", { name: `${ns}.tagRules.hidden.label` })).toBeInTheDocument();
    expect(screen.queryByText("_publish")).not.toBeInTheDocument();
  });
});

describe("SourcesField import status", () => {
  const failedZotero = {
    key: "zotero-42",
    provider: "zotero",
    state: "failed",
    failure: { code: "access_denied", details: "ZoteroApiError: 403", at: "2026-09-27T12:04:00.000Z" },
    searchable: 300,
    searchFailed: 0,
    changed: 14,
    lastSuccessAt: "2026-09-26T18:20:00.000Z",
    issues: {},
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requestSourceRun.mockResolvedValue({});
  });

  it("shows a failed import with its reason and asks the library to retry that source", async () => {
    queries({ connected: true, groups: [group42], report: { observedAt: 1, sources: [failedZotero] } });
    render(<Harness initial={[zoteroSourceEntry("42")]} />);

    const band = screen.getByRole("region", { name: `${ns}.status.label` });
    expect(within(band).getByText(`${ns}.status.failure.access_denied ${JSON.stringify({ provider: "Zotero" })}`)).toBeTruthy();
    // The row's chip and the band's announcement both name the state.
    expect(screen.getAllByText(`${ns}.status.chip.failed`)).toHaveLength(2);

    await userEvent.click(within(band).getByRole("button", { name: `${ns}.status.retry` }));
    expect(mocks.requestSourceRun).toHaveBeenCalledWith({ libraryId, sourceKey: "zotero-42" });
  });

  it("keeps the plain rows for a library that has not reported yet", () => {
    queries({ connected: true, groups: [group42], report: null });
    render(<Harness initial={[zoteroSourceEntry("42")]} />);

    expect(screen.queryByRole("region", { name: `${ns}.status.label` })).toBeNull();
    expect(screen.getByText(`${ns}.health.connected`)).toBeTruthy();
  });

  it("keeps the configuration usable when the status cannot be read", () => {
    queries({ connected: true, groups: [group42], report: new Error("Could not find public function") });
    render(<Harness initial={[zoteroSourceEntry("42")]} />);

    expect(screen.queryByRole("region", { name: `${ns}.status.label` })).toBeNull();
    expect(screen.getByText(`${ns}.health.connected`)).toBeTruthy();
  });

  it("stops showing progress for an import the library stopped reporting", () => {
    const importing = {
      ...failedZotero,
      state: "running",
      phase: "import",
      done: 120,
      total: 300,
      startedAt: "2026-09-27T11:50:00.000Z",
      minutesLeft: 2,
    };
    // The page's clock reads 12:10; the last report came at 12:00.
    queries({ connected: true, groups: [group42], report: { observedAt: Date.parse("2026-09-27T12:00:00.000Z"), sources: [importing] } });
    render(<Harness initial={[zoteroSourceEntry("42")]} />);

    expect(screen.queryByRole("region", { name: `${ns}.status.label` })).toBeNull();
    expect(screen.getByText(`${ns}.health.connected`)).toBeTruthy();
  });

  it("says a source added in the draft imports after activation", () => {
    queries({ connected: true, groups: [group42], report: { observedAt: 1, sources: [failedZotero] } });
    render(<Harness initial={[zoteroSourceEntry("42"), openAlexSource]} />);

    const bands = screen.getAllByRole("region", { name: `${ns}.status.label` });
    expect(within(bands[1]!).getByText(`${ns}.status.afterActivate`)).toBeTruthy();
  });
});

describe("<SourcesField> screening", () => {
  const sn = `${ns}.screening`;
  const screened: OpenAlexSourceEntry = { ...openAlexSource, screening: { enabled: true, subject: "Climate adaptation", keptOut: ["not-about"] } };
  const report = (screening: Record<string, unknown>) => ({
    observedAt: Date.parse("2026-09-27T12:09:00.000Z"),
    sources: [{
      key: screened.key, provider: "openalex", state: "succeeded", searchable: 45, searchFailed: 0, changed: null,
      lastSuccessAt: "2026-09-27T12:00:00.000Z", issues: {}, pdfs: null,
      screening: {
        grades: { about: 30, touches: 10, passing: 5, notAbout: 5 }, ungraded: 0, grading: null, subject: "Climate adaptation",
        examples: { about: "Drought-tolerant maize in Malawi", touches: null, passing: null, notAbout: "Corporate bond spreads" }, reading: null,
        ...screening,
      },
    }],
  });

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.gradeSource.mockResolvedValue(null);
    screeningRequest.current = null;
  });

  it("asks for grading only when the subject changed or records wait for a grade, with the subject in the draft", async () => {
    queries({ connected: false, report: report({}) });
    render(<Harness initial={[screened]} aiReady />);
    const band = screen.getByRole("region", { name: `${sn}.label` });
    expect(within(band).getByText("Drought-tolerant maize in Malawi")).toBeTruthy();
    expect(within(band).queryByRole("button", { name: `${sn}.gradeAgain` })).toBeNull();
    expect(within(band).queryByRole("button", { name: `${sn}.gradeThem` })).toBeNull();

    const subject = within(band).getByRole("textbox", { name: `${sn}.subjectLabel` });
    await userEvent.clear(subject);
    await userEvent.type(subject, "Urban housing policy");
    expect(within(band).getByRole("button", { name: `${sn}.tryOnSample` })).toBeTruthy();
    await userEvent.click(within(band).getByRole("button", { name: `${sn}.gradeAgain` }));
    expect(mocks.gradeSource).toHaveBeenCalledWith(expect.objectContaining({ libraryId, sourceKey: screened.key, subject: "Urban housing policy" }));
  });

  it("offers to grade the records not graded yet against an unchanged subject", () => {
    queries({ connected: false, report: report({ ungraded: 37 }) });
    render(<Harness initial={[screened]} aiReady />);
    const band = screen.getByRole("region", { name: `${sn}.label` });
    expect(within(band).getByRole("button", { name: `${sn}.gradeThem` })).toBeTruthy();
    expect(within(band).queryByRole("button", { name: `${sn}.tryOnSample` })).toBeNull();
  });

  it("keeps a grade in or out through the draft", async () => {
    queries({ connected: false, report: report({}) });
    const onChange = vi.fn();
    render(<Harness initial={[screened]} onChange={onChange} aiReady />);
    await userEvent.click(screen.getByRole("switch", { name: `${sn}.keep ${JSON.stringify({ grade: `${sn}.grades.notAbout` })}` }));
    expect(onChange).toHaveBeenLastCalledWith([expect.objectContaining({ key: screened.key, screening: expect.objectContaining({ keptOut: [] }) })]);
  });

  it("can't be turned on without AI answers and an OpenRouter key", () => {
    queries({ connected: false, report: report({}) });
    render(<Harness initial={[screened]} />);
    expect(screen.queryByRole("region", { name: `${sn}.label` })).toBeNull();
    expect(screen.getByRole("switch", { name: `${sn}.label` }).hasAttribute("disabled")).toBe(true);
  });

  it("waits on a request for the subject in the draft, and offers grading again once the subject is edited past it", async () => {
    queries({ connected: false, report: report({}) });
    screeningRequest.current = { subject: "Urban housing policy", sent: false, error: null };
    render(<Harness initial={[{ ...screened, screening: { ...screened.screening!, subject: "Urban housing policy" } }]} aiReady />);
    const band = screen.getByRole("region", { name: `${sn}.label` });
    expect(within(band).getByText(`${sn}.startsOnActivate`)).toBeTruthy();
    expect(within(band).queryByRole("button", { name: `${sn}.gradeAgain` })).toBeNull();

    const subject = within(band).getByRole("textbox", { name: `${sn}.subjectLabel` });
    await userEvent.clear(subject);
    await userEvent.type(subject, "Coastal fisheries");
    expect(within(band).getByRole("button", { name: `${sn}.gradeAgain` })).toBeTruthy();
    expect(within(band).queryByText(`${sn}.startsOnActivate`)).toBeNull();
  });
});
