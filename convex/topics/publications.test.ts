/// <reference types="vite/client" />
import {convexTest} from "convex-test";
import {afterEach, expect, it, vi} from "vitest";
import schema from "../schema";
import {api, internal} from "../_generated/api";
import {seedTopicLibrary} from "../../tests/helpers/topic-library-fixture";
import {digestOpaqueToken} from "../lib/opaqueTokenDigest";
import {MAX_LOCATIONS_READ_PER_GROUP} from "../lib/queryBounds";
import {insertMany, text} from "../lib/maxSize.test-support";
import {publicationGroupKey} from "../../lib/topics/identity";
import type {TopicAssociationRequest} from "../../lib/topics/contract";
import {readTopicPublications} from "../../app/actions/topic-publications";
import {copyKeysOf, readCommunityCopies} from "../../lib/papers/paper-page-data";
const {fetchQueryMock} = vi.hoisted(() => ({fetchQueryMock: vi.fn()}));
vi.mock("convex/nextjs", () => ({fetchQuery: fetchQueryMock}));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({unstable_cache: (fn: (...args: unknown[]) => unknown) => fn}));
import {CATALOG_REVISION} from "../../lib/topics/catalog";
const modules = import.meta.glob("/convex/**/*.ts");
const credential = `els_${"a".repeat(43)}`;
const topicId = "T12260";
afterEach(() => {vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.clearAllMocks();});
async function fixture() {
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://openscholar.example.test");
  const t = convexTest(schema, modules);
  const digest = await digestOpaqueToken(credential);
  const a = await t.run(ctx => seedTopicLibrary(ctx, "first", digest, "https://first.example.test"));
  const b = await t.run(ctx => seedTopicLibrary(ctx, "second", "second-credential", "https://second.example.test"));
  await t.run(async ctx => {
    await ctx.db.insert("topicCatalog", {id: topicId, name: "Educational research", parent: "subfields/3304", level: "topic", path: ["Social Sciences", "Education", "Education", "Educational research"], ancestors: ["domains/2", "fields/33", "subfields/3304"], childCount: 0, revision: CATALOG_REVISION, searchText: "Educational research", domainId: "domains/2", fieldId: "fields/33", subfieldId: "subfields/3304"});
    await ctx.db.insert("topicCatalogState", {revision: CATALOG_REVISION, complete: true});
  });
  const request = (libraryId = a.libraryId, extra: Partial<TopicAssociationRequest> = {}): TopicAssociationRequest => ({contractVersion: 1, libraryId, itemKey: "ABCD1234", generation: 1, publishedRevision: 1, idempotencyKey: "first", state: "published", topicIds: [topicId], doi: "https://doi.org/10.1234/ABC", openalexId: "W1234", metadata: {title: "Learning", date: "2026", itemType: "journalArticle", creators: ["A Researcher"], abstract: null}, ...extra});
  const send = (input: TopicAssociationRequest, credentialDigest = digest) => t.mutation(internal.topics.publications.replaceFromLibrary, {body: JSON.stringify(input), credentialDigest});
  return {t, a, b, digest, request, send};
}
it("authenticates HTTP delivery, preserves receipts, and rejects stale replay after a tombstone", async () => {
  const {t, a, b, request, send} = await fixture();
  const http = (body: unknown, token = credential) => t.fetch("/api/v1/evidence-libraries/topic-associations", {method: "POST", headers: {Authorization: `Bearer ${token}`}, body: JSON.stringify(body)});
  expect((await http(request(), `els_${"x".repeat(43)}`)).status).toBe(401);
  expect((await http(request(b.libraryId))).status).toBe(403);
  expect((await http({...request(), topicIds: ["fields/33"]})).status).toBe(400);
  expect((await http(request())).status).toBe(200);
  await expect(send(request())).resolves.toMatchObject({status: "applied", generation: 1});
  await expect(send(request(a.libraryId, {metadata: {...request().metadata!, title: "Changed"}}))).rejects.toThrow("Idempotency");
  await send(request(a.libraryId, {generation: 3, idempotencyKey: "remove", state: "unpublished", topicIds: [], metadata: null}));
  await expect(send(request(a.libraryId, {generation: 2, idempotencyKey: "late"}))).resolves.toMatchObject({status: "superseded"});
  await expect(send(request())).resolves.toMatchObject({status: "applied", generation: 1});
  expect((await t.query(api.topics.publications.listGroups, {topicId, paginationOpts: {cursor: null, numItems: 10}})).page).toEqual([]);
  expect(await t.run(ctx => ctx.db.query("topicLocations").first())).toMatchObject({generation: 3, state: "unpublished"});
});
it("saves a batch in one call, answering a refused record alone while the others save", async () => {
  const {t, a, b, request} = await fixture();
  const http = (body: unknown) => t.fetch("/api/v1/evidence-libraries/topic-associations/batch", {method: "POST", headers: {Authorization: `Bearer ${credential}`}, body: JSON.stringify(body)});
  const batch = (deliveries: TopicAssociationRequest[]) => ({contractVersion: 1, libraryId: a.libraryId, deliveries});
  const good = request();
  const refused = request(a.libraryId, {itemKey: "WXYZ9876", idempotencyKey: "second", topicIds: ["T99999"]});
  expect((await http(batch([good, request(b.libraryId, {itemKey: "OTHER123"})]))).status).toBe(400);
  // Each record with an OpenAlex work regroups that work's copies, a paged read each.
  const another = request(a.libraryId, {itemKey: "EFGH5678", idempotencyKey: "third", openalexId: "W5678", doi: "https://doi.org/10.1234/DEF"});
  const crowded = Array.from({length: 50}, (_, index) => request(a.libraryId, {itemKey: `CROWD${String(index).padStart(3, "0")}`, idempotencyKey: `crowd-${index}`, topicIds: [topicId, topicId, topicId, topicId, topicId, topicId]}));
  expect((await http(batch(crowded))).status).toBe(400);
  const response = await http(batch([good, refused, another]));
  expect(response.status).toBe(200);
  expect((await response.json()).receipts).toEqual([
    {contractVersion: 1, idempotencyKey: "first", generation: 1, status: "applied"},
    {idempotencyKey: "second", generation: 1, error: {code: "NOT_FOUND"}},
    {contractVersion: 1, idempotencyKey: "third", generation: 1, status: "applied"},
  ]);
  expect((await t.run(ctx => ctx.db.query("topicLocations").collect())).map(row => row.itemKey).sort()).toEqual(["ABCD1234", "EFGH5678"]);
});
it("saves a batch at full weight, and again as a re-send, within one transaction's limits", async () => {
  const {t, a, request} = await fixture();
  const topics = ["T20001", "T20002", "T20003", "T20004", "T20005"];
  await t.run(async ctx => {
    for (const id of topics) await ctx.db.insert("topicCatalog", {id, name: id, parent: "subfields/3304", level: "topic", path: ["Social Sciences", "Education", "Education", id], ancestors: ["domains/2", "fields/33", "subfields/3304"], childCount: 0, revision: CATALOG_REVISION, searchText: id, domainId: "domains/2", fieldId: "fields/33", subfieldId: "subfields/3304"});
  });
  // 50 records with five topics each: the most a batch may weigh. Each has its own work and DOI, so each regroups.
  const batch = (generation: number) => ({contractVersion: 1, libraryId: a.libraryId, deliveries: Array.from({length: 50}, (_, index) => request(a.libraryId, {
    itemKey: `FULL${String(index).padStart(4, "0")}`, idempotencyKey: `full-${index}-${generation}`, generation,
    topicIds: topics, openalexId: `W${9000 + index}`, doi: `https://doi.org/10.1234/full-${index}`,
  }))});
  const http = (body: unknown) => t.fetch("/api/v1/evidence-libraries/topic-associations/batch", {method: "POST", headers: {Authorization: `Bearer ${credential}`}, body: JSON.stringify(body)});
  for (const generation of [1, 2]) {
    const response = await http(batch(generation));
    expect(response.status).toBe(200);
    expect(((await response.json()) as {receipts: {status?: string}[]}).receipts.every(receipt => receipt.status === "applied")).toBe(true);
  }
});
it("leaves a record's counts alone when a re-send keeps its topics, work and DOI, and moves them when its topics change", async () => {
  const {t, a, request, send} = await fixture();
  const counts = () => t.run(async ctx => ({groups: await ctx.db.query("topicPublicationGroups").collect(), links: await ctx.db.query("topicOpenAlexDois").collect()}));
  await send(request());
  const before = await counts();
  expect(before.groups.map(row => row.count)).toEqual([1]);
  expect(before.links.map(row => row.count)).toEqual([1]);
  await send(request(a.libraryId, {generation: 2, idempotencyKey: "again", metadata: {...request().metadata!, title: "Retitled"}}));
  // The same rows, never taken to zero and made again.
  expect(await counts()).toEqual(before);
  await t.run(ctx => ctx.db.insert("topicCatalog", {id: "T30001", name: "Other", parent: "subfields/3304", level: "topic", path: ["Social Sciences", "Education", "Education", "Other"], ancestors: ["domains/2", "fields/33", "subfields/3304"], childCount: 0, revision: CATALOG_REVISION, searchText: "Other", domainId: "domains/2", fieldId: "fields/33", subfieldId: "subfields/3304"}));
  await send(request(a.libraryId, {generation: 3, idempotencyKey: "moved", topicIds: ["T30001"]}));
  expect((await counts()).groups.map(row => [row.topicId, row.count])).toEqual([["T30001", 1]]);
});
it("groups DOI variants, returns the locations in live listed communities, and retains unlisted ones' assignments", async () => {
  const {t, a, b, request, send} = await fixture();
  await send(request());
  await send(request(b.libraryId, {doi: "doi:10.1234/abc", topicIds: [], openalexId: null}), "second-credential");
  const page = await t.query(api.topics.publications.listGroups, {topicId, paginationOpts: {cursor: null, numItems: 10}});
  expect(page.page).toEqual([{key: "doi:10.1234/abc"}]);
  const read = () => t.query(api.topics.publications.listLocations, {groupKey: page.page[0].key, paginationOpts: {cursor: null, numItems: 100}});
  expect((await read()).page.map(row => row.library.name).sort()).toEqual(["first", "second"]);
  await t.run(ctx => ctx.db.patch("evidenceLibraries", a.libraryId, {unlisted: true}));
  expect((await read()).page.map(row => row.library.name)).toEqual(["second"]);
  expect((await t.query(api.topics.publications.listGroups, {topicId, paginationOpts: {cursor: null, numItems: 10}})).page).toEqual([]);
  expect(await t.run(ctx => ctx.db.query("topicLocations").withIndex("by_libraryId_and_itemKey", q => q.eq("libraryId", a.libraryId).eq("itemKey", "ABCD1234")).unique())).toMatchObject({topicIds: [topicId]});
  await t.run(ctx => ctx.db.patch("evidenceLibraries", a.libraryId, {unlisted: undefined}));
  expect((await read()).page).toHaveLength(2);
  // A community with Topics off sends its records without topics: its paper pages list it, its topic pages don't.
  await t.run(ctx => ctx.db.patch("evidenceLibraryConfigSections", a.sectionId, {payload: {enabled: false}}));
  expect((await read()).page).toHaveLength(2);
});
it("reads paper copies in DOI then work order, including communities with Topics off, without the full publication", async () => {
  const {t, a, b, request, send} = await fixture();
  const groupKey = "doi:10.1234/abc";
  const also = "openalex:W1234";
  const paginationOpts = {cursor: null, numItems: 100};
  const read = () => t.query(api.topics.locations.paperLocations, {groupKey, also, paginationOpts});
  expect(await read()).toMatchObject({page: [], separate: false});
  await send(request());
  const pdf = {url: "https://first.example.test/file.pdf", cover: null};
  await send(request(a.libraryId, {itemKey: "NODOI001", idempotencyKey: "without-doi", doi: null, metadata: {...request().metadata!, pdf}}));
  await send(request(b.libraryId, {doi: "10.1234/conflict"}), "second-credential");
  await t.run(ctx => ctx.db.patch("evidenceLibraryConfigSections", a.sectionId, {payload: {enabled: false}}));
  const combined = await read();
  const pages = await Promise.all([groupKey, also].map(key => t.query(api.topics.publications.listLocations, {groupKey: key, paginationOpts})));
  expect(combined.page).toStrictEqual(pages.flatMap(part => part.page.map(({id, itemKey, metadata, library: {id: libraryId, name, url}}) => ({
    id, itemKey, library: {id: libraryId, name, url}, ...(metadata.pdf !== undefined && {pdf: metadata.pdf}),
  }))));
  expect(combined.page.map(row => row.itemKey)).toEqual(["ABCD1234", "NODOI001"]);
  expect(combined.page[1]?.pdf).toEqual(pdf);
  await t.run(ctx => ctx.db.patch("evidenceLibraries", a.libraryId, {unlisted: true}));
  expect((await read()).page).toEqual([]);
});
it("requests a paper's copies once, asking only an older community for its missing PDF", async () => {
  const {t, a, request, send} = await fixture();
  const keys = copyKeysOf("https://doi.org/10.1234/ABC", "W1234");
  expect(keys).toEqual(["doi:10.1234/abc", "openalex:W1234"]);
  fetchQueryMock.mockImplementation((reference, args) => t.query(reference, args));
  expect(await readCommunityCopies(copyKeysOf("bad", null))).toEqual([]);
  expect(fetchQueryMock).not.toHaveBeenCalled();
  await send(request());
  const pdf = {url: "https://first.example.test/paper.pdf", cover: null};
  for (const [itemKey, file] of [["HASPDF01", pdf], ["NOPDF001", null]] as const) {
    await send(request(a.libraryId, {itemKey, idempotencyKey: itemKey, metadata: {...request().metadata!, pdf: file}}));
  }
  const getPdf = vi.fn(async () => new Response(null, {status: 503}));
  vi.stubGlobal("fetch", getPdf);
  const copies = await readCommunityCopies(keys);
  expect(fetchQueryMock).toHaveBeenCalledTimes(1);
  expect(getPdf).toHaveBeenCalledTimes(1);
  expect(copies.map(row => [row.url, row.pdf])).toEqual([
    ["https://first.example.test/lib/ABCD1234", null],
    ["https://first.example.test/lib/HASPDF01", pdf.url],
    ["https://first.example.test/lib/NOPDF001", null],
  ]);
});
it("uses the first hundred work records it already read and reports overflow before visibility filtering", async () => {
  const {t, a, request, send} = await fixture();
  await send(request(a.libraryId, {itemKey: "WORK0000", doi: null}));
  await t.run(async ctx => {
    const first = await ctx.db.query("topicLocations").unique();
    if (!first) throw new Error("Missing test location");
    const {_id, _creationTime, ...work} = first;
    for (let i = 1; i <= 100; i++) {
      await ctx.db.insert("topicLocations", {...work, itemKey: `WORK${String(i).padStart(4, "0")}`});
    }
    await ctx.db.patch("topicLocations", _id, {metadata: null});
  });
  const read = await t.query(api.topics.locations.paperLocations, {
    groupKey: "doi:10.1234/abc", also: "openalex:W1234", paginationOpts: {cursor: null, numItems: 100},
  });
  expect(read.separate).toBe(false);
  expect(read.extraAtLimit).toBe(true);
  expect(read.page).toHaveLength(99);
  expect(read.page[0]?.itemKey).toBe("WORK0001");
  expect(read.page.at(-1)?.itemKey).toBe("WORK0099");
});
it("keeps the work's own page and cursor when its copies don't fit alongside the DOI", async () => {
  const {t, a, request, send} = await fixture();
  await send(request(a.libraryId, {openalexId: null}));
  for (const itemKey of ["WORK0001", "WORK0002"]) await send(request(a.libraryId, {itemKey, doi: null, idempotencyKey: itemKey}));
  const also = "openalex:W1234";
  const paginationOpts = {cursor: null, numItems: 1};
  const first = await t.query(api.topics.locations.paperLocations, {groupKey: "doi:10.1234/abc", also, paginationOpts});
  expect(first.separate).toBe(true);
  expect(first.page.map(row => row.itemKey)).toEqual(["ABCD1234"]);
  const second = await t.query(api.topics.locations.paperLocations, {groupKey: also, paginationOpts});
  const rest = await t.query(api.topics.locations.paperLocations, {groupKey: also, paginationOpts: {...paginationOpts, cursor: second.continueCursor}});
  expect([...second.page, ...rest.page].map(row => row.itemKey)).toEqual(["WORK0001", "WORK0002"]);
});
it("keeps a record's PDF and cover as its community last sent them, so a paper page shows them live", async () => {
  const {t, request, send} = await fixture();
  const read = async () => (await t.query(api.topics.publications.listLocations, {groupKey: "doi:10.1234/abc", paginationOpts: {cursor: null, numItems: 10}})).page[0]?.metadata.pdf;
  await send(request());
  // A runtime that doesn't send it says nothing either way.
  expect(await read()).toBeUndefined();
  const pdf = {url: "https://first.example.test/lib/ABCD1234/download/PDFAAAAA", cover: "https://first.example.test/covers/ABCD1234.png"};
  await send(request(undefined, {generation: 2, idempotencyKey: "pdf", metadata: {...request().metadata!, pdf}}));
  expect(await read()).toEqual(pdf);
});
it("does not bridge conflicting DOIs through an OpenAlex-only location and keeps manual records separate", async () => {
  const {t, a, b, request, send} = await fixture();
  await send(request());
  await send(request(a.libraryId, {itemKey: "NODOI001", idempotencyKey: "without-doi", doi: null}));
  expect((await t.query(api.topics.publications.listGroups, {topicId, paginationOpts: {cursor: null, numItems: 10}})).page).toHaveLength(1);
  await send(request(b.libraryId, {doi: "10.1234/conflict"}), "second-credential");
  await send(request(a.libraryId, {itemKey: "MANUAL01", idempotencyKey: "manual-a", doi: null, openalexId: null}));
  await send(request(b.libraryId, {itemKey: "MANUAL01", idempotencyKey: "manual-b", doi: null, openalexId: null}), "second-credential");
  const groups = (await t.query(api.topics.publications.listGroups, {topicId, paginationOpts: {cursor: null, numItems: 10}})).page;
  expect(groups.map(row => row.key)).toEqual(["doi:10.1234/abc", "doi:10.1234/conflict", "openalex:W1234", `record:${a.libraryId}:MANUAL01`, `record:${b.libraryId}:MANUAL01`].sort());
  const isolated = await t.query(api.topics.publications.listLocations, {groupKey: "openalex:W1234", paginationOpts: {cursor: null, numItems: 100}});
  expect(isolated.page.map(row => row.itemKey)).toEqual(["NODOI001"]);
});
it("paginates unique publications and keeps a cursor valid across later deliveries", async () => {
  const {t, a, b, request, send} = await fixture();
  await send(request());
  await send(request(b.libraryId), "second-credential");
  await send(request(a.libraryId, {itemKey: "MANUAL01", idempotencyKey: "manual", doi: null, openalexId: null}));
  const first = await t.query(api.topics.publications.listGroups, {topicId, paginationOpts: {cursor: null, numItems: 1}});
  const second = await t.query(api.topics.publications.listGroups, {topicId, paginationOpts: {cursor: first.continueCursor, numItems: 1}});
  expect([...first.page, ...second.page].map(row => row.key)).toEqual(["doi:10.1234/abc", `record:${a.libraryId}:MANUAL01`]);
  expect(second.isDone).toBe(true);
  await send(request(a.libraryId, {generation: 2, idempotencyKey: "update"}));
  expect((await t.query(api.topics.publications.listGroups, {topicId, paginationOpts: {cursor: first.continueCursor, numItems: 1}})).page).toEqual(second.page);
});
it("serves bounded authenticated catalog pages and rejects unknown topic details", async () => {
  const {t, a} = await fixture();
  const response = await t.fetch("/api/v1/evidence-libraries/topics/catalog", {method: "POST", headers: {Authorization: `Bearer ${credential}`}, body: JSON.stringify({contractVersion: 1, libraryId: a.libraryId, ids: [topicId]})});
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({nodes: [{id: topicId, level: "topic"}], revision: CATALOG_REVISION, nextCursor: null, publicBaseUrl: "https://openscholar.example.test"});
  await expect(t.action(api.topics.details.get, {id: "T999999999"})).rejects.toThrow("Unknown topic");
});

it("revalidates cards, keeps available library links on timeout, and drops missing assignments", async () => {
  const {t, b, request, send} = await fixture();
  await send(request());
  await send(request(b.libraryId, {topicIds: []}), "second-credential");
  fetchQueryMock.mockImplementation((reference, args) => t.query(reference, args));
  const card = {key: "ABCD1234", title: "Live card title", itemType: "journalArticle", date: "2026", numPages: null, PDFCoverPageImage: null, creators: [{name: "Live author"}]};
  vi.stubGlobal("fetch", vi.fn(async (url: URL) => {
    if (url.hostname === "second.example.test") throw new Error("Timeout");
    return Response.json({item: card});
  }));
  const partial = await readTopicPublications(topicId, "", null);
  expect(partial).toMatchObject({unavailableCount: 1, complete: false, papers: [{title: "Live card title", authors: "Live author", locations: [{name: "first", url: "https://first.example.test/lib/ABCD1234"}]}]});
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({item: card})));
  const complete = await readTopicPublications(topicId, "", null);
  expect(complete).toMatchObject({unavailableCount: 0, complete: true});
  expect(complete.papers[0].locations).toHaveLength(2);
  // A community with Topics off stays off topic pages, though paper pages list it.
  await t.run(ctx => ctx.db.patch("evidenceLibraryConfigSections", b.sectionId, {payload: {enabled: false}}));
  expect((await readTopicPublications(topicId, "", null)).papers[0].locations.map(row => row.name)).toEqual(["first"]);
  await t.run(ctx => ctx.db.patch("evidenceLibraryConfigSections", b.sectionId, {payload: {enabled: true}}));
  vi.stubGlobal("fetch", vi.fn(async (url: URL) => url.hostname === "first.example.test" ? new Response(null, {status: 404}) : Response.json({item: card})));
  expect((await readTopicPublications(topicId, "", null)).papers).toEqual([]);
});
it("keeps saved details, refreshes a stale copy in the background, and reports a topic never fetched", async () => {
  vi.useFakeTimers();
  try {
    const {t} = await fixture();
    const saved = {id: topicId, description: "Saved description", keywords: ["learning"], worksCount: 123, fetchedAt: Date.now() - 30 * 86400000, revision: CATALOG_REVISION};
    await t.mutation(internal.topics.details.save, saved);
    const fetchMock = vi.fn(async () => Response.json({id: `https://openalex.org/${topicId}`, description: "Saved description", keywords: ["learning"], works_count: 456}));
    vi.stubGlobal("fetch", fetchMock);
    expect(await t.action(api.topics.details.get, {id: topicId})).toMatchObject({description: "Saved description", worksCount: 123});
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(await t.action(api.topics.details.get, {id: topicId})).toMatchObject({worksCount: 456});
    vi.stubGlobal("fetch", vi.fn(async () => {throw new Error("Provider unavailable");}));
    await t.run(async ctx => {const row = await ctx.db.query("topicDetails").first(); await ctx.db.delete("topicDetails", row!._id);});
    await expect(t.action(api.topics.details.get, {id: topicId})).rejects.toThrow("unavailable");
  } finally {
    vi.useRealTimers();
  }
});
it("finishes a bounded identity rebuild without reporting incomplete groups as a total", async () => {
  vi.useFakeTimers();
  try {
    const {t, a, request, send} = await fixture();
    for (let index = 0; index < 22; index++) {
      await send(request(a.libraryId, {itemKey: `TEST${String(index).padStart(4, "0")}`, idempotencyKey: `no-doi-${index}`, doi: null}));
    }
    await send(request());
    expect((await t.query(api.topics.publications.listGroups, {topicId, paginationOpts: {cursor: null, numItems: 10}})).updating).toBe(true);
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    const groups = await t.query(api.topics.publications.listGroups, {topicId, paginationOpts: {cursor: null, numItems: 10}});
    expect(groups).toMatchObject({page: [{key: "doi:10.1234/abc"}], updating: false, isDone: true});
    const page = await t.query(api.topics.publications.listLocations, {groupKey: groups.page[0].key, paginationOpts: {cursor: null, numItems: 10}});
    const next = await t.query(api.topics.publications.listLocations, {groupKey: groups.page[0].key, paginationOpts: {cursor: page.continueCursor, numItems: 100}});
    expect([...page.page, ...next.page]).toHaveLength(23);
  } finally {vi.useRealTimers();}
});

it("tears down topic records in batches and rebuilds surviving DOI and OpenAlex groups", async () => {
  vi.useFakeTimers();
  vi.stubEnv("EL_ALLOW_DEVELOPMENT_TEARDOWN", "true");
  vi.stubEnv("EL_COOLIFY_ENVIRONMENT", "development");
  try {
    const {t, a, b, request, send} = await fixture();
    await send(request());
    await send(request(b.libraryId, {doi: "10.1234/surviving"}), "second-credential");
    for (let index = 0; index < 22; index++) {
      await send(request(b.libraryId, {itemKey: `TEST${String(index).padStart(4, "0")}`, idempotencyKey: `surviving-${index}`, doi: null}), "second-credential");
    }
    await send(request(a.libraryId, {itemKey: "SHARED01", idempotencyKey: "shared", doi: "10.1234/surviving", topicIds: []}));
    await send(request(a.libraryId, {itemKey: "ANCHOR02", idempotencyKey: "only-anchor", doi: "10.1234/only", openalexId: "W5678"}));
    await send(request(b.libraryId, {itemKey: "NODOI002", idempotencyKey: "fallback", doi: null, openalexId: "W5678"}), "second-credential");
    await send(request(a.libraryId, {itemKey: "REMOVED1", idempotencyKey: "tombstone", state: "unpublished", topicIds: [], metadata: null}));
    for (let index = 0; index < 22; index++) {
      await send(request(a.libraryId, {itemKey: `TEST${String(index).padStart(4, "0")}`, idempotencyKey: `manual-${index}`, doi: null, openalexId: null}));
    }
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    const args = await t.run(async ctx => {
      await ctx.db.patch("evidenceLibraries", a.libraryId, {state: "disabled"});
      const operationId = await ctx.db.insert("evidenceLibraryConfigOperations", {
        libraryId: a.libraryId, kind: "teardown", status: "running", stage: "convex",
        idempotencyKey: "topic-teardown", attemptCount: 1, requestedByClerkUserId: "topic-test",
        teardownAttemptToken: "topic-teardown", createdAt: Date.now(), updatedAt: Date.now(),
      });
      return {libraryId: a.libraryId, operationId, attemptToken: "topic-teardown"};
    });
    const remainingLocations = () => t.run(ctx => ctx.db.query("topicLocations").withIndex("by_libraryId_and_itemKey", q => q.eq("libraryId", a.libraryId)).take(100));
    const originalCount = (await remainingLocations()).length;
    let complete = false;
    let sawPartialTopicBatch = false;
    for (let batch = 0; batch < 30 && !complete; batch++) {
      ({complete} = await t.mutation(internal.evidenceLibraries.teardown.deleteDevelopmentTeardownBatch, args));
      const count = (await remainingLocations()).length;
      sawPartialTopicBatch ||= count > 0 && count < originalCount;
    }
    expect(complete).toBe(true);
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(await remainingLocations()).toEqual([]);
    expect(sawPartialTopicBatch).toBe(true);
    expect(await t.run(ctx => ctx.db.get("evidenceLibraries", a.libraryId))).toBeNull();
    expect(await t.run(ctx => ctx.db.query("topicDeliveryReceipts").withIndex("by_libraryId_and_idempotencyKey", q => q.eq("libraryId", a.libraryId)).take(100))).toEqual([]);
    expect(await t.run(ctx => ctx.db.query("topicOpenAlexDois").withIndex("by_openalexId_and_doi", q => q.eq("openalexId", "W1234")).take(10))).toMatchObject([{doi: "10.1234/surviving", count: 1}]);
    expect(await t.run(ctx => ctx.db.query("topicOpenAlexDois").withIndex("by_openalexId_and_doi", q => q.eq("openalexId", "W5678")).take(10))).toEqual([]);
    expect(await t.run(ctx => ctx.db.query("topicPublicationGroups").withIndex("by_topicId_and_groupKey", q => q.eq("topicId", topicId)).take(100))).toMatchObject([
      {groupKey: "doi:10.1234/surviving", count: 23},
      {groupKey: "openalex:W5678", count: 1},
    ]);
    expect(await t.query(api.topics.publications.listGroups, {topicId, paginationOpts: {cursor: null, numItems: 10}})).toMatchObject({page: [{key: "doi:10.1234/surviving"}, {key: "openalex:W5678"}], updating: false, isDone: true});
    const locations = await t.query(api.topics.publications.listLocations, {groupKey: "doi:10.1234/surviving", paginationOpts: {cursor: null, numItems: 100}});
    expect(locations.page).toHaveLength(23);
    expect(locations.page.every(row => row.library.id === b.libraryId)).toBe(true);
  } finally {vi.useRealTimers();}
});
it("refuses a group with more copies than it reads only when none of those read is public (#427)", async () => {
  const {t, request, send} = await fixture();
  await send(request());
  const first = (await t.run(ctx => ctx.db.query("topicLocations").first()))!;
  const {_id, _creationTime, ...row} = first;
  // Unpublished copies that sort after the published one.
  await t.run(async ctx => {
    for (let i = 0; i < MAX_LOCATIONS_READ_PER_GROUP; i += 1) await ctx.db.insert("topicLocations", {...row, itemKey: `ZZ${String(i).padStart(6, "0")}`, state: "unpublished"});
  });
  const list = () => t.query(api.topics.publications.listGroups, {topicId, paginationOpts: {cursor: null, numItems: 10}});
  expect((await list()).page).toEqual([{key: first.groupKey}]);
  await t.run(ctx => ctx.db.patch("topicLocations", _id, {state: "unpublished"}));
  await expect(list()).rejects.toThrow(/more copies/);
});
it("says a publication with more copies than one page lists isn't fully loaded, instead of calling the topic complete", async () => {
  const {t, request, send} = await fixture();
  await send(request());
  const {_id, _creationTime, ...row} = (await t.run(ctx => ctx.db.query("topicLocations").first()))!;
  // 100 copies filed under no topic sort before the one this topic lists.
  await insertMany(t, "topicLocations", Array.from({length: 100}, (_, i) => ({...row, itemKey: `AA${String(i).padStart(6, "0")}`, topicIds: []})));
  fetchQueryMock.mockImplementation((reference, args) => t.query(reference, args));
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({item: {key: "ABCD1234", title: "Live card title", itemType: "journalArticle", date: "2026", numPages: null, PDFCoverPageImage: null, creators: []}})));
  expect(await readTopicPublications(topicId, "", null)).toMatchObject({papers: [], unavailableCount: 1, complete: false});
});
it("lists a full page of groups that each hold many long copies (#427)", async () => {
  const {t, a, request, send} = await fixture();
  await send(request());
  const {_id, _creationTime, ...row} = (await t.run(ctx => ctx.db.query("topicLocations").first()))!;
  // 50 groups of 80 copies at 4,500 characters of abstract: more than one query may read whole.
  const dois = Array.from({length: 50}, (_, group) => `10.5555/g${String(group).padStart(2, "0")}`);
  const key = (doi: string) => publicationGroupKey(a.libraryId, "unused", doi, null, []);
  await insertMany(t, "topicPublicationGroups", dois.map(doi => ({topicId, groupKey: key(doi), count: 80})));
  await insertMany(t, "topicLocations", dois.flatMap((doi, group) => Array.from({length: 80}, (_, copy) => (
    {...row, itemKey: `G${group}C${copy}`, doi, openalexId: null, groupKey: key(doi), metadata: {...row.metadata!, abstract: text(4_500, copy)}}))), 500);
  const page = await t.query(api.topics.publications.listGroups, {topicId, paginationOpts: {cursor: null, numItems: 50}});
  expect(page.page).toHaveLength(50);
  expect(page.isDone).toBe(false);
});
it("rebuilds what topic pages read after locations arrive without their counts, and again without doubling", async () => {
  vi.useFakeTimers();
  try {
    const {t, b, request, send} = await fixture();
    await send(request());
    await send(request(b.libraryId), "second-credential");
    const counts = () => t.run(async ctx => {
      const strip = <Row extends {_id: unknown; _creationTime: unknown}>({_id, _creationTime, ...row}: Row) => row;
      return {groups: (await ctx.db.query("topicPublicationGroups").take(50)).map(strip), links: (await ctx.db.query("topicOpenAlexDois").take(50)).map(strip)};
    });
    const delivered = await counts();
    expect(delivered.groups.length).toBeGreaterThan(0);
    const rebuild = async () => {
      await t.mutation(internal.migrations.communityMoveCounts.rebuildTopics, {});
      await t.finishAllScheduledFunctions(vi.runAllTimers);
    };
    await t.run(async ctx => { for (const row of await ctx.db.query("topicPublicationGroups").take(50)) await ctx.db.delete("topicPublicationGroups", row._id); });
    await rebuild();
    expect(await counts()).toEqual(delivered);
    await rebuild();
    expect(await counts()).toEqual(delivered);
    expect((await t.query(api.topics.publications.listGroups, {topicId, paginationOpts: {cursor: null, numItems: 10}})).updating).toBe(false);
    // Nothing else may change the counts while they are recounted: a delivery waits, and so does a second start.
    await t.mutation(internal.migrations.communityMoveCounts.rebuildTopics, {});
    await expect(t.mutation(internal.migrations.communityMoveCounts.rebuildTopics, {})).rejects.toThrow("still running");
    const later = request(undefined, {idempotencyKey: "after-the-rebuild", generation: 99});
    await expect(send(later)).rejects.toThrow("being rebuilt");
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(await counts()).toEqual(delivered);
    await expect(send(later)).resolves.toMatchObject({status: "applied"});
  } finally {
    vi.useRealTimers();
  }
});

