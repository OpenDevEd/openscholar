"use client";

// A screening's form: where its papers come from, the criteria, who reads them, how a paper is
// decided and where the included ones go. A new screening starts from it, and a running or finished
// one is changed with the same form, which says what each change will do before it is saved.

import { EASE } from "@/lib/motion";
import { ButtonCredits } from "@/components/ui/button-credits";
import { useMemo, useState, type ComponentProps, type KeyboardEvent, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { useConvex, useQueries } from "convex/react";
import { useAuthReadiness } from "@/components/providers/convex-provider";
import { useFormatter, useTranslations } from "next-intl";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { parseAsString, parseAsStringLiteral, useQueryState } from "nuqs";
import { toast } from "sonner";
import useSWR from "swr";
import { FileText, GitCompare, AiIcon, Ban, Hash, Upload, Check, ChevronDown, ChevronRight, Clock, Coins, Copy, ExternalLink, FileX, Folder, FolderPlus, ListChecks, Lock, Minus, MoreHorizontal, PenLine, Plus, RefreshCw, Trash2, TriangleAlert, Undo2, UserPlus, Users, X, type AppIcon, RotateCcw, Repeat } from "@/components/icons";
import { CommandCenterPagination } from "@/components/command-center/command-center-pagination";
import { ListEmpty, ListLoading, ListRowsSkeleton, ListSearch, STALE_ROWS } from "@/components/evidence-libraries/list-controls";
import { LibraryPageShell } from "@/components/evidence-libraries/library-page-shell";
import { PageWrapper } from "@/components/PageWrapper";
import { LibrarySelect, useLibrarySources, useRowLabel } from "./library-sources";
import { AnimatedNumber, Chip, CollectionName, Meter, SOURCE_ICON } from "./parts";
import { PaperScope, PickMark } from "./source-row";
import { DIVIDED_ROW, LIST, Segmented } from "@/components/settings/parts";
import { AVATARS_FADE_IN } from "@/components/ui/avatar";
import { FadeRow } from "@/components/ui/fade-row";
import { FilterChips, useFilterLabels } from "@/components/ui/filter-display";
import { QueryText } from "@/components/ui/query-text";
import { AutoHeight } from "@/components/ui/auto-height";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { HelpFact } from "@/components/ui/help";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { showStyledToast } from "@/components/ui/sonner";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { TooltipHint } from "@/components/ui/tooltip";
import { SamePageLink as NextLink } from "./same-page-link";
import { useCurrentWorkspace, usePlanOf, useWorkspaces, WorkspaceTag } from "@/components/workspaces/parts";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { useGenerateScreeningCriteria } from "@/lib/ai/client/router";
import { rowKey, screeningQuestionsOf, setOfRow } from "@/lib/evidence-libraries/reader-sources";
import { LIBRARY_COLLECTION_NAME_MAX, fittingCollectionName } from "@/lib/evidence-libraries/source-address";
import { useProtectedQuery } from "@/lib/auth/use-auth-query";
import { useCursorPage, useCursorPageAt } from "@/lib/hooks/use-cursor-page";
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value";
import { useWatchedSearch } from "@/lib/research/reads";
import { useSearchList } from "@/lib/research/search-list";
import { useSearchHistoryStore } from "@/lib/store";
import { getErrorMessage } from "@/lib/toast/use-app-toast";
import type { SearchResult } from "@/lib/types/search.types";
import { cn } from "@/lib/utils";
import { MAX_QUESTIONS } from "@/convex/lib/listCaps";
import { advisory, CRITERION_LENGTH, EVERY_MS, GUIDANCE_LENGTH, hidesVotes, MAX_SOURCES, MAX_TERMS, modelsAdvise } from "@/lib/screening/rules";
import { useWorkspaceHref, useWorkspaceRouter } from "@/lib/workspaces/href";
import { inWorkspace, useWorkspace as usePageWorkspace, useWorkspaceAction, useWorkspaceMutation } from "@/lib/workspaces/url";
import { bringsPdfs, hidingReaders, keptOf, leftOf, leftTotal, personIn, foundTotal, grown, hash, readersOf, eachOf, splitsIn, GROWS, SHORT_NAME_LENGTH, baseTaken, baseTotal, growing, activeReviewers, defaultRule, modelsVoting, defaultScoring, invitedReviewer, modelKey, modelReviewer, modelsOf, paperTotal, peopleOf, personReviewer, shortOf, taken, type Criterion, type Person, type Reviewer, type Screening, type Source, lookOf, inOrder, withTwins, isNamed } from "./data";
import { useSharing } from "./dialogs";
import { draftOf, useKept } from "./drafts";
import { differencesOf, rangedIn, type Difference, type Field } from "./differences";
import { EffectList, JumpLink, NO_PREVIEW, criterionName, effectItems, movesText, pdfsPromised, promisedBy, widenedBy, type EffectLine, type EffectSection, type EffectsSay, type Move, type Preview } from "./effects";
import { useScreeningsCrumb, overviewHref, papersHref, reviewerHref, newHref, sourceLink } from "./links";
import { workspaceHref } from "@/lib/workspaces/paths";
import { CommunityTab, DoiTab, OfferRow, PdfFacts, PdfFiles, UploadTab, ZoteroTab } from "./sources";
import { SENTENCE_CHIP, settleMeans, settleSays, Faces, youFirst, EmptyNote, ActionBar, BELOW_HEADER, Help, kindIcon, LinkChip, Named, Panel, ReviewerMark, ReviewerName, Section, StateChip, StickyColumn, RuleExamples, TONE, MODELS_SAY, INLINE_LINK, SEARCH_PILL, FilterMenu } from "./pieces";
import { paperCredits, pdfReadingCredits, perPaper, readableBy, readingCredits, readingOf, unreadPdfs, useOpenScreening } from "./store";
import { pdfsMissed, pdfsOf, takesFiles } from "@/lib/screening/view";
import { AddModel, AddPerson, ConfirmChange } from "./team";
import { useFrame } from "./workspace";
import { searchHistory, leaveBehind, useOpenInAddress } from "./address";
import { useWords, type Words } from "./words";
import { checkHref, useSettledFacts } from "./check-mock";
import { settle as settleOn, isFinal as finalResult, advisory as votesAdvise, type Decision as VoteDecision } from "@/lib/screening/rules";

// The whole library and its collections are one place to a person, so they share a tab.
type Kind = "search" | "upload" | "collection" | "screening" | "evidenceLibrary" | "zotero" | "dois";
/** This part's messages, and the shared words, for a function that is handed them. */
type T = ReturnType<typeof useTranslations<"screening.form">>;
type Say = { words: Words; t: T; effects: EffectsSay };
/** The source tabs that hold something while it is being added: a file, pasted DOIs, picked collections. */
const PANELS: readonly string[] = ["upload", "dois", "zotero", "evidenceLibrary"];
const KINDS: Array<{ id: Kind; icon: AppIcon }> = [
  { id: "search", icon: SOURCE_ICON.search },
  // A file follows a search: the two ways most people bring papers. On a phone the row shows its first three or four, and someone who came with a file looks for it there.
  { id: "upload", icon: Upload },
  { id: "collection", icon: SOURCE_ICON.saved },
  { id: "screening", icon: SOURCE_ICON.screening },
  { id: "evidenceLibrary", icon: SOURCE_ICON.evidenceLibrary },
  { id: "zotero", icon: SOURCE_ICON.zotero },
  { id: "dois", icon: Hash },
];
/** The action bar's buttons on a phone: never wider than the bar, a label wrapping between its words at large text. */
const BAR_BUTTONS = "max-sm:*:data-[slot=button]:h-auto max-sm:*:data-[slot=button]:min-h-9 max-sm:*:data-[slot=button]:max-w-full max-sm:*:data-[slot=button]:shrink max-sm:*:data-[slot=button]:py-1 max-sm:*:data-[slot=button]:whitespace-normal";
const OFFER_PAGE = 5;
/** Collections one page of the places included papers can go holds. */
const DESTINATION_PAGE = 6;
/** Something a tab offers to add: what the server reads it from, the name its list gave it, and how many papers that list counted. `ref` tells two apart where they share a name. */
type Offer = { ref: string; name: string; detail: string; total: number; set: NonNullable<Source["set"]>; filters?: string[]; questions?: string[]; /** Named for the reader, with no name of its own (./data.ts `Source`). */ untitled?: boolean };
/** A list read a page at a time, as its pager needs it. */
/** A saved search as something to add, with the questions its own page screens with. */
/** A saved search as a source to add. One run with no words, on its filters alone, is named "No query", as the History page names it. */
const searchOffer = (search: SearchResult, noQuery: string): Offer => ({ ref: `search:${search.id}`, name: search.query.trim() || noQuery, ...(search.query.trim() ? {} : { untitled: true }), detail: "", total: search.count, set: { kind: "search", searchId: search.id }, questions: search.screeningQuestions.map((one) => one.question) });
/** The source an offer becomes when it is added: all of what it holds, until a range is picked. */
const sourceFrom = (offer: Offer): Source => ({ id: `new:${offer.ref}`, kind: offer.set.kind, name: offer.name, ...(offer.untitled ? { untitled: true } : {}), detail: offer.detail, total: offer.total, scope: "all", range: [1, Math.max(1, offer.total)], duplicates: 0, set: offer.set, ref: offer.ref, addedAt: Date.now(), ...(offer.filters ? { filters: offer.filters } : {}), ...(offer.questions?.length ? { questions: offer.questions } : {}) });
/** A criterion made from a question as it was written. */
/** A source whose papers it can take out of where they came from: a collection, or a reader's collection in a community, as the server's `prunable` says (convex/screening/validators.ts). */
const prunes = (source: Source) => {
  if (source.kind === "collection") return true;
  const from = source.set?.kind === "evidenceLibrary" ? (source.set.source as object | undefined) : undefined;
  return Boolean(from && "readerCollection" in from && !("search" in from));
};
const criterionFrom = (question: string, more: { short?: string; terms?: string[] } = {}): Criterion => ({ key: `new:${hash(question)}`, text: question, short: more.short ?? shortOf(question), must: true, terms: more.terms ?? [], addedAt: Date.now() });

type Pager = { page: number; canPrevious: boolean; canNext: boolean; hasPages: boolean; previous: () => void; next: () => void; offset: number; items: unknown[]; isStale: boolean };

/** What a screening is set up as: a change here is a change to its settings, which a vote is not. */
/** A criterion as the server takes it: one the form made has no key there yet. */
const criterionOf = (screening: Screening) => (criterion: Criterion) => {
  const [yes, no, unclear] = screening.scoring.points[criterion.key] ?? [1, 0, 0];
  return { ...(criterion.key.startsWith("new:") ? {} : { key: criterion.key }), text: criterion.text, short: criterion.short, must: criterion.must, ...(criterion.note?.trim() ? { note: criterion.note.trim() } : {}), terms: criterion.terms, points: { yes, no, unclear } };
};
const ruleOf = (screening: Screening, members: Reviewer[]) => ({ each: eachOf(screening.rule), settle: screening.rule.settle, blind: screening.rule.blind, models: screening.rule.models, ...(members.some((one) => one.id === screening.rule.resolver) ? { resolver: screening.rule.resolver as Id<"users"> } : {}) });
/** How long the form waits after the last change to a new screening's sources before the server reads them: a second source added on the heels of the first is one read and not two. A range changes only once it is let go of (./source-row.tsx `RangeFields`). */
const SOURCES_SETTLE_MS = 1_200;
/**
 * The papers a source holds, for the row that takes them all. A Zotero collection added with everything under it
 * holds the papers that were found once it is read. Until then nobody knows how many: Zotero counts what is filed in
 * each collection, where a paper filed in two counts twice, so the row gives no number (null).
 */
const heldBy = (source: Source) => (source.set?.kind === "zotero" && source.set.deep ? (source.read?.state === "done" ? source.read.taken + source.read.duplicates + source.read.left : null) : baseTotal(source));
/**
 * What a source reads, as the server compares it (convex/screening/screenings.ts `sameSource`): the thing read and the
 * papers of it, where a range from the first paper to the last, or past it, is the whole of it. A name or a label that
 * changes reads nothing again.
 */
const readKeys = (list: Source[]) => list.map((source) => JSON.stringify([source.set, source.scope === "range" ? source.range[0] : 1, source.scope === "range" && source.range[1] < source.total ? source.range[1] : null]));
/** How many sources, from the first, two lists read alike, in the same order. */
const sharedLead = (one: string[], two: string[]) => {
  const differ = one.findIndex((key, at) => key !== two[at]);
  return differ === -1 ? Math.min(one.length, two.length) : differ;
};
/** The sources table's columns: source, range, duplicates, left out, to screen, remove. On a phone, the source and its remove button, with the figures under them. */
const SOURCE_GRID = "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-4 sm:grid-cols-[minmax(0,1fr)_8.5rem_5.5rem_5rem_5rem_2rem]";
/** A source the server hasn't read yet, as its row shows it. */
const READING: NonNullable<Source["read"]> = { state: "waiting", read: 0, taken: 0, duplicates: 0, left: 0, bare: 0, filed: 0, filePages: 0 };
const sourceOf = (source: Source) => ({ set: source.set as never, name: source.untitled ? "" : source.name, ...(source.detail ? { detail: source.detail } : {}), ...(source.filters?.length && source.kind !== "dois" ? { facts: source.filters } : {}), ...(source.scope === "range" ? { first: source.range[0], last: source.range[1] } : {}) });
const saveToOf = (say: Say, screening: Screening) =>
  screening.destination.kind === "community" && screening.destination.community
    ? screening.destination.community.collection === "new"
      ? { kind: "newLibraryCollection" as const, libraryId: screening.destination.community.libraryId as Id<"evidenceLibraries">, name: communityCollectionName(say, screening), private: screening.destination.community.private, requestId: screening.destination.community.requestId }
      : { kind: "libraryCollection" as const, libraryId: screening.destination.community.libraryId as Id<"evidenceLibraries">, collection: screening.destination.community.collection }
  : screening.destination.kind === "none" ? { kind: "none" as const }
  : screening.destination.kind === "collection" && screening.destination.collection ? { kind: "collection" as const, collectionId: screening.destination.collection as Id<"collections"> }
  : { kind: "new" as const, name: screening.destination.name.trim() || say.words.includedIn(screening.name) };
/** The name a new collection in a community gets: the one typed, else the screening's own, cut to what a community takes. */
const communityCollectionName = ({ words, t }: Say, screening: Screening) => (screening.destination.name.trim() || fittingCollectionName(words.includedIn(screening.name), screening.name.trim() || t("includedPapers"))).slice(0, LIBRARY_COLLECTION_NAME_MAX);
/** The members of the workspace among a screening's people: someone from outside joins by sharing, once it is there to share. */
const membersOf = (screening: Screening) => activeReviewers(screening).filter((one) => one.kind === "person" && !one.guest && !one.email);
const modelOf = (reviewer: Reviewer) => ({ model: reviewer.model!.id, ...(reviewer.model!.effort ? { effort: reviewer.model!.effort } : {}) });

/** A new screening as the server starts it. */
function setupOf(say: Say, draft: Screening) {
  const members = membersOf(draft);
  return {
    name: draft.name,
    ...(draft.question.trim() ? { question: draft.question.trim() } : {}),
    criteria: draft.criteria.map(criterionOf(draft)),
    stars: draft.scoring.stars,
    rule: ruleOf(draft, members),
    sources: draft.sources.map(sourceOf),
    people: members.map((one) => one.id as Id<"users">),
    models: modelsOf(draft).map(modelOf),
    saveTo: saveToOf(say, draft),
    // Only while a collection is one of its sources: the switch goes with it, and so does what it set.
    ...(draft.destination.prune && draft.sources.some(prunes) ? { prune: true } : {}),
    ...(draft.living ? { living: draft.living.every } : {}),
  };
}

/**
 * What a save changes on a running screening, as the server takes it: only the parts the form changed. The preview
 * of what it does and the save itself are given the same one, so they never differ.
 */
function changeOf(say: Say, saved: Screening, draft: Screening, differences: Difference[], recheck: boolean) {
  const differs = (field: Field) => differences.some((one) => one.field === field);
  const [was, is] = [activeReviewers(saved), activeReviewers(draft)];
  const on = (list: Reviewer[], one: Reviewer) => list.some((other) => other.id === one.id);
  const joining = is.filter((one) => !on(was, one));
  const leaving = was.filter((one) => !on(is, one) && one.row);
  const ranged = rangedIn(saved, draft);
  return {
    ...(differs("name") ? { name: draft.name } : {}),
    ...(differs("question") ? { question: draft.question } : {}),
    ...(differs("criteria") || differs("scoring") ? { criteria: draft.criteria.map(criterionOf(draft)), stars: draft.scoring.stars } : {}),
    // A guest already reviewing it may settle its conflicts too (the server checks they are on it): only someone invited and not joined yet can't.
    ...(differs("rule") ? { rule: ruleOf(draft, activeReviewers(draft).filter((one) => one.kind === "person" && !one.email)) } : {}),
    ...(differs("living") ? { living: draft.living?.every ?? null } : {}),
    ...(differs("destination") ? { saveTo: saveToOf(say, draft) } : {}),
    // Taking excluded papers out of where they came from goes with the last source it can take them out of, whatever else changes.
    ...(differs("destination") || (Boolean(saved.destination.prune) && !draft.sources.some(prunes)) ? { prune: draft.destination.prune && draft.sources.some(prunes) } : {}),
    ...(draft.sources.some((source) => !saved.sources.some((one) => one.id === source.id)) ? { addSources: draft.sources.filter((source) => !saved.sources.some((one) => one.id === source.id)).map(sourceOf) } : {}),
    ...(saved.sources.some((source) => !draft.sources.some((one) => one.id === source.id)) ? { removeSources: saved.sources.filter((source) => !draft.sources.some((one) => one.id === source.id)).map((source) => source.id as Id<"screeningSources">) } : {}),
    ...(ranged.length ? { ranges: ranged.map((source) => ({ sourceId: source.id as Id<"screeningSources">, ...(source.scope === "range" ? { first: source.range[0], last: source.range[1] } : {}) })) } : {}),
    ...(joining.some((one) => one.kind === "person" && !one.guest && !one.email) ? { addPeople: joining.filter((one) => one.kind === "person" && !one.guest && !one.email).map((one) => one.id as Id<"users">) } : {}),
    ...(joining.some((one) => one.kind === "person" && one.email) ? { inviting: joining.filter((one) => one.kind === "person" && one.email).length } : {}),
    ...(joining.some((one) => one.kind === "model") ? { addModels: joining.filter((one) => one.kind === "model").map(modelOf) } : {}),
    ...(leaving.length ? { remove: leaving.map((one) => ({ reviewerId: one.row!, ...(draft.reviewers.find((now) => now.id === one.id)?.discarded && !one.discarded ? { discard: true } : {}) })) } : {}),
    ...(recheck ? { recheck: true } : {}),
  };
}

/**
 * The part of a change the preview counts anything for: a new name, question or star scale counts nothing, and of the
 * criteria only which there are and which are must-haves do. Typing in a field then never asks the server to count the
 * screening again.
 */
function movingOf(saved: Screening, change: ReturnType<typeof changeOf>) {
  const { name: _name, question: _question, stars: _stars, criteria, ...rest } = change;
  // A criterion added in this edit has no key yet: it is told by its place, so typing its words counts nothing again.
  const musts = (criteria: Array<{ key?: string; must?: boolean }>) => criteria.map(({ key, must }, at) => [key ?? `new:${at}`, Boolean(must)]);
  return { ...rest, ...(criteria && JSON.stringify(musts(criteria)) !== JSON.stringify(musts(saved.criteria)) ? { criteria: musts(criteria) } : {}) };
}

/** The Discard question, open in the address (./address.ts). */
const DISCARD_OPEN = ["edits"] as const;

/** Stars follow the criteria until someone sets them: a screening with three criteria doesn't give five stars at one point. */
function withCriteria(d: Screening, criteria: Criterion[], points: Screening["scoring"]["points"]): Screening {
  const untouched = JSON.stringify(d.scoring.stars) === JSON.stringify(defaultScoring(d.criteria).stars);
  return { ...d, criteria, scoring: { ...d.scoring, points, ...(untouched ? { stars: defaultScoring(criteria).stars } : {}) } };
}

/** A screening nobody has started: the person making it as its one reviewer, the usual rule, and nothing else yet. */
function blank(me: Person): Screening {
  const now = Date.now();
  return {
    id: "" as Id<"screeningJobs">,
    retired: [],
    name: "",
    createdBy: me.id,
    createdAt: now,
    question: "",
    sources: [],
    criteria: [],
    reviewers: [personReviewer(me, now)],
    rule: { ...defaultRule(me.id), each: "1" },
    scoring: defaultScoring([]),
    destination: { kind: "new", name: "", prune: false },
    workspace: { id: "", kind: "personal", name: "" },
    people: { [me.id]: me },
  };
}

/** Each change between the saved screening and the form, named, with the part of the form it is in. */
type Edit = { text: string; section: EffectSection };
const CRITERIA_EDIT = { added: "edit.addedCriteria", removed: "edit.removedCriteria", reworded: "edit.changedCriteria", guided: "edit.guidance", marked: "edit.markedWords" } as const;
/** The differences (./differences.ts) as the list of changes says them, each with the part of the settings it is in. */
function changesOf({ words, t, effects }: Say, before: Screening, after: Screening, differences: Difference[]): Edit[] {
  // One or two by name, more as a count.
  const named = (list: string[]) => ({ count: list.length, names: words.listed(list.slice(0, 2)) });
  const quoted = (list: Criterion[]) => named(list.map((criterion) => criterionName(effects, criterion)));
  return differences.map((one): Edit => {
    switch (one.field) {
      case "name": return { text: t("edit.renamed", { name: words.quoted(after.name.trim() || t("untitled")) }), section: "name" };
      case "question": return { text: t("edit.question"), section: "name" };
      case "sources": return { text: t(one.kind === "added" ? "edit.addedSources" : one.kind === "removed" ? "edit.removedSources" : "edit.rangedSources", named(one.sources.map((source) => source.name))), section: "papers" };
      case "living": return { text: one.kind === "started" ? t("edit.madeLiving") : one.kind === "stopped" ? t("edit.stoppedLiving") : t("edit.livingEvery"), section: "new-papers" };
      case "criteria":
        if (one.kind === "renamed") return { text: t("edit.renamedCriteria", named(one.renamed.map(({ was, is }) => t("edit.renamedOne", { was: words.quoted(was.short), is: words.quoted(is.short) })))), section: "criteria" };
        return { text: t(CRITERIA_EDIT[one.kind], quoted(one.criteria)), section: "criteria" };
      case "scoring": return { text: t("edit.scoring"), section: "criteria" };
      case "reviewers": return { text: t(one.kind === "added" ? "edit.addedReviewers" : "edit.removedReviewers", one.kind === "uninvited" ? named(one.emails) : named(one.reviewers.map((reviewer) => reviewer.name))), section: "reviewers" };
      case "rule": return { text: one.kind === "settling" ? t("edit.rule") : t("edit.seeing"), section: "decided" };
      case "destination": {
        const renamed = before.destination.kind === "new" && after.destination.kind === "new" && !after.destination.collection;
        const to = words.collectionName(after);
        return { text: words.collectionName(before) === to ? t("edit.destination") : renamed ? t("edit.collectionRenamed", { name: words.quoted(to ?? "") }) : to !== null ? t("edit.goesTo", { name: to }) : t("edit.goesNowhere"), section: "goes-to" };
      }
    }
  });
}
/** A list with one item put back where it was. */
const insertAt = <T,>(list: T[], at: number, item: T) => [...list.slice(0, at), item, ...list.slice(at)];
/** A list in the saved order, with what is new to it after. */
const inSavedOrder = <T extends { id?: string; key?: string }>(list: T[], saved: T[]) => {
  const idOf = (item: T) => item.id ?? item.key;
  return [...saved.flatMap((one) => list.find((item) => idOf(item) === idOf(one)) ?? []), ...list.filter((item) => !saved.some((one) => idOf(one) === idOf(item)))];
};

/**
 * A criterion's short name. What is typed stays here while the field has the keyboard, so an emptied
 * field shows the name the criterion falls back to: its question's own words.
 */
function ShortName({ id, criterion, n, onChange }: { id: string; criterion: Criterion; n: number; onChange: (short: string) => void }) {
  const [typing, setTyping] = useState<string | null>(null);
  const t = useTranslations("screening.form");
  return (
    <Input
      id={id}
      value={typing ?? criterion.short}
      maxLength={SHORT_NAME_LENGTH}
      placeholder={shortOf(criterion.text)}
      aria-label={t("criteria.shortNameOf", { n })}
      onChange={(event) => { setTyping(event.target.value); onChange(event.target.value.trim() || shortOf(criterion.text)); }}
      onBlur={() => setTyping(null)}
      className="h-8 min-w-0 px-2 text-sm"
    />
  );
}

/** A part of a criterion under its question: its name, and in a quieter voice what it does, over its field. */
// The name is the field's label: pressing it puts the cursor in the field.
function CriterionPart({ id, label, hint, paired = false, children }: { /** The field's, which its name is the label of. */ id: string; label: string; hint: string; /** Side by side with another part, sharing its rows: the name in one, the field in the next. */ paired?: boolean; children: ReactNode }) {
  // What the part is for sits behind its "?", as every other part of the form says it. The name labels the field by its id, beside the "?" rather than around it, which would make the button its field.
  return (
    <div className={cn("block min-w-0 space-y-1", paired && "@2xl/criteria:row-span-2 @2xl/criteria:grid @2xl/criteria:grid-rows-subgrid @2xl/criteria:space-y-0")}>
      <span className="flex items-center gap-1.5 text-xs"><label htmlFor={id} className="font-medium text-foreground">{label}</label><Help title={label}>{hint}</Help></span>
      {children}
    </div>
  );
}

// A name is one line that wraps to show itself whole: Enter adds no line, and a pasted one is joined.
const oneLine = (event: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => { if (event.key === "Enter" && !event.nativeEvent.isComposing) event.preventDefault(); };
const unbroken = (text: string) => text.replace(/\s*\n\s*/g, " ");

/** How many people a screening's "on each paper" choices stand side by side for: more than that, they are a list to pick from. */
const EACH_SIDE_BY_SIDE = 5;

export function ScreeningForm({ id }: { id?: string }) {
  const t = useTranslations("screening.form");
  const tc = useTranslations("common");
  // "First vote decides" puts one person on each paper. The number set before it comes back when another rule is picked again, so clicking through the rules changes nothing by the way.
  const [eachBefore, setEachBefore] = useState<Screening["rule"]["each"] | null>(null);
  const crumb = useScreeningsCrumb();
  const pieces = useTranslations("screening.pieces");
  const list = useTranslations("screening.list");
  const words = useWords();
  const format = useFormatter();
  const effects = useTranslations("screening.effects");
  const effectsSay = { words, t: effects };
  const say = { words, t, effects: effectsSay };
  const router = useWorkspaceRouter();
  // A source's own page, in the workspace this screening is in: a bare path would open the person's own workspace.
  const hrefHere = useWorkspaceHref();
  const convex = useConvex();
  const workspaceId = usePageWorkspace();
  const here = useCurrentWorkspace();
  // The plan the screening's paper limit belongs to, named where the limit is said.
  const plan = usePlanOf(here ?? { kind: "personal", name: "" });
  const [from] = useQueryState("from");
  // "Screen all" on a results page opens the form with that search picked and its questions as criteria.
  const [fromSearch] = useQueryState("search");
  // What a community handed over opens the form on it (app/from-library): its source as the person may read it now, and its yes-or-no questions as criteria.
  const [fromHandoff] = useQueryState("handoff");
  const openHandoff = useWorkspaceAction(api.evidenceLibraries.handoffs.open);
  const handedOver = useSWR(!id && fromHandoff && workspaceId ? ["library-handoff", workspaceId, fromHandoff] : null, () => openHandoff({ handoffId: fromHandoff! }), { revalidateOnFocus: false });
  const handed = handedOver.data && !("gone" in handedOver.data) && "row" in handedOver.data.found ? { ...handedOver.data.found, fields: handedOver.data.fields } : null;
  // A hand-off that is gone, or whose source can't be read now, is said so, and nothing is put in its place.
  const handoffProblem = Boolean(fromHandoff) && !id && (Boolean(handedOver.error) || (handedOver.data !== undefined && !handed));
  const rowLabel = useRowLabel();
  // An open screening's settings sit in its frame, which has read it. A new one has no frame.
  const frame = useFrame();
  const saved = id ? frame?.open.screening : undefined;
  const open = id ? frame?.open : undefined;
  // The search is read while the form shows, so the store has it whether the person came from its results or from a link.
  useWatchedSearch(fromSearch ?? undefined);
  const picked = useSearchHistoryStore((state) => (fromSearch ? state.searchHistory.find((item) => item.id === fromSearch) : undefined));
  // Its filters, named as the search's row in the form names them when it is added there: one search, said the same way however it came.
  const pickedFilters = useFilterLabels(picked ?? {}).join("\n");
  const copiedRead = useOpenScreening(!id && from ? from : "");
  const copied = !id && from ? (copiedRead?.screening ?? undefined) : undefined;
  // Who is making it, what the workspace has to pay its models with, and a screening whose models would read before this one's.
  const setup = useProtectedQuery(api.screening.view.setup, inWorkspace(workspaceId, {})).data;
  const me = open?.me ?? setup?.me.id ?? "";
  // What the form starts from: the saved screening, a copy of another to run again, or nothing yet.
  // A copy's sources start over: what they hold now is what the new screening starts with, and nothing has come in since.
  const made = useMemo<Screening | null>(() => {
    if (!setup) return null;
    const start = blank(setup.me);
    // Screen all on a results page: the form starts on that search, with the questions its page screens with as criteria. Where the search was written from a question put to the assistant, that question is the screening's, and its name: the words a person asked say more than the query made from them.
    if (!copied && picked) {
      const criteria = searchOffer(picked, tc("noQuery")).questions?.map((question) => criterionFrom(question)) ?? [];
      const asked = picked.latestQuestion?.trim() ?? "";
      return { ...start, name: (asked || picked.query).slice(0, 200), question: asked, sources: [sourceFrom({ ...searchOffer(picked, tc("noQuery")), ...(pickedFilters ? { filters: pickedFilters.split("\n") } : {}) })], criteria, scoring: defaultScoring(criteria) };
    }
    if (!copied && handed) {
      const criteria = screeningQuestionsOf(handed.fields).map((question) => criterionFrom(question));
      const name = rowLabel(handed.row);
      return { ...start, name: name.slice(0, 200), sources: [sourceFrom({ ref: `evidenceLibrary:${rowKey(handed.row)}`, name, ...(handed.row.what === "search" && !handed.row.label ? { untitled: true } : {}), detail: t("inLibrary", { name: handed.library.name }), total: handed.row.records, set: setOfRow(handed.row) as Offer["set"] })], criteria, scoring: defaultScoring(criteria) };
    }
    if (!copied) return start;
    // A copy takes the papers the one it copies took: the same part of each source. Whoever votes on that one from outside its workspace is not on the copy: a screening is shared with a guest once it exists (`guestsLeft`).
    // A copy made in another workspace than the one it copies (a guest copying what was shared with them) takes none of that workspace's people, sources or destination: those are that workspace's, and a saved-papers source would read the guest's own library under the copied name. The copy is theirs, with its criteria and rule, them on it and settling it, and sources they add.
    const here = copied.workspace.id === workspaceId;
    const mine = (one: Reviewer) => one.kind === "model" || (here && !one.guest);
    return { ...start, name: t("again", { name: copied.name }), question: copied.question, sources: copied.sources.filter((source) => source.set && here).map((source) => ({ ...source, id: `new:${source.id}`, read: undefined, updates: undefined, range: (source.scope === "range" ? [Math.min(source.range[0], Math.max(1, source.total)), Math.min(source.range[1], Math.max(1, source.total))] : [1, Math.max(1, source.total)]) as [number, number], duplicates: 0, addedAt: Date.now() })), criteria: copied.criteria, reviewers: [...(here ? [] : start.reviewers), ...activeReviewers(copied).filter(mine).map(({ row: _row, tally: _tally, ...one }) => ({ ...one, id: one.kind === "model" && one.model ? modelKey(one.model) : one.id }))], rule: here ? copied.rule : { ...copied.rule, resolver: start.rule.resolver }, scoring: copied.scoring, destination: here ? { ...copied.destination, name: "" } : start.destination };
  // eslint-disable-next-line react-hooks/exhaustive-deps -- one blank form for each person and each screening it is copied from
  }, [setup?.me.id, copied?.id, picked?.id, pickedFilters, handed ? rowKey(handed.row) : null]);
  const origin = saved ?? made;
  // The guests who vote on the screening this one is copied from, by name: they are not on the copy, and the form says how they get on it.
  // A copy made in another workspace takes none of the people: it says nothing of whom it left behind, the person copying it among them.
  const sourcesLeft = !id && copied && copied.workspace.id !== workspaceId ? copied.sources.length : 0;
  const guestsLeft = !id && copied && copied.workspace.id === workspaceId ? activeReviewers(copied).filter((one) => one.kind === "person" && one.guest).map((one) => one.name) : [];
  // What isn't saved yet is kept with the tab, so leaving the page and coming back loses nothing.
  // A new screening being filled in is its maker's, in the workspace it was begun in: its files, its searches and what was read of them are that workspace's.
  const key = id ?? `new:${workspaceId ?? ""}:${setup?.me.id ?? ""}:${from ?? ""}:${fromSearch ?? ""}:${fromHandoff ?? ""}`;
  const kept = useKept((store) => store.drafts[key]);
  // A new screening is kept with the workspace it was begun in. Where this workspace's form is still empty and another holds one of theirs, the form points to it: switching workspace never looks like losing it.
  const { byId } = useWorkspaces();
  const begun = useKept((store) => store.drafts);
  const elsewhere = id || kept ? undefined : Object.entries(begun).flatMap(([name, held]) => {
    const draft = draftOf(name);
    const row = draft && draft.who === setup?.me.id && draft.workspace !== (workspaceId ?? "") ? byId.get(draft.workspace) : undefined;
    return row ? [{ name: held.name.trim(), workspace: row.name, href: workspaceHref(row.kind === "organization" ? row.slug : undefined, newHref(draft!.started)) }] : [];
  })[0];
  const keep = useKept((store) => store.draft);
  // Once it is started, the form shows what was sent until the new screening's page takes its place: the draft is dropped then, and a blank form never shows in between.
  const [sent, setSent] = useState<Screening | null>(null);
  const unnamed = sent ?? kept ?? origin;
  const draft = unnamed ? withTwins(unnamed, words.modelAtEffort) : unnamed;
  // A new screening's sources are read by the server as the form holds them, a moment after the last change to them
  // (convex/screening/screenings.ts `sync`). So each row says what its source holds, what another source already
  // brought and what is left out, as counted by what takes the papers, and starting has nothing left to read.
  const readSources = useWorkspaceMutation(api.screening.screenings.sync);
  // The form's own sources: none until what it starts from has loaded.
  const drafted = draft?.sources ?? [];
  // Where each community the sources come from is, so a source of one opens there like any other source where it lives: one lookup a community.
  const { canRunProtectedQueries } = useAuthReadiness();
  // useQueries subscribes again whenever it is handed a new object, so the lookups change only with the communities.
  const communityIds = [...new Set(drafted.flatMap((source) => (source.set?.kind === "evidenceLibrary" ? [source.set.libraryId] : [])))].join(" ");
  const communityLookups = useMemo(() => (canRunProtectedQueries && workspaceId ? Object.fromEntries(communityIds.split(" ").filter(Boolean).map((libraryId) => [libraryId, { query: api.evidenceLibraries.readers.address, args: { libraryId, workspaceId } }])) : {}), [canRunProtectedQueries, workspaceId, communityIds]);
  const communityAddresses = useQueries(communityLookups);
  // Where a source lives, as a link from here: the app's own pages in this workspace, a community's once its address is known.
  const linkHere = (source: { set?: Source["set"] }) => {
    const community = source.set?.kind === "evidenceLibrary" ? communityAddresses[source.set.libraryId] : undefined;
    const found = sourceLink(source, typeof community === "string" ? community : undefined);
    return found && { ...found, href: found.href.startsWith("/") ? hrefHere(found.href) : found.href };
  };
  const held = id ? "[]" : JSON.stringify(drafted.map(sourceOf));
  const settled = useDebouncedValue(held, SOURCES_SETTLE_MS);
  const readAhead = useSWR(
    settled === "[]" ? null : ["screening-read-ahead", workspaceId, key, settled],
    async () => {
      const read = await readSources({ ...(useKept.getState().reads[key] ? { draft: useKept.getState().reads[key] as Id<"screeningJobs"> } : {}), sources: JSON.parse(settled) });
      const { [key]: _was, ...others } = useKept.getState().reads;
      useKept.getState().set({ reads: read ? { ...others, [key]: read.jobId } : others });
      return read;
    },
    // Sources that come back to what they were before (a range widened again, a source put back) are read again: the screening that read them then is gone, replaced by the one read since. So what is kept under a key is asked for again whenever the key comes back, and the same sources answer with the same screening.
    { revalidateOnFocus: false, revalidateOnReconnect: false },
  );
  // A DOI corrected in the list changes a source the server has changed already (convex/screening/held.ts `correctDoi`): what was read carries on over it, so the rows, Start and the list being corrected hold still.
  const [carried, setCarried] = useState<{ from: string; to: string; read: NonNullable<typeof readAhead.data> } | null>(null);
  const carries = carried !== null && held === carried.to && (settled === carried.from || (settled === held && !readAhead.data));
  // What was read is of the sources as they are now: after a change, the rows wait for the next read.
  const readNow = carries ? carried.read : settled === held ? (readAhead.data ?? null) : null;
  // Except the sources before the first one changed: those keep what was read of them, as the server keeps them (convex/screening/screenings.ts `sync`), and only the rows from the change on wait. A count never drops to nothing and back.
  const [lastRead, setLastRead] = useState<{ keys: string[]; read: NonNullable<typeof readNow> } | null>(null);
  if (readNow && lastRead?.read !== readNow) setLastRead({ keys: readKeys(drafted), read: readNow });
  const lead = readNow ? Infinity : lastRead ? sharedLead(readKeys(drafted), lastRead.keys) : 0;
  const early = readNow ?? (lead ? lastRead!.read : null);
  const earlyScreening = useOpenScreening(early?.jobId ?? "")?.screening;
  const earlyRead = earlyScreening?.sources;
  /** A source's row on the server, where the server reads it: a running screening's own, or the early read's. */
  const rowOf = (source: Source): { jobId: Id<"screeningJobs">; sourceId: Id<"screeningSources"> } | null => {
    if (id) return saved?.sources.some((one) => one.id === source.id) ? { jobId: saved.id, sourceId: source.id as Id<"screeningSources"> } : null;
    const at = drafted.findIndex((one) => one.id === source.id);
    return at < lead && early?.sources[at] ? { jobId: early.jobId, sourceId: early.sources[at] } : null;
  };
  /** The sources with how their reading stands. A new screening's wait as "reading" until the early read has them. */
  const sources = id ? drafted : drafted.map((source) => {
    const read = earlyRead?.find((one) => one.id === rowOf(source)?.sourceId)?.read;
    // A file or a pasted list was counted in the browser when it was added. Once the screening has read all of it, its row says what was read: a DOI listed twice is one paper, and the rows then add up to what was found.
    // A file the plan's limit stopped before it was read through keeps the count the browser made of it.
    const whole = read?.state === "done" && !read.capped && source.scope === "all" && (source.kind === "upload" || source.kind === "dois" || source.kind === "pdf");
    return { ...source, ...(whole ? { total: read.read, range: [1, read.read] as [number, number] } : {}), read: read ?? READING, duplicates: read?.duplicates ?? 0 };
  });
  // What the last save did, shown under Changes until the next edit.
  const [lastSave, setLastSave] = useState<{ edits: Edit[]; lines: EffectLine[]; moves: Move[] } | null>(null);
  // Asking before unsaved changes are thrown away: a step in the history, as any dialog over the page is, so Back closes it (./address.ts). It lists the changes there are, and is open only while there are some: Forward to it after a discard opens nothing. What it last listed is kept only for its closing, so the list doesn't empty while it fades.
  const [discarding, setDiscarding] = useState<Edit[] | null>(null);
  const [asksDiscard, setAsksDiscard] = useOpenInAddress("discard", DISCARD_OPEN);
  const [busy, setBusy] = useState(false);
  // Why the server wouldn't start it, said in the bar beside the button: a toast would sit over the button itself.
  const [refused, setRefused] = useState<string | null>(null);
  // Start or Save was pressed while something stops it: from then each part says what in it does, until it is fixed.
  const [tried, setTried] = useState(false);
  const setDraft = (next: Screening | ((now: Screening) => Screening)) => {
    if (!origin) return;
    setLastSave(null);
    // An edit taken back leaves nothing unsaved: a draft that says what is saved, or a new form back to blank, is no draft.
    keep(key, (now) => {
      const made = typeof next === "function" ? next(now ?? origin) : next;
      return differencesOf(origin, made).length ? made : undefined;
    });
  };
  // Where papers are added from is a tab in the address: each one picked is a step, so Back returns to the tab before.
  const [kindInAddress, setKind] = useQueryState("addFrom", parseAsStringLiteral(KINDS.map((one) => one.id)).withOptions({ history: "push", scroll: false }));
  const kind: Kind = kindInAddress ?? (fromHandoff && !id ? "evidenceLibrary" : "search");
  // The tabs that hold what is being added, kept drawn from the first time each is opened.
  const [panelsOpened, setPanelsOpened] = useState<Kind[]>([]);
  if (PANELS.includes(kind) && !panelsOpened.includes(kind)) setPanelsOpened([...panelsOpened, kind]);
  // The search in the Search and Screening tabs is in the address: starting and clearing it are steps, as in every list.
  const [find, setFindIn] = useQueryState("addFind", parseAsString.withDefault("").withOptions({ scroll: false }));
  const setFind = (next: string) => void setFindIn(next || null, searchHistory(find, next));
  const [recheck, setRecheck] = useState(false);
  // MOCK (mock/model-checks-settled-papers): which reviewers check the settled papers too, by id, where someone chose.
  const [checkFor, setCheckFor] = useState<Record<string, boolean>>({});
  // The source whose row is open, and on which part: the papers taken from it, or what it held and left out.
  const [openSource, setOpenSource] = useState<{ id: string; part: "papers" | "left" | "merged" } | null>(null);
  const [text, setText] = useState("");
  const [writing, setWriting] = useState(false);
  const [scoring, setScoring] = useState(false);

  // What can be added, a page of each at a time. Every kind is read up front, so switching between them moves nothing.
  const typed = useDebouncedValue(find.trim(), 300);
  const searches = useSearchList({ sort: "recent", pageSize: OFFER_PAGE, text: kind === "search" ? typed : "" });
  const collections = useCursorPageAt("offerPage", api.library.collections.listCollections, inWorkspace(workspaceId, {}), OFFER_PAGE);
  const savedCount = useProtectedQuery(api.library.queries.getLibraryCount, inWorkspace(workspaceId, {})).data;
  // The workspace's newest screenings, whose criteria can be copied.
  const screenings = useCursorPageAt("offerPage", api.screening.view.list, inWorkspace(workspaceId, { show: "all" as const, sort: "newest" as const }), OFFER_PAGE);
  // The ones that have included a paper, a page at a time, for the Screening tab: the server pages only those, so a page never comes back empty with more behind it.
  const withIncluded = useCursorPageAt("offerPage", api.screening.view.list, inWorkspace(workspaceId, { show: "all" as const, sort: "newest" as const, included: true as const, ...(kind === "screening" && typed ? { text: typed } : {}) }), OFFER_PAGE);
  const destinations = useCursorPageAt("toPage", api.library.collections.listCollections, inWorkspace(workspaceId, {}), DESTINATION_PAGE);
  // The communities the person reads in, with their collections there: where included papers can go beside their own library.
  const communities = useLibrarySources();
  const create = useWorkspaceAction(api.screening.screenings.create);
  const resume = useWorkspaceMutation(api.screening.screenings.resume);
  const saveChange = useWorkspaceMutation(api.screening.settings.save);
  const readSourceAgain = useWorkspaceMutation(api.screening.living.readSourceAgain);
  const saveToCommunity = useWorkspaceAction(api.screening.settings.saveToCommunity);
  const previewChange = useWorkspaceAction(api.screening.effects.preview);
  const { execute: writeQuestions, credits: writeCredits } = useGenerateScreeningCriteria();
  const share = useSharing((saved?.id ?? "") as Id<"screeningJobs">);
  const tShare = useTranslations("workspaces.share");
  const give = useWorkspaceMutation(api.sharing.guests.add);
  const invite = useWorkspaceAction(api.sharing.invitations.invite);
  // What one PDF's first reading cost when it was added (./sources.tsx says the same before any is).
  // Read up front for the Upload tab too, whose line about it is then there when the tab opens.
  const lookCredits = useProtectedQuery(api.screening.held.pdfLook, inWorkspace(workspaceId, {})).data;
  // MOCK (mock/model-checks-settled-papers): the settled papers, for the switch that has a reviewer added check them too.
  const settledFacts = useSettledFacts(saved?.id);
  const settledPapers = useProtectedQuery(api.screening.paperViews.list, inWorkspace(workspaceId, saved ? { jobId: saved.id as Id<"screeningJobs">, paginationOpts: { numItems: 100, cursor: null } } : "skip")).data?.page;
  const tc2 = useTranslations("screening.check");

  // What a save would do to a running screening, counted by the server for the change as it stands: the lines and the moves both read it.
  // The one test of what is unsaved (./differences.ts): the kept draft, the Settings tab's mark, the bar, the list of changes and the save all go by it.
  const differences = saved && draft ? differencesOf(saved, draft) : [];
  const change = saved && draft ? changeOf(say, saved, draft, differences, recheck) : null;
  const changing = change && Object.keys(change).length > 0 ? JSON.stringify(change) : null;
  const moving = saved && change ? movingOf(saved, change) : null;
  const toCount = moving && Object.keys(moving).length > 0 ? JSON.stringify(moving) : null;
  const counted = useSWR(saved && toCount && workspaceId ? ["screening-preview", saved.id, toCount] : null, () => previewChange({ jobId: saved!.id, change: change! }), { revalidateOnFocus: false });
  // Until the server has counted the change as it now stands, nothing it would do is known: no figure from an earlier change stands in.
  const known = !toCount || counted.data !== undefined;
  // A count that failed is said, with a way to ask again: a save waits for it, since nothing it would do is known.
  const countFailed = Boolean(toCount) && Boolean(counted.error) && counted.data === undefined;
  const preview: Preview = (toCount ? counted.data : undefined) ?? NO_PREVIEW;
  // While the server counts a change, what it would do isn't known: the save waits for it.
  const counting = Boolean(toCount) && (counted.isLoading || counted.isValidating) && !counted.error;

  // A new form waits for whoever makes it, and a screening that is gone, or not shared with the person, is said by the frame its settings open in.
  if (!draft || !origin || (id && !saved)) return id ? null : <ListLoading label={t("loading")} />;

  // Its workspace's members change it. The frame has no Settings tab for anyone else, and the address alone says why.
  if (saved && !open?.canChange) {
    return (
      <ListEmpty icon={Lock} action={<Button asChild variant="outline" size="sm"><NextLink href={overviewHref(saved.id)}>{t("goToOverview")}<ChevronRight /></NextLink></Button>}>
        {t("onlyMembers", { workspace: saved.workspace.name, personal: String(saved.workspace.kind === "personal") })}
      </ListEmpty>
    );
  }

  const fresh = !saved;
  // A new screening is made in the workspace you are in.
  const workspace = saved ? saved.workspace : { name: here?.name ?? t("thisWorkspace") };
  // The credits its models are paid from: its own workspace's.
  const wallet = open?.wallet ?? setup?.credits ?? 0;
  // The workspace's models read so many papers at once: a screening started while another's are reading waits its turn.
  const ahead_ = fresh ? setup?.reading : undefined;
  const set = (patch: Partial<Screening>) => setDraft((d) => ({ ...d, ...patch }));
  const people = peopleOf(draft);
  // Someone invited by email reads papers once they have joined.
  // Who the rule can put on a paper: the people on it and the ones invited by email, those a running screening's invitations wait for among them.
  // The invitations that still wait once this is saved: one marked to be taken back counts no more.
  const pending = saved ? (open?.invited ?? []).filter((one) => !one.email || !(draft.uninviting ?? []).includes(one.email)) : [];
  const { people: joined, invited, each } = readersOf(draft, pending);
  // Whose votes a reviewer may be kept from, counting people taken off whose votes stay (./data.ts `hidingReaders`).
  const hiding = hidingReaders(draft, pending);
  const readers = joined.length + invited;
  // Whether a paper here can be in conflict, and so needs someone to settle it: more than one vote has to settle it.
  const conflicts = draft.rule.settle !== "one" && splitsIn(draft, open?.counts.conflict ?? 0, pending);
  const models = modelsOf(draft);
  // What a wider range of a source promises is found as much as it is to screen: counted in both, so what was merged is never under what it was.
  const found = foundTotal(sources) + (saved ? widenedBy(saved, draft) : 0);
  // What its sources hold, and what a wider range of one of them promises on top: nobody knows how many of those are new until the source is read again.
  const promises = paperTotal(sources) + (saved ? widenedBy(saved, draft) : 0);
  // The most papers its plan gives one screening (null for no limit). Reading stops once the screening holds that many, whatever its sources hold, so nothing is refused for promising more: it holds that many at most (convex/screening/gathering.ts `fill`).
  const most = setup?.limits.papers ?? null;
  const papers = most !== null && promises > most ? most : promises;
  const pdfs = pdfsOf(sources);
  // A running screening's new sources aren't read until the save: what they promise is the most they can bring, and every figure that counts them says "up to". So does one that promises more than the plan's limit.
  // They bring no more than the room the plan has left: reading stops there, so the papers past it are never read nor priced.
  const promisedAll = saved ? promisedBy(saved, draft) : 0;
  const room = most === null ? undefined : Math.max(0, most - (promises - promisedAll));
  const promisedNew = Math.min(promisedAll, room ?? Infinity);
  const upTo = Boolean(promisedNew) || papers < promises;
  // Some of those can come as their PDF, which costs by the page: the figures count each as a paper with an abstract, and the cost says what they leave out.
  const pdfsUnpriced = Boolean(saved && pdfsPromised(saved, draft));
  // What each person reads. A new screening shares all of it out evenly. A running one says what a save would leave each person with: settled papers take nobody new, so the loads can differ.
  const shareSays = (() => {
    if (!joined.length) return undefined;
    // Shared out among everyone the rule counts, people invited by email among them.
    if (fresh && readers === 1) return t("share.readsAll", { you: String(joined[0]!.id === me), name: words.firstName(joined[0]!.name) });
    // Someone invited is given papers once they join: until then the people on it hold every paper, and the share is what it comes to then.
    if (fresh) return invited ? t("share.onceJoined", { count: Math.ceil((papers * each) / readers) }) : t("share.about", { more: "false", count: Math.ceil((papers * each) / readers) });
    const loads = preview.loads ?? (() => { const dealt = joined.map((person) => person.tally?.dealt ?? 0); return { least: Math.min(...dealt), most: Math.max(...dealt) }; })();
    const more = String(Boolean(promisedNew));
    return loads.most - loads.least <= 2 ? t("share.about", { more, count: loads.most }) : t("share.range", { more, least: words.num(loads.least), most: words.num(loads.most) });
  })();
  // The papers each model has still to read: all of them for a new screening, and for a running one the ones still open that it hasn't got to.
  // A model a save just put on it hasn't been given its papers yet (convex/screening/reviewers.ts `enlist`): until it has, what it will read is the papers still open.
  const notDealt = (model: Reviewer) => Boolean(saved && open && !model.tally?.dealt && saved.reviewers.some((one) => one.id === model.id && !one.left));
  const ahead = (model: Reviewer) => (fresh ? readableBy(model.model!, papers, pdfs) : (preview.models[model.id]?.ahead ?? preview.joining[model.id]?.reads ?? (notDealt(model) ? readableBy(model.model!, (open!.counts.waiting ?? 0) + (open!.counts.conflict ?? 0), pdfs) : (model.tally?.waiting ?? 0))) + promisedNew);
  const due = (model: Reviewer) => readingCredits(model.model!, ahead(model), pdfs);
  // A model on it with nothing left to read that it can read: never while the change is counted, never one that is given no PDF it can't read, and never one only being added, which the lines under Changes speak for.
  // Never before the model has been given its papers: just after a save that adds it, it has none yet, and nothing read.
  // What a model has read stands for the screening as saved: a change still being counted doesn't take it away, and its cost takes its place once counted.
  const allRead = (model: Reviewer) => !fresh && papers > 0 && (model.tally?.dealt ?? 0) > 0 && !due(model) && !pdfsMissed(model.model!, pdfs).papers && Boolean(saved?.reviewers.some((one) => one.id === model.id && !one.left));
  // How much of what the models still cost is the papers they are sent as PDFs: said beside the PDFs' pages, where a price a paper times the papers falls short of the total.
  const pdfCost = models.reduce((sum, model) => sum + pdfReadingCredits(model.model!, ahead(model), pdfs), 0);
  // What a save has each model read at once, and pay for: a criterion added to a running screening is answered on the open papers it has read, and a check of the settled papers opens some it had passed over.
  const added = Boolean(saved && draft.criteria.some((criterion) => !saved.criteria.some((one) => one.key === criterion.key)));
  const atOnce = (model: Reviewer) => (saved ? readingCredits(model.model!, preview.models[model.id]?.atOnce ?? 0, pdfs) : 0);
  const reread = models.reduce((sum, model) => sum + atOnce(model), 0);
  // How many settled papers the change would move if they were checked again. They keep their result unless that is asked for.
  const again = saved ? preview.again : 0;
  // What is left to read already holds the papers a change has read again at once (`reread`, shown as a part of it): counted once.
  const cost = models.reduce((sum, model) => sum + due(model), 0);
  const perNew = models.reduce((sum, model) => sum + paperCredits(model.model!), 0);
  // What the last check's papers cost is set by the models saved on the screening, not by an edit not yet saved; while its models are held, they read none of them yet.
  const lastPerNew = saved && !saved.paused ? modelsOf(saved).reduce((sum, model) => sum + paperCredits(model.model!), 0) : 0;
  // A new paper from Zotero can come as its PDF, which a model is sent whole: the price of a new paper says so.
  const pdfsCome = bringsPdfs(growing(draft)) && models.some((model) => takesFiles(model.model!));
  // What keeps its models from reading now: a model added here starts once that is over, and the line says so.
  const heldNow = open?.modelsNow ?? null;
  const lines = saved && changing && known ? effectItems(effectsSay, saved, draft, preview, { me, wallet, waiting: heldNow === "waiting", ...(room === undefined ? {} : { room }), ...(open ? { openNow: open.counts.waiting + open.counts.conflict } : {}) }) : [];
  const moves = saved && changing && known ? preview.moves : [];
  // A model answers criteria: with none it would include every paper it reads.
  // A model excludes only for a must-have it finds unmet: with none it would include every paper.
  const needsCriteria = models.length > 0 && !draft.criteria.some((criterion) => criterion.must);
  const lastCheck = open?.latest ?? null;
  // What its models have cost so far.
  const spentSoFar = saved ? saved.reviewers.reduce((sum, reviewer) => sum + (reviewer.tally?.spent ?? 0), 0) : 0;
  // Invitations to take back on Save, by address.
  // Kept in the draft, with the other unsaved changes: leaving Settings or undoing Discard keeps them too.
  const uninviting = draft.uninviting ?? [];
  const setUninviting = (next: (now: string[]) => string[]) => setDraft((now) => ({ ...now, uninviting: next(now.uninviting ?? []) }));
  // MOCK (mock/model-checks-settled-papers): a reviewer added to a screening with settled papers can check those too.
  // The counts come from the papers here (`useSettledFacts`); the save's preview would count them on the server.
  const joiningIds = new Set(saved ? activeReviewers(draft).filter((one) => !saved.reviewers.some((was) => was.id === one.id && !was.left)).map((one) => one.id) : []);
  const openNow = settledFacts?.open ?? 0;
  const checkable = saved && settledFacts && settledFacts.settled > 0 ? activeReviewers(draft).filter((one) => joiningIds.has(one.id) || checkFor[one.id] !== undefined) : [];
  // Where the change only adds reviewers, settling again from the votes cast changes nothing: what the "again" count holds
  // is the newcomers' missing votes, and the check below is what asks for those.
  const onlyJoining = joiningIds.size > 0 && differences.every((one) => one.field === "reviewers" && one.kind === "added");
  const checks = (reviewer: Reviewer) => checkFor[reviewer.id] ?? (joiningIds.has(reviewer.id) && openNow === 0);
  const checking = checkable.filter(checks);
  // How many of the settled papers one dissenting vote could send back to conflict, under the rule as the save leaves it: worked out with the rule itself on every paper the people settled.
  const sendsBack = (reviewer: Reviewer) => {
    const rule = draft.rule;
    if (reviewer.kind === "model" ? votesAdvise(rule) : rule.settle === "one") return 0;
    return (settledPapers ?? []).filter((paper) => finalResult(paper.result) && !paper.resolved).filter((paper) => {
      const ballots = paper.cast.flatMap((one) => (one.vote ? [{ status: "cast" as const, decision: one.vote.decision, kind: "person" as const }] : []));
      const against: VoteDecision = paper.result === "include" ? "exclude" : "include";
      return settleOn(rule.settle, [...ballots, { status: "cast", decision: against, kind: reviewer.kind }], rule.models) !== paper.result;
    }).length;
  };
  const checkName = (reviewer: Reviewer) => (reviewer.kind === "person" ? words.firstName(reviewer.name) : reviewer.name);
  const checkEdits: Edit[] = checkable.filter((one) => !joiningIds.has(one.id) && checks(one)).map((one) => ({ text: tc2("edit", { name: checkName(one) }), section: "reviewers" as const }));
  const checkLines: EffectLine[] = checking.flatMap((one): EffectLine[] => {
    const count = settledFacts!.settled;
    const back = sendsBack(one);
    return [
      one.kind === "model"
        ? { text: tc2("lineModel", { name: checkName(one), count }), kind: "cost", credits: readingOf(draft, one.model!, count), section: "reviewers" }
        : { text: tc2("linePerson", { name: checkName(one), count }), kind: "mail", section: "reviewers" },
      back ? { text: tc2("lineBack", { name: checkName(one), count: back }), kind: "reopen", section: "reviewers" } : { text: tc2("lineNoMove", { name: checkName(one) }), section: "reviewers" },
    ];
  });
  // The line that said a reviewer would get nothing goes where they check the settled papers, and says so in the warning colour where they don't.
  const nothingFor = (line: EffectLine) => checkable.find((one) => line.section === "reviewers" && line.text.startsWith(one.name) && (line.text.includes("no papers left") || line.text.includes("none goes to them") || line.text.includes("none of those goes")));
  const shownLines: EffectLine[] = [...lines.flatMap((line): EffectLine[] => { const one = nothingFor(line); return !one ? [line] : checks(one) ? [] : [{ ...line, kind: "leave" }]; }), ...checkLines];
  const edits = saved ? [...changesOf(say, saved, draft, differences), ...checkEdits] : [];
  const dirty = edits.length > 0;
  // Paused models read nothing until someone resumes them: their rows and the cost say so.
  const paused = Boolean(saved?.paused && !saved.finishedAt && models.length);
  const unsaved = t("unsaved", { count: edits.length });
  const moved = moves.reduce((sum, move) => sum + move.count - move.hidden, 0);
  // Beside a part's title while it holds an edit that isn't saved.
  const changed = (...sections: EffectSection[]) => (edits.some((edit) => sections.includes(edit.section)) ? <StateChip tone="warning" icon={PenLine} className="ms-1.5 h-5 px-1.5">{t("changed")}</StateChip> : null);
  // A criterion whose question was deleted asks nothing, and leaves its short name no words to fall back to.
  const unasked = draft.criteria.some((criterion) => !criterion.text.trim()) ? { id: "emptyCriterion", text: t("block.emptyCriterion"), section: "criteria" as const, focus: "#criteria textarea[aria-invalid=true]" } : null;
  // What it has to be able to pay for now: all its reading to start, and for a running screening only what the save itself has the models read. What is left to read is paid for as it is read, and stops where the credits do.
  const owed = saved ? reread : cost;
  // What its plan lets one screening have read: so many models. Papers past its limit are never read (`papers`).
  const overModels = setup && models.length > setup.limits.models ? setup.limits.models : null;
  // Papers that are only a PDF none of its reviewers can read: they would wait for a vote nobody casts.
  const orphaned = unreadPdfs({ reviewers: draft.reviewers, sources });
  // What neither starting nor saving can do yet, and the control that fixes it: the reason opens its section and puts the cursor there.
  const lacking: Block[] = [
    // A new screening without a name takes its first source's; a saved one keeps the one it has, and an empty one is refused.
    ...(saved && !draft.name.trim() ? [{ id: "needsName", text: t("block.needsName"), focus: "#screening-name" }] : []),
    ...(unasked ? [unasked] : []),
    ...(needsCriteria ? [{ id: "needsMust", text: draft.criteria.length ? t("block.needsMust", { many: String(models.length > 1) }) : t("block.needsCriterion", { many: String(models.length > 1) }), section: "criteria" as const, focus: draft.criteria.length ? "#criteria [role=radiogroup] button" : "#new-criterion" }] : []),
    ...(overModels !== null ? [{ id: "overModels", text: t("block.overModels", { count: overModels }), section: "reviewers" as const }] : []),
    ...(orphaned ? [{ id: "orphaned", text: t("block.orphaned", { many: String(models.length > 1), count: orphaned }), section: "reviewers" as const, focus: "#add-person" }] : []),
    // Credits short is said where the models are and where the cost is: either one fixes it.
    ...(owed > wallet && fresh ? [{ id: "creditsShort", text: t("block.creditsShort", { credits: words.creditsOf(owed - wallet) }), section: "cost" as const, focus: "#add-credits" }] : []),
  ];
  const holdUp = saved ? (lacking[0] ?? null) : null;
  // How many votes each reviewer has cast: what a row's chips open.
  const votesOf = (reviewer: Reviewer) => reviewer.tally?.cast ?? 0;
  const wasOn = (reviewer: Reviewer) => Boolean(saved?.reviewers.some((one) => one.id === reviewer.id && !one.left));
  // The papers a model got to and couldn't read: it has read everything else.
  const unreadBy = (reviewer: Reviewer) => reviewer.tally?.failed ?? 0;
  const unreadText = (count: number) => t("unread", { count });
  // A new screening's sources are still being read: every count of its papers is of what has been read so far, and says so.
  // Sources a change took out of the early read are still going while their papers are taken away: it reads on once they are gone (convex/screening/screenings.ts `rewind`).
  const reading = fresh && (sources.some((source) => source.read?.state === "waiting" || source.read?.state === "reading") || Boolean(earlyScreening?.going));
  const soFar = String(reading);
  // The screening's own figures, said once for the whole screening and never on a source: what its sources merged and left out, and how far it is from its plan's limit.
  const full = most !== null && promises >= most;
  const footEl = (
    <>
      <div className={cn(SOURCE_GRID, "bg-muted/40 py-2.5")}>
        <span className="text-sm font-medium">{t("papers.total")}</span>
        <span className="max-sm:hidden" />
        <span className="text-xs tabular-nums max-sm:hidden sm:text-end">{words.num(Math.max(0, found - promises))}</span>
        <span className="text-xs tabular-nums max-sm:hidden sm:text-end">{words.num(leftTotal(sources))}</span>
        <span className="text-sm font-semibold tabular-nums text-primary sm:text-end"><AnimatedNumber value={papers} /></span>
        <span className="max-sm:hidden" />
      </div>
      {/* The line holds its place from the first frame, its words hidden until the plan's limit is known: nothing under the table moves when it arrives. */}
      <div className="flex min-h-14 flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div className="min-w-0 space-y-1.5">
          <p className={cn("text-xs text-muted-foreground", most === null && "invisible")}>{most === null ? "\u00a0" : t.rich("papers.limit", { full: String(full), named: String(Boolean(plan.name)), plan: plan.name, most: words.num(most), n: () => <AnimatedNumber value={papers} /> })}</p>
          <Meter value={most === null ? 0 : papers} max={most ?? 1} className="w-64 max-w-full" fill={full ? "bg-warning" : "bg-primary"} />
        </div>
        {/* A screening that is full on a plan that can grow is offered the bigger one. */}
        {full && !plan.paid ? <Button asChild size="sm"><NextLink href="/pricing">{tc("upgrade")}</NextLink></Button> : null}
      </div>
    </>
  );
  // The PDFs it was handed, each read once as it was added, which the workspace paid for then.
  const handedPdfs = fresh ? sources.reduce((sum, source) => sum + (source.set?.kind === "pdf" ? baseTotal(source) : 0), 0) : 0;
  // Why it can't start yet. It may start with no papers, and wait for them. While a source is still being read nobody knows how many papers it starts with, or what its models will cost: it starts once they are all read.
  // What stops Start: the same as Save, and a new screening needs a reviewer and its papers read too.
  const problems: Block[] = fresh ? [
    ...(!activeReviewers(draft).length ? [{ id: "addReviewer", text: t("block.addReviewer"), section: "reviewers" as const, focus: "#add-person" }] : []),
    ...lacking,
    ...(reading ? [{ id: "reading", text: t("block.reading"), section: "papers" as const, wait: true as const }] : []),
  ] : lacking;
  // Things to fix, not to wait for: papers still arriving are a wait, said as one.
  const fixes = problems.filter((one) => !one.wait);
  // Each part says what in it stops the start, once Start has been pressed. Short of credits is said from the first: it is the one thing a field can't show.
  // Start or Save pressed while something stops it: every part says what, and the first is brought into view with the cursor on what fixes it.
  const showProblems = (first: Block) => {
    setTried(true);
    const target = (first.focus ? document.querySelector<HTMLElement>(first.focus) : null) ?? (first.section ? document.getElementById(first.section) : null);
    target?.focus({ preventScroll: true });
    // The window's scroll is the outside system. It moves once the messages have grown in (Section's 0.2s): a part growing during a smooth scroll stops it.
    window.setTimeout(() => target?.scrollIntoView({ block: "center", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }), 220);
  };
  const problemsIn = (section: NonNullable<Block["section"]>) => fixes.filter((one) => one.section === section && (tried || one.section === "cost")).map((one) => ({ id: one.id ?? one.text, text: one.text }));

  // A source is what the server reads it from (`set`), under the name its list gave it. What it holds is what the list counted; what it leaves out and what another source already has are known once it is read.
  const addSource = (offer: Offer) =>
    setDraft((d) => {
      if (d.sources.some((source) => source.ref === offer.ref)) return d;
      return { ...d, sources: [...d.sources, sourceFrom(offer)] };
    });
  // A source picked from a list opens to which of its papers are taken.
  const pick = (offer: Offer) => {
    if (offer.total > 1) setOpenSource({ id: `new:${offer.ref}`, part: "papers" });
    addSource(offer);
  };
  const patchSource = (sourceId: string, patch: Partial<Source> | ((source: Source) => Partial<Source>)) =>
    setDraft((d) => ({ ...d, sources: d.sources.map((source) => (source.id === sourceId ? { ...source, ...(typeof patch === "function" ? patch(source) : patch) } : source)) }));

  // A criterion decides unless it is marked as nice to have: an inclusion criterion that excludes nothing is a surprise.
  const addCriterion = (question: string, more: { short?: string; terms?: string[] } = {}) =>
    setDraft((d) => {
      const clean = question.trim();
      // However it comes, typed, imported, copied or written: never a question twice, never past the most a screening has.
      if (!clean || d.criteria.length >= MAX_QUESTIONS || d.criteria.some((criterion) => criterion.text.toLowerCase() === clean.toLowerCase())) return d;
      const made = criterionFrom(clean, more);
      return withCriteria(d, [...d.criteria, made], { ...d.scoring.points, [made.key]: [1, 0, 0] });
    });
  // A patch can be worked out from the criterion as it stands when it applies, never from an earlier render: two keystrokes before a render must not read the first's.
  const patchCriterion = (criterionKey: string, patch: Partial<Criterion> | ((now: Criterion) => Partial<Criterion>)) => setDraft((d) => ({ ...d, criteria: d.criteria.map((criterion) => (criterion.key === criterionKey ? { ...criterion, ...(typeof patch === "function" ? patch(criterion) : patch) } : criterion)) }));
  // Another screening's criteria are read when they are asked for, and added to the ones here with their points.
  // Several at once say so when the list has no room for all of them.
  const addCriteria = (questions: { text: string; short?: string; terms?: string[] }[]) => {
    const fresh = [...new Set(questions.map((one) => one.text.trim().toLowerCase()).filter((text) => text && !draft.criteria.some((criterion) => criterion.text.toLowerCase() === text)))];
    if (fresh.length > MAX_QUESTIONS - draft.criteria.length) toast(t("criteria.full", { count: MAX_QUESTIONS }));
    questions.forEach((one) => addCriterion(one.text, { ...(one.short ? { short: one.short } : {}), ...(one.terms ? { terms: one.terms } : {}) }));
  };
  const copyCriteria = async (one: { id: Id<"screeningJobs"> }) => {
    if (!workspaceId) return;
    const other = await convex.query(api.screening.view.get, { workspaceId, jobId: one.id });
    if (!other) return;
    if (other.criteria.filter((criterion) => !draft.criteria.some((own) => own.text.toLowerCase() === criterion.text.toLowerCase())).length > MAX_QUESTIONS - draft.criteria.length) toast(t("criteria.full", { count: MAX_QUESTIONS }));
    setDraft((d) => {
      const mine = other.criteria.filter((criterion) => !d.criteria.some((own) => own.text.toLowerCase() === criterion.text.toLowerCase())).slice(0, Math.max(0, MAX_QUESTIONS - d.criteria.length));
      return withCriteria(d, [...d.criteria, ...mine.map(({ key: theirs, text: question, short, must, note, terms }) => ({ key: `new:${hash(question)}:${theirs}`, text: question, short, must, terms, addedAt: Date.now(), ...(note ? { note } : {}) }))], { ...Object.fromEntries(mine.map((criterion) => [`new:${hash(criterion.text)}:${criterion.key}`, [criterion.points.yes, criterion.points.no, criterion.points.unclear] as [number, number, number]])), ...d.scoring.points });
    });
  };
  const copyable = screenings.items.filter((one) => one.id !== id && one.criteria > 0).slice(0, 8);
  // Writing more costs credits, so it waits for a question to write from and for room on the list.
  const cantWrite = !draft.question.trim() ? t("criteria.needQuestion") : draft.criteria.length >= MAX_QUESTIONS ? t("criteria.full", { count: MAX_QUESTIONS }) : null;
  // A model writes yes-or-no criteria from the research question, each with a short name and the words to mark for whoever votes.
  const writeCriteria = async () => {
    setWriting(true);
    try {
      const written = await writeQuestions({ researchQuestion: draft.question, existingQuestions: draft.criteria.map((criterion) => criterion.text) });
      addCriteria(written.criteria);
      if (!written.criteria.length) toast(t("toast.nothingWritten"));
    } catch (error) {
      // What the provider said is for the logs: the person is told what happened and what to do.
      console.error("[screening] Criteria couldn't be written", getErrorMessage(error, ""));
      showStyledToast("error", t("toast.notWritten"));
    } finally {
      setWriting(false);
    }
  };

  const addReviewer = (reviewer: Reviewer) =>
    setDraft((d) => {
      // Someone put back on keeps the votes they cast and their place in the reading. A model whose votes were thrown out starts its reading over.
      const back = d.reviewers.find((one) => one.id === reviewer.id || (one.kind === "model" && reviewer.kind === "model" && one.model && reviewer.model && modelKey(one.model) === modelKey(reviewer.model)));
      const reviewers = back ? d.reviewers.map((one) => (one === back ? { ...one, left: undefined } : one)) : [...d.reviewers, { ...reviewer, addedAt: fresh ? d.createdAt : Date.now() }];
      // Someone invited by email counts: the rule waits for them as for anyone on it.
      const here_ = reviewers.filter((one) => !one.left && one.kind === "person").length;
      return {
        ...d,
        reviewers,
        // A reviewer is no longer someone it is only shared with to look at.
        viewers: d.viewers?.filter((one) => one.id !== reviewer.id),
        // Two people on every paper is how a review is usually screened: a new screening takes that up when its second person is added.
        ...(fresh && reviewer.kind === "person" && here_ === 2 && d.rule.each === "1" && d.rule.settle !== "one" ? { rule: { ...d.rule, each: "2" as const } } : {}),
      };
    });
  // On a running screening a removed reviewer, source or criterion stays in its list until the save, struck through, with Keep to put it back.
  // On a new one it goes at once, and the toast can put it back where it was.
  const undoable = (what: string, back: () => void) => toast(t("toast.removed", { name: what }), { action: { label: t("toast.undo"), onClick: back } });
  const removeReviewer = (reviewer: Reviewer) => {
    const at = draft.reviewers.findIndex((one) => one.id === reviewer.id);
    const resolver = draft.rule.resolver;
    setDraft((d) => {
      const kept_ = saved?.reviewers.some((one) => one.id === reviewer.id) ? d.reviewers.map((one) => (one.id === reviewer.id ? { ...one, left: Date.now() } : one)) : d.reviewers.filter((one) => one.id !== reviewer.id);
      const left = kept_.filter((one) => !one.left && one.kind === "person" && !one.email);
      return { ...d, reviewers: kept_, rule: { ...d.rule, resolver: left.some((one) => one.id === d.rule.resolver) ? d.rule.resolver : (left[0]?.id ?? d.createdBy) } };
    });
    if (!wasOn(reviewer)) undoable(reviewer.name, () => setDraft((d) => ({ ...d, reviewers: insertAt(d.reviewers, at, reviewer), rule: { ...d.rule, resolver } })));
  };
  // A reviewer kept on settles conflicts again if they did before.
  const keepReviewer = (reviewer: Reviewer) => setDraft((d) => ({ ...d, reviewers: d.reviewers.map((one) => (one.id === reviewer.id ? { ...one, left: undefined, discarded: saved?.reviewers.find((was) => was.id === one.id)?.discarded } : one)), rule: saved?.rule.resolver === reviewer.id ? { ...d.rule, resolver: reviewer.id } : d.rule }));
  const removeSource = (source: Source) => {
    const at = draft.sources.findIndex((one) => one.id === source.id);
    setDraft((d) => ({ ...d, sources: d.sources.filter((one) => one.id !== source.id) }));
    if (!saved?.sources.some((one) => one.id === source.id)) undoable(source.name, () => setDraft((d) => ({ ...d, sources: insertAt(d.sources, at, source) })));
  };
  const keepSource = (source: Source) => setDraft((d) => ({ ...d, sources: inSavedOrder([...d.sources, source], saved?.sources ?? []) }));
  const removeCriterion = (criterion: Criterion) => {
    const at = draft.criteria.findIndex((one) => one.key === criterion.key);
    const points = draft.scoring.points[criterion.key] ?? [1, 0, 0];
    setDraft((d) => withCriteria(d, d.criteria.filter((one) => one.key !== criterion.key), d.scoring.points));
    if (!saved?.criteria.some((one) => one.key === criterion.key)) undoable(criterionName(effectsSay, criterion), () => setDraft((d) => withCriteria(d, insertAt(d.criteria, at, criterion), { ...d.scoring.points, [criterion.key]: points })));
  };
  const keepCriterion = (criterion: Criterion) => setDraft((d) => withCriteria(d, inSavedOrder([...d.criteria, criterion], saved?.criteria ?? []), { ...d.scoring.points, [criterion.key]: saved?.scoring.points[criterion.key] ?? [1, 0, 0] }));
  // What each list shows: on a running screening, what saving would remove stays in its place.
  const sourceRows = saved ? inSavedOrder([...draft.sources, ...saved.sources.filter((one) => !draft.sources.some((source) => source.id === one.id))], saved.sources).map((source) => ({ source, gone: !draft.sources.some((one) => one.id === source.id) })) : sources.map((source) => ({ source, gone: false }));
  const criterionRows = saved ? inSavedOrder([...draft.criteria, ...saved.criteria.filter((one) => !draft.criteria.some((criterion) => criterion.key === one.key))], saved.criteria).map((criterion) => ({ criterion, gone: !draft.criteria.some((one) => one.key === criterion.key) })) : draft.criteria.map((criterion) => ({ criterion, gone: false }));
  // Someone invited to vote is a row from the save that invited them on, as the People dialog lists them, until they join: the saved screening holds them as an invitation, not a reviewer. Removing the row is a change like any other: it waits for Save, and the save takes the invitation back.
  const invitedRows = (saved ? (open?.invited ?? []) : []).flatMap((one) => (one.email && !draft.reviewers.some((reviewer) => reviewer.email?.toLowerCase() === one.email!.toLowerCase()) ? [{ reviewer: invitedReviewer(one.email, 0), gone: uninviting.includes(one.email), invitation: true, undelivered: Boolean(one.undelivered), expiresAt: one.expiresAt }] : []));
  const reviewerRows = [...draft.reviewers.filter((reviewer) => !reviewer.left || wasOn(reviewer)).map((reviewer) => ({ reviewer, gone: Boolean(reviewer.left), invitation: false, undelivered: false, expiresAt: undefined as number | undefined })), ...invitedRows];

  const failed = (error: unknown) => showStyledToast("error", getErrorMessage(error, t("toast.failed")));
  const start = async () => {
    if (busy) return;
    setBusy(true);
    setRefused(null);
    const name = draft.name.trim() || draft.sources[0]?.name || t("untitled");
    try {
      // People from outside the workspace are given it, or invited to it, once it is there to share: to vote, or to look. Its models wait for them, so no paper meant for them is settled first.
      const guests = activeReviewers(draft).filter((one) => one.kind === "person" && one.guest).length;
      const voters = guests > 0;
      const { jobId } = await create({ ...setupOf(say, { ...draft, name }), ...(readNow ? { draft: readNow.jobId } : {}), ...(voters ? { hold: true, guests } : {}) });
      // From here the screening exists: whatever fails after, the person is taken to it, and told what is left to do there.
      const outside = [...activeReviewers(draft).filter((one) => one.kind === "person" && one.guest).map((one) => ({ one, role: "editor" as const })), ...(draft.viewers ?? []).map((one) => ({ one, role: "viewer" as const }))];
      const sent = await Promise.allSettled(outside.map(({ one, role }) => (one.email ? invite({ kind: "screening", id: jobId, email: one.email, role }) : give({ kind: "screening", id: jobId, personId: one.id as Id<"users">, role }))));
      const refused = outside.flatMap(({ one }, at) => (sent[at]!.status === "rejected" ? [{ one, why: (sent[at] as PromiseRejectedResult).reason as unknown }] : []));
      // A voting guest who couldn't be invited leaves the models held: they would settle papers that wait for that person. One message says who, why, and what to do, in that order.
      const votersMissing = refused.some(({ one }) => outside.find((each) => each.one === one)?.role === "editor");
      const names = words.listed(refused.map(({ one }) => one.name));
      if (refused.length) showStyledToast("error", voters && votersMissing ? t("toast.guestsHeld", { names }) : t("toast.notAdded", { names }), { description: getErrorMessage(refused[0]!.why, t("toast.failed")) });
      if (voters && !votersMissing) await resume({ jobId, quiet: true }).catch(() => showStyledToast("error", t("toast.modelsHeld")));
      flushSync(() => setSent(draft));
      keep(key, () => undefined);
      // The form, every step taken in it, is left out of the way back: Back from the new screening returns to the page before the form, never to a form already sent (./address.ts `leaveBehind`).
      // It opens at its top. Left to the router, the page scrolled to where its tabs begin, under the sticky header, with its progress cut off.
      leaveBehind(window.location.pathname, (how) => {
        router[how](overviewHref(jobId), { scroll: false });
        window.scrollTo({ top: 0 });
      });
    } catch (error) {
      setRefused(getErrorMessage(error, t("toast.notStarted")));
      setBusy(false);
    }
  };
  const save = async () => {
    if (!saved || !id || !change || busy || counting || countFailed) return;
    // MOCK (mock/model-checks-settled-papers): a save with a reviewer checking the settled papers saves nothing and shows the check under way.
    const checker = checking[0];
    if (checker) {
      setCheckFor({});
      keep(key, () => undefined);
      router.push(checkHref(overviewHref(id), "reading", { id: checker.id, kind: checker.kind, name: checkName(checker), ...(checker.model ? { model: checker.model.id } : {}) }));
      return;
    }
    setBusy(true);
    try {
      // The save is checked before anything goes out: an invitation, a guest's place or a community's collection is never given for a save that is then refused.
      if (workspaceId) await convex.query(api.screening.settings.checkChange, { workspaceId, jobId: saved.id as Id<"screeningJobs">, change });
      // People from outside the workspace join by sharing: a reviewer as a guest who votes.
      // Someone with an invitation already waiting (an earlier try of this save, before a reload too) isn't invited again: the server's list of waiting invitations says who.
      const waiting = new Set((open?.invited ?? []).filter((one) => !one.undelivered).flatMap((one) => one.email?.toLowerCase() ?? []));
      const outside = activeReviewers(draft).filter((one) => one.kind === "person" && one.guest && !saved.reviewers.some((was) => was.id === one.id && !was.left) && !(one.email && waiting.has(one.email.toLowerCase())));
      // Sent before the save, so the papers it settles wait for whoever is invited (lib/screening/project.ts).
      const send = (some: typeof outside) => Promise.allSettled(some.map((one) => (one.email ? share.invite(one.email) : share.give(one.id as Id<"users">))));
      // The invitations taken back go after the new ones, so no paper settles between them without the newcomer. Where the guest places are full, the first invitation sent again takes them back in its own step and frees their places, for it and the rest.
      let sent = await send(outside);
      if (uninviting.length) {
        const again = outside.filter((_, at) => sent[at]!.status === "rejected");
        const first = again.find((one) => one.email);
        if (first) {
          const [took] = await Promise.allSettled([share.invite(first.email!, uninviting)]);
          const rest = await send(again.filter((one) => one !== first));
          const retried = (one: (typeof outside)[number]) => (one === first ? took! : rest[again.filter((other) => other !== first).indexOf(one)]!);
          sent = sent.map((one, at) => (one.status === "rejected" ? retried(outside[at]!) : one));
        }
        const takeBack = async () => {
          await Promise.all(uninviting.map((email) => share.uninvite(email)));
          // Taken back now: a save tried again doesn't take them back twice.
          setUninviting(() => []);
        };
        // A member given it by name can't take an invitation's place in its own step: the invitations go first and free theirs.
        if (again.length && !first) { await takeBack(); const retried = await send(again); sent = sent.map((one, at) => (one.status === "rejected" ? retried[again.indexOf(outside[at]!)]! : one)); }
        // Those not taken back by an invitation are taken back once everyone is invited: with one refused, they wait with it, so no paper settles without its replacement.
        else if (sent.every((one) => one.status === "fulfilled")) await takeBack();
      }
      // Someone who couldn't be invited stays in the draft, and nothing else is saved yet: saving again tries them again.
      const refused = outside.flatMap((one, at) => (sent[at]!.status === "rejected" ? [{ one, why: (sent[at] as PromiseRejectedResult).reason as unknown }] : []));
      if (refused.length) {
        // Who couldn't be invited, and what the server said about the first of them.
        showStyledToast("error", t("toast.notInvited", { names: words.listed(refused.map(({ one }) => one.name)) }), { description: getErrorMessage(refused[0]!.why, t("toast.failed")) });
        return;
      }
      // A community's collection is checked, or made, there before the save.
      if (change.saveTo?.kind === "libraryCollection" || change.saveTo?.kind === "newLibraryCollection") await saveToCommunity({ jobId: saved.id, change });
      else if (changing) await saveChange({ jobId: saved.id, change });
      // The page stays where it is: Changes keeps what the save did until the next edit.
      setLastSave({ edits, lines: shownLines, moves });
      setRecheck(false);
      keep(key, () => undefined);
      // What the save did to the papers is said with it, so a count that changed elsewhere is no surprise.
      toast(t("toast.saved"), { description: moves.length ? movesText(effectsSay, moves) : undefined, action: <NextLink data-button href={overviewHref(id)}>{t("goToOverview")}</NextLink> });
    } catch (error) {
      failed(error);
    } finally {
      setBusy(false);
    }
  };
  const discard = () => {
    const was = kept;
    setRecheck(false);
    setCheckFor({});
    keep(key, () => undefined);
    toast(t("toast.discarded"), { action: { label: t("toast.undo"), onClick: () => keep(key, () => was) } });
  };

  // What each tab offers, a page at a time: the workspace's saved searches, its library and collections, and the included papers of its other screenings.
  const taken_ = (ref: string) => draft.sources.some((source) => source.ref === ref);
  // A search reads as the History page shows it: its query with the terms marked, or "No query", and the filters it ran with.
  const searchOf = new Map([...(picked ? [picked] : []), ...searches.items].map((search) => [`search:${search.id}`, search]));
  const searchLook = (offer: Offer) => {
    const search = searchOf.get(offer.ref);
    return search ? { label: <QueryText query={search.query} />, trail: <FadeRow as="span" scrolls className="block min-w-0"><FilterChips filters={search} size="compact" singleLine /></FadeRow> } : {};
  };
  const offered: { rows: Offer[]; pager?: Pager; loading: boolean } =
    kind === "search"
      ? { rows: [...(picked && searches.page === 1 && !typed ? [searchOffer(picked, tc("noQuery"))] : []), ...searches.items.filter((search) => search.id !== picked?.id).map((search) => searchOffer(search, tc("noQuery")))], pager: searches, loading: searches.isLoading }
      : kind === "collection"
        ? { rows: [...(collections.page === 1 ? [{ ref: "saved", name: t("offer.allSaved"), detail: t("offer.library"), total: savedCount ?? 0, set: { kind: "saved" as const } }] : []), ...collections.items.map((one) => ({ ref: `collection:${one._id}`, name: one.name, detail: "", total: one.itemCount, set: { kind: "collection" as const, collectionId: one._id } }))], pager: collections, loading: collections.isLoading || savedCount === undefined }
        : { rows: withIncluded.items.filter((one) => one.id !== id).map((one) => ({ ref: `screening:${one.id}`, name: words.includedIn(one.name), detail: one.finishedAt ? t("offer.finished") : t("offer.running"), total: one.counts.include, set: { kind: "screening" as const, jobId: one.id } })), pager: withIncluded, loading: withIncluded.isLoading };
  const importable = draft.sources.flatMap((source) => (source.questions ?? []).filter((question) => !draft.criteria.some((criterion) => criterion.text.toLowerCase() === question.trim().toLowerCase())).map((question) => ({ question, source })));
  const importSearches = new Set(importable.map(({ source }) => source.id)).size;
  const suggested = draft.name || draft.sources[0] ? words.includedIn(draft.name || draft.sources[0]!.name) : t("includedPapers");
  // A started screening's own collection already holds what it has included: it is a collection like the others, which can be renamed.
  const ownCollection = saved?.destination.kind === "new" || saved?.destination.kind === "collection" ? saved.destination : null;
  const onOwn = Boolean(ownCollection) && draft.destination.kind === ownCollection?.kind && draft.destination.collection === ownCollection?.collection;
  // The name of the collection picked, under its row: a new one is named.
  const nameField = (label: string, placeholder: string) => (
    <div className="flex flex-col gap-1.5 px-4 pb-3 ps-11">
      <label htmlFor="collection-name" className="text-xs font-medium text-muted-foreground">{label}</label>
      <Textarea id="collection-name" rows={1} value={draft.destination.name} onKeyDown={oneLine} onChange={(event) => set({ destination: { ...draft.destination, name: unbroken(event.target.value) } })} placeholder={placeholder} className="min-h-9 max-w-md resize-none bg-card py-2 text-sm field-sizing-content" />
    </div>
  );
  const another = { ...draft.destination, kind: "new" as const, name: "", collection: undefined };
  const onAnother = draft.destination.kind === "new" && !onOwn;
  // Every place the included papers can go, all at once: its own collection or a new one first, the ones there are, and nowhere last.
  const ownName = ownCollection ? words.collectionName(saved!) : undefined;
  const places = [
    ...(ownCollection ? [<Destination key="own" on={onOwn} onPick={() => set({ destination: { ...ownCollection, prune: draft.destination.prune } })} icon={ownName ? undefined : Folder} name={ownName ? <CollectionName name={ownName} count={words.count("papers", open?.counts.include ?? 0)} /> : t("goes.itsCollection")} facts={ownName ? undefined : <Chip>{words.count("papers", open?.counts.include ?? 0)}</Chip>} />] : []),
    <Destination key="new" on={onAnother} onPick={() => { if (!onAnother) set({ destination: another }); }} icon={FolderPlus} name={t("goes.newCollection")} below={onAnother ? nameField(t("goes.collectionName"), suggested) : null} />,
    // The workspace's collections are read after the page: two rows hold their place, and the list slides to its length.
    ...(destinations.isLoading ? [<ListRowsSkeleton key="loading" rows={2} height={57} label={t("papers.loadingList")} />] : []),
    ...destinations.items.filter((collection) => collection._id !== ownCollection?.collection).map((collection) => (
      <Destination key={collection._id} on={draft.destination.collection === collection._id} onPick={() => set({ destination: { ...draft.destination, kind: "collection", name: collection.name, collection: collection._id } })} name={t.rich("goes.addTo", { verb: addToVerb, name: () => <CollectionName name={collection.name} count={words.count("papers", collection.itemCount)} /> })} />
    )),
    <Destination key="none" on={draft.destination.kind === "none"} onPick={() => set({ destination: { ...draft.destination, kind: "none", collection: undefined } })} icon={Ban} name={t("goes.nowhere")} facts={<Chip>{t("goes.kept")}</Chip>} />,
  ];
  // Every source excluded papers can leave: the switch takes them out of each of them.
  const prunable = draft.sources.filter(prunes);
  // In a community: one of the person's collections there that they can change, or a new one of theirs.
  const there = draft.destination.kind === "community" ? draft.destination.community : undefined;
  const community = communities.libraries.find((one) => one.libraryId === there?.libraryId) ?? communities.libraries[0];
  const toCommunity = (libraryId: string, collection = "new", name = "") => set({ destination: { ...draft.destination, kind: "community", name, collection: undefined, community: { libraryId, collection, private: there?.private ?? true, requestId: there?.requestId || crypto.randomUUID() } } });
  const toOwn = () => set({ destination: ownCollection ? { ...ownCollection, prune: draft.destination.prune } : { kind: "new", name: "", prune: draft.destination.prune } });
  const theirs = (communities.contents.find((one) => one.libraryId === community?.libraryId)?.rows ?? []).filter((row) => (row.what === "yours" || (row.what !== "library" && row.access === "editor")) && "readerCollection" in row.source && row.source.readerCollection);
  const communityPlaces = community ? [
    <Destination
      key="new"
      on={there?.collection === "new"}
      onPick={() => { if (there?.collection !== "new") toCommunity(community.libraryId); }}
      icon={FolderPlus}
      name={t("goes.newCollection")}
      below={there?.collection === "new" ? (
        <div className="flex flex-wrap items-end gap-x-4 gap-y-2 px-4 pb-3 ps-11">
          <div className="flex min-w-48 max-w-md flex-1 flex-col gap-1.5">
            <label htmlFor="community-collection-name" className="text-xs font-medium text-muted-foreground">{t("goes.collectionName")}</label>
            <Textarea id="community-collection-name" rows={1} value={draft.destination.name} maxLength={LIBRARY_COLLECTION_NAME_MAX} onKeyDown={oneLine} onChange={(event) => set({ destination: { ...draft.destination, name: unbroken(event.target.value) } })} placeholder={communityCollectionName(say, { ...draft, destination: { ...draft.destination, name: "" } })} className="min-h-9 resize-none bg-card py-2 text-sm field-sizing-content" />
          </div>
          <label className="flex h-9 items-center gap-2 text-sm">
            <Lock className="size-3.5 text-muted-foreground" />
            {t("goes.private")}
            <Switch checked={there.private} onCheckedChange={(next) => set({ destination: { ...draft.destination, community: { ...there, private: next } } })} aria-label={t("goes.keepPrivate")} />
          </label>
        </div>
      ) : null}
    />,
    ...theirs.map((row) => {
      const collection = "readerCollection" in row.source ? (row.source.readerCollection ?? "") : "";
      return <Destination key={collection} on={there?.collection === collection} onPick={() => toCommunity(community.libraryId, collection, row.label)} name={t.rich("goes.addTo", { verb: addToVerb, name: () => <CollectionName name={row.label} icon={row.private ? Lock : Folder} count={words.count("papers", row.records)} /> })} />;
    }),
    // One it was sent to that the community no longer lists among the first, or that is its own already.
    ...(there && there.collection !== "new" && !theirs.some((row) => "readerCollection" in row.source && row.source.readerCollection === there.collection) ? [<Destination key={there.collection} on onPick={() => {}} icon={draft.destination.name ? undefined : Folder} name={draft.destination.name ? t.rich("goes.addTo", { verb: addToVerb, name: () => <CollectionName name={draft.destination.name} icon={there.private ? Lock : Folder} /> }) : t("goes.addToIts")} />] : []),
  ] : [];

  // The summary beside the form: one line for each part, which opens it.
  const resolver = joined.find((person) => person.id === draft.rule.resolver) ?? joined[0];
  const destinationName = draft.destination.kind === "none" ? t("goes.nowhere") : draft.destination.kind === "new" && !draft.destination.name && !draft.name ? t("goes.newCollection") : (words.collectionName(draft) ?? t("goes.aCollection"));
  const musts = draft.criteria.filter((criterion) => criterion.must).length;
  const reviewersNow = inOrder(activeReviewers(draft), me);
  // Who reviews it, counted: people, those invited and not joined yet, and models.
  const whoCounts = [joined.length ? words.count("people", joined.length) : "", invited ? t("summary.invited", { count: invited }) : "", models.length ? words.count("models", models.length) : ""].filter(Boolean);
  // `unset`: a part left empty that the screening can start without. It gets no tick, which would read as done.
  const summary: Array<{ id: string; label: string; value: string; problem: boolean; unset?: boolean; aside?: ReactNode }> = [
    { id: "papers", label: t("part.papers"), value: papers ? t("summary.papers", { state: upTo ? "upTo" : reading ? "soFar" : "none", papers, sources: draft.sources.length }) : reading ? t("block.reading") : t("summary.noPapers"), problem: problems.some((one) => one.section === "papers" && !one.wait), unset: !papers && !reading },
    { id: "criteria", label: t("part.criteria"), value: draft.criteria.length ? t("summary.criteria", { count: draft.criteria.length, musts }) : t("summary.noCriteria"), problem: problems.some((one) => one.section === "criteria"), unset: !draft.criteria.length },
    {
      id: "reviewers",
      label: t("part.reviewers"),
      value: whoCounts.length ? format.list(whoCounts, { type: "unit", style: "short" }) : t("summary.nobody"),
      problem: problems.some((one) => one.section === "reviewers" || one.section === "cost"),
      aside: reviewersNow.length ? (
        <Faces reviewers={reviewersNow} me={me} max={4} mark="size-6" />
      ) : null,
    },
    // The same words as the rule's chip on the screening's pages (./workspace.tsx), with who settles its conflicts.
    { id: "decided", label: t("part.decided"), value: draft.rule.settle === "one" || !conflicts ? settleSays(words, draft, pending) : (modelsAdvise(draft.rule, each, models.length) ? (decided: string) => t("summary.withAdvice", { decided }) : (decided: string) => decided)(t("summary.decided", { rule: settleSays(words, draft, pending, open?.counts.conflict ?? 0), you: String(!resolver || resolver.id === me), name: resolver ? words.firstName(resolver.name) : "" })), problem: false },
    { id: "goes-to", label: t("part.goesTo"), value: destinationName, problem: false },
  ];

  const body = (
    <>
      {copied ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-border-subtle bg-inset px-4 py-2.5 text-sm sm:px-6">
          <Copy className="size-4 shrink-0 text-muted-foreground" />
          <span className="min-w-0 flex-1">{t.rich("filledFrom", { name: copied.name, b: (chunks) => <span className="font-medium">{chunks}</span> })}</span>
          <Button asChild variant="ghost" size="sm" className="h-7 text-xs"><NextLink href={overviewHref(copied.id)}>{t("openIt")}<ChevronRight /></NextLink></Button>
        </div>
      ) : null}
      {/* Where the summary follows the form instead of standing beside it, its list of the form's parts is a long way down: the parts are one line of links over the form. */}
      <nav aria-label={t("partsNav")} className="border-b border-border-subtle px-4 py-2.5 sm:px-6 @6xl:hidden">
        {/* The parts wrap onto a second line on a phone: run sideways, the last one's name was cut, and three people never read it. */}
        <div className="flex flex-wrap items-center gap-1.5">
          {summary.map((line) => (
            <JumpLink key={line.id} to={line.id} className="flex h-7 items-center gap-1.5 rounded-full bg-foreground/[0.06] px-3 text-xs font-medium text-muted-foreground outline-none transition-colors hover:bg-foreground/10 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50">
              {line.problem ? <TriangleAlert aria-label={saved ? t("neededToSave") : t("neededToStart")} className={cn("size-3.5 shrink-0", tried ? "ink-destructive" : "ink-warning")} /> : null}
              {line.label}
            </JumpLink>
          ))}
        </div>
      </nav>
      {/* The summary sits beside the form only where that leaves the form's rows room to stay on one line each; below that it follows the form. */}
      <div className="grid @6xl:grid-cols-[minmax(0,1fr)_24rem] @7xl:grid-cols-[minmax(0,1fr)_26rem]">
        <div className="min-w-0 space-y-10 p-4 sm:p-6">
          {elsewhere ? (
            <Panel className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 text-sm">
              <span className="min-w-0 flex-1">{t("elsewhere", { named: String(Boolean(elsewhere.name)), name: words.quoted(elsewhere.name), workspace: elsewhere.workspace })}</span>
              <Button asChild size="sm" variant="outline"><a href={elsewhere.href}>{t("goOnThere")}</a></Button>
            </Panel>
          ) : null}
          <section id="name" className={cn("grid gap-4 @3xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]", BELOW_HEADER)}>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="screening-name" className="flex h-5 items-center text-xs font-medium text-muted-foreground">{t("name.label")}{changed("name")}</label>
              <Input id="screening-name" aria-invalid={tried && Boolean(saved) && !draft.name.trim()} aria-describedby={tried && saved && !draft.name.trim() ? "screening-name-problem" : undefined} value={draft.name} onKeyDown={oneLine} onChange={(event) => set({ name: event.target.value })} placeholder={draft.sources[0]?.name ?? t("name.placeholder")} maxLength={200} className="h-10 py-2 text-base font-semibold placeholder:font-normal placeholder:text-muted-foreground" />
              {/* A saved screening keeps a name: said at the field once Save is pressed without one. */}
              {tried && saved && !draft.name.trim() ? <p id="screening-name-problem" role="alert" className="flex items-start gap-1.5 text-sm font-medium ink-destructive"><TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />{t("block.needsName")}</p> : null}
            </div>
            <div className="flex flex-col gap-1.5">
              <span className="flex h-5 items-center gap-1">
                <label htmlFor="research-question" className="text-xs font-medium text-muted-foreground">{t.rich("name.question", { optional: (chunks) => <span className="font-normal">{chunks}</span> })}</label>
                <Help title={t("name.questionTitle")} facts={<HelpFact>{t("name.optional")}</HelpFact>}>{t("name.questionHelp")}</Help>
              </span>
              <Input id="research-question" maxLength={2000} value={draft.question} onKeyDown={oneLine} onChange={(event) => set({ question: event.target.value })} placeholder={t("name.questionPlaceholder")} className="h-10 py-2 text-sm" />
            </div>
          </section>

          <Section
            id="papers"
            title={t("part.papers")}
            problems={problemsIn("papers")}
            help={<><Help title={t("part.papers")} facts={<><HelpFact>{t("papers.upToSources", { count: MAX_SOURCES })}</HelpFact><HelpFact>{words.t("removed.merged")}</HelpFact></>}><p>{t("papers.helpFrom")}</p><p>{t("papers.helpRead")}</p><p>{t("papers.helpLeft")}</p></Help>{changed("papers")}</>}
            aside={
              <>
                {/* What the sources held, what of that can't be screened, what two of them both held, and what is left. */}
                {reading ? <Chip><Spinner className="size-3" />{t("papers.stillReading")}</Chip> : null}
                {/* A running screening's papers open on its Papers page, under the same name the summary gives them. */}
                {saved && papers ? (
                  <LinkChip href={papersHref(saved.id)} tone="primary">{t.rich("papers.link", { upTo: String(upTo), count: papers, n: () => <AnimatedNumber value={papers} /> })}</LinkChip>
                ) : saved ? (
                  <Chip className="bg-primary/12 font-medium text-primary">{t.rich("papers.link", { upTo: String(upTo), count: papers, n: () => <AnimatedNumber value={papers} /> })}</Chip>
                ) : (
                  <Chip className="bg-primary/12 font-medium text-primary">{t.rich("papers.toScreen", { n: () => <AnimatedNumber value={papers} /> })}</Chip>
                )}
              </>
            }
          >
            <div className="grid items-start gap-4">
              {/* A copy made outside the workspace of the one it copies starts with no sources: that one's stay where they are. */}
              {sourcesLeft ? <p className="flex items-start gap-2 text-sm text-muted-foreground"><FileText aria-hidden className="mt-0.5 size-4 shrink-0" /><span>{t("papers.sourcesLeft", { workspace: copied!.workspace.name })}</span></p> : null}
              <div className="min-w-0 space-y-3">
                {/* The list and what stands in for it when it is empty are different heights: the frame around them slides from one to the other. */}
                <AutoHeight>
                {sourceRows.length ? (
                  <div className={cn(LIST, "bg-card")}>
                    <div className={cn(SOURCE_GRID, "py-2 text-xs font-medium text-muted-foreground max-sm:hidden")}>
                      <span>{t("papers.columnSource")}</span><span>{t("papers.columnRange")}</span><span className="text-end">{t("papers.columnDuplicates")}</span><span className="text-end">{t("papers.columnLeftOut")}</span><span className="text-end">{t("papers.columnToScreen")}</span><span />
                    </div>
                    <AnimatePresence initial={false}>
                      {sourceRows.map(({ source, gone }) => {
                        const Icon = kindIcon(source.kind);
                        const open = openSource?.id === source.id && !gone ? openSource.part : null;
                        const isOpen = open === "papers";
                        const toggle = (part: "papers" | "left" | "merged") => setOpenSource(open === part ? null : { id: source.id, part });
                        // What it held and doesn't take: a PDF source's files that can't be screened, a file's records with no title, the DOIs that weren't found.
                        const leftOut = leftOf(source);
                        // While the screening reads it, the row says only that: what it takes and leaves out isn't known yet.
                        const unread = source.read?.state === "reading" || source.read?.state === "waiting";
                        // A screening finished while it read a source stopped reading it: the row says what it took, and that reopening reads on.
                        const busy = unread && !saved?.finishedAt;
                        const halted = unread && saved?.finishedAt ? t("papers.stoppedFinished") : null;
                        const stopped = source.read?.state === "failed";
                        const link = linkHere(source);
                        // What it held at the start and what its checks found add up to its total. Each says how many of its own were duplicates: papers another source already had, or that it lists twice itself.
                        const grew = grown(source);
                        const grewDoubled = (source.updates ?? []).reduce((sum, update) => sum + update.duplicates, 0);
                        const grewText = t("papers.grew", { count: grew, doubled: grewDoubled });
                        const doubled = Math.min(source.duplicates, taken(source) - grew);
                        // On a running screening the name opens the papers it brought; where it lives opens from the icon beside it.
                        const own = saved?.sources.some((one) => one.id === source.id) ? saved.id : null;
                        // The papers it has brought stay in the screening whatever its range becomes (convex/screening/settings.ts): the range can only take more of it, and says so.
                        const heldRange = (one: Source) => {
                          const was = saved?.sources.find((kept) => kept.id === one.id);
                          if (!was) return undefined;
                          const range: [number, number] = was.scope === "range" ? was.range : [1, Math.max(1, baseTotal(was))];
                          return { range, note: t("papers.rangeHeld", { first: words.num(range[0]), last: words.num(range[1]) }) };
                        };
                        // The part of it that is read, which is also where that is changed. The plan's limit is the screening's, said once under the table, never on a source.
                        const holds = heldBy(source);
                        const rangeText = source.scope === "range" ? t("papers.rangeSome", { first: words.num(source.range[0]), last: words.num(source.range[1]), total: words.num(baseTotal(source)) }) : holds === null ? t("papers.rangeDeep") : t("papers.rangeAll", { total: words.num(holds) });
                        const range = baseTotal(source) > 1 ? (
                          <button type="button" aria-expanded={isOpen} onClick={() => toggle("papers")} className="inline-flex items-center gap-0.5 rounded-sm text-start text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50">
                            {rangeText}<ChevronDown aria-hidden className={cn("size-3 transition-transform duration-200", isOpen && "rotate-180")} />
                          </button>
                        ) : <span className="text-muted-foreground">{rangeText}</span>;
                        const nameEl = (
                          <div className="flex min-w-0 items-center gap-1">
                            {gone ? (
                              <p className="truncate text-sm font-medium text-muted-foreground line-through max-sm:line-clamp-2 max-sm:whitespace-normal">{source.name}</p>
                            ) : own && keptOf(source) ? (
                              <NextLink href={papersHref(own, { source: source.id })} className={cn(INLINE_LINK, "truncate text-sm max-sm:line-clamp-2 max-sm:whitespace-normal")}>{source.name}</NextLink>
                            ) : link ? (
                              <a href={link.href} target="_blank" rel="noreferrer" className="flex min-w-0 items-center gap-1.5 rounded text-sm font-medium outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/50">
                                <span className="truncate max-sm:line-clamp-2 max-sm:whitespace-normal">{source.name}</span>
                                <ExternalLink aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
                                <span className="sr-only">{t("papers.newTab")}</span>
                              </a>
                            ) : (
                              <p className="truncate text-sm font-medium max-sm:line-clamp-2 max-sm:whitespace-normal">{source.name}</p>
                            )}
                            {own && keptOf(source) > 0 && link && !gone ? (
                              <TooltipHint label={t("where.open", { where: link.where })}>
                                <a href={link.href} target="_blank" rel="noreferrer" aria-label={t("where.openNewTab", { where: link.where })} className="flex size-6 shrink-0 items-center justify-center rounded text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50"><ExternalLink className="size-3.5" /></a>
                              </TooltipHint>
                            ) : null}
                          </div>
                        );
                        // What else is true of it, where something is.
                        const chipsEl = source.read?.filed || grew > 0 || stopped || (source.set?.kind === "pdf" && !own) || source.filters?.length || source.facts?.length || (draft.living && GROWS.includes(source.kind)) ? (
                          <div className="flex flex-wrap gap-1.5">
                            {source.read?.filed ? <Chip icon={FileText}>{t("papers.readAsPdf", { count: source.read.filed })}</Chip> : null}
                            {grew > 0 && own ? (
                              <LinkChip href={papersHref(own, { source: source.id, ...((source.updates?.length ?? 0) === 1 ? { added: String(source.updates![0]!.at) } : { sort: "added" }) })} tone="primary" icon={RefreshCw}>{grewText}</LinkChip>
                            ) : grew > 0 ? (
                              <StateChip tone="primary" icon={RefreshCw}>{grewText}</StateChip>
                            ) : draft.living && GROWS.includes(source.kind) ? <Chip icon={RefreshCw}>{t("papers.checkedEvery", { every: draft.living.every })}</Chip> : null}
                            {stopped ? <StateChip tone="destructive" icon={TriangleAlert}>{source.read!.read ? t("papers.stoppedAfter", { read: source.read!.read, total: words.num(source.total) }) : t("papers.couldntBeRead")}</StateChip> : null}
                            {source.set?.kind === "pdf" && !own ? <PdfFacts batch={source.set.batch} /> : null}
                            {source.filters?.map((filter) => <Chip key={filter}>{filter}</Chip>)}
                            {source.facts?.map((fact) => (/not in the index/.test(fact) ? <Chip key={fact}>{fact}</Chip> : <Chip key={fact} icon={Check}>{fact}</Chip>))}
                          </div>
                        ) : null;
                        // Each count opens its list where the server has read the source; before that it is a plain figure.
                        const chevron = (part: "left" | "merged") => <ChevronDown aria-hidden className={cn("size-3 transition-transform duration-200", open === part && "rotate-180")} />;
                        const mergedEl = busy ? null : doubled > 0 && taken(source) ? (
                          <button type="button" aria-expanded={open === "merged"} disabled={!rowOf(source)} onClick={() => toggle("merged")} className="inline-flex items-center gap-0.5 rounded-sm outline-none enabled:hover:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring/50">{words.num(doubled)}{rowOf(source) ? chevron("merged") : null}</button>
                        ) : <span className="text-muted-foreground">0</span>;
                        const leftEl = busy ? null : leftOut && rowOf(source) ? (
                          <button type="button" aria-expanded={open === "left"} onClick={() => toggle("left")} className="inline-flex items-center gap-0.5 rounded-sm ink-warning outline-none hover:opacity-80 focus-visible:ring-2 focus-visible:ring-ring/50">{words.num(leftOut)}{chevron("left")}</button>
                        ) : leftOut ? <span className="ink-warning">{words.num(leftOut)}</span> : <span className="text-muted-foreground">0</span>;
                        const countEl = busy ? <><Spinner className="inline size-3.5" /><span className="sr-only">{t("papers.readingSource")}</span></> : own && keptOf(source) ? <NextLink href={papersHref(own, { source: source.id })} className="rounded-sm outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/50">{words.num(keptOf(source))}</NextLink> : words.num(keptOf(source));
                        // One row of the table: on a phone its figures go under its name, each with its column's name.
                        const row = (
                          <div className={cn(SOURCE_GRID, "py-2.5 transition-colors", gone && TONE.warning.panel)}>
                            <div className="flex min-w-0 items-start gap-3">
                              <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-foreground/[0.06] text-foreground"><Icon className="size-4" /></span>
                              <div className="min-w-0 flex-1 space-y-1 self-center">
                                {nameEl}
                                {gone ? <div className="flex"><StateChip tone="warning" icon={Trash2}>{t("papers.removedOnSave")}</StateChip></div> : null}
                                {halted ? <p className="flex items-start gap-1.5 text-xs text-muted-foreground"><Clock aria-hidden className="mt-0.5 size-3.5 shrink-0" />{halted}</p> : null}
                                {gone ? null : chipsEl}
                                {stopped && !gone ? <p className="text-xs text-destructive">{t(`papers.failed.${source.read!.failureCode ?? "unread"}`)}</p> : null}
                              </div>
                            </div>
                            {gone ? <span className="max-sm:hidden sm:col-span-4" /> : (
                              <div className="max-sm:col-span-2 max-sm:flex max-sm:flex-wrap max-sm:items-baseline max-sm:gap-x-4 max-sm:gap-y-1 max-sm:ps-12 sm:contents">
                                <span className="text-xs tabular-nums"><span className="text-muted-foreground sm:hidden">{t("papers.columnRange")} </span>{range}</span>
                                <span className="text-xs tabular-nums sm:text-end"><span className="text-muted-foreground sm:hidden">{t("papers.columnDuplicates")} </span>{mergedEl}</span>
                                <span className="text-xs tabular-nums sm:text-end"><span className="text-muted-foreground sm:hidden">{t("papers.columnLeftOut")} </span>{leftEl}</span>
                                <span className={cn("text-sm font-semibold tabular-nums sm:text-end", keptOf(source) || busy ? "text-primary" : "text-muted-foreground")}><span className="text-xs font-normal text-muted-foreground sm:hidden">{t("papers.columnToScreen")} </span>{countEl}</span>
                              </div>
                            )}
                            <span className="flex justify-end gap-1 max-sm:col-start-2 max-sm:row-start-1">
                              {gone ? (
                                <Button variant="ghost" size="sm" className="h-8 shrink-0" onClick={() => keepSource(source)}><Undo2 />{t("papers.keep")}</Button>
                              ) : (
                                <>
                                  {stopped && (own || rowOf(source)) ? <Button variant="ghost" size="sm" className="h-8 shrink-0" onClick={() => void readSourceAgain({ sourceId: own ? (source.id as Id<"screeningSources">) : rowOf(source)!.sourceId }).catch(failed)}><RefreshCw />{t("papers.readAgain")}</Button> : null}
                                  <TooltipHint label={t("papers.remove", { name: source.name })}>
                                    <Button variant="ghost" size="icon" className="size-8 shrink-0 text-muted-foreground" aria-label={t("papers.remove", { name: source.name })} onClick={() => removeSource(source)}><Trash2 /></Button>
                                  </TooltipHint>
                                </>
                              )}
                            </span>
                          </div>
                        );
                        return (
                          <motion.div key={source.id} initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.3, ease: EASE }} className={cn("overflow-hidden", DIVIDED_ROW)}>
                            {/* What arrives once it is read (a line of counts under the bar on a phone, a chip) slides the row open rather than pushing the rows under it. */}
                            <AutoHeight>
                            {row}
                            </AutoHeight>
                            <AnimatePresence initial={false}>
                              {open ? (
                                <motion.div key="scope" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.3, ease: EASE }} className="overflow-hidden">
                                  {/* The row's two parts are different heights: going from one to the other slides. */}
                                  <AutoHeight>
                                  {open === "left" ? (
                                    <div className="pb-4 ps-16 pe-4 max-sm:ps-4">
                                      {/* Each row says why it was left out, and the section's "?" says the rule: the list needs no words of its own. */}
                                      {rowOf(source) ? <LeftOut {...rowOf(source)!} total={leftOut} dois={source.kind === "dois"} onList={own ? undefined : (file, from, to) => {
                                        const patch = { set: { kind: "dois" as const, file }, ...(source.name.includes(from) ? { name: source.name.replace(from, to) } : {}) };
                                        if (early) setCarried({ from: held, to: JSON.stringify(drafted.map((one) => sourceOf(one.id === source.id ? { ...one, ...patch } : one))), read: early });
                                        patchSource(source.id, patch);
                                      }} /> : null}
                                    </div>
                                  ) : open === "merged" ? (
                                    <div className="pb-4 ps-16 pe-4 max-sm:ps-4">
                                      {rowOf(source) ? <Merged {...rowOf(source)!} total={doubled} open={own} sources={sources} /> : null}
                                    </div>
                                  ) : (
                                  <div className="space-y-4 pb-4 ps-16 pe-4 max-sm:ps-4">
                                    <PaperScope
                                      search={source.kind === "search"}
                                      page={false}
                                      scope={source.scope}
                                      onScope={(scope) => patchSource(source.id, { scope: scope === "all" ? "all" : "range" })}
                                      range={source.range}
                                      onRange={(range) => patchSource(source.id, { range })}
                                      total={baseTotal(source)}
                                      held={heldRange(source)}
                                      label={t("papers.of", { name: source.name })}
                                      summary={null}
                                    />
                                    {source.set?.kind === "pdf" && !own ? <div className="border-t border-border-subtle pt-3"><PdfFiles batch={source.set.batch} total={baseTotal(source)} /></div> : null}
                                    {/* A range of a Zotero source is counted in the order its papers were added there, which holds from one read to the next. */}
                                    {source.kind === "zotero" && source.scope === "range" ? <Chip icon={Clock}>{t("papers.zoteroOrder")}</Chip> : null}
                                  </div>
                                  )}
                                  </AutoHeight>
                                </motion.div>
                              ) : null}
                            </AnimatePresence>
                          </motion.div>
                        );
                      })}
                    </AnimatePresence>
                    {footEl}
                  </div>
                ) : (
                  <EmptyNote>{t("summary.noPapers")}</EmptyNote>
                )}
                </AutoHeight>
              </div>

              {handoffProblem ? <p role="alert" className="rounded-2xl bg-warning/10 px-4 py-2.5 text-sm ink-warning">{t("papers.handoffGone")}</p> : null}
              {/* What can be added sits in a well of its own, under its own title: it never looks like what is already in. */}
              <Panel className="@container min-w-0 space-y-3">
                <h3 className="text-sm font-semibold">{t("papers.addFrom")}</h3>
                <Tabs value={kind} onValueChange={(next) => { void setKind(next as Kind); setFind(""); }} className="gap-3">
                  {/* Every kind is in view: on a narrow screen the tabs go onto a second row rather than scroll out of sight under a bar. */}
                  <div className="rounded-[1.375rem] bg-card ring-1 ring-border-subtle">
                  <TabsList id="add-papers" aria-label={t("papers.addFrom")} className="h-auto w-full flex-wrap justify-start gap-1 bg-transparent p-1 group-data-[orientation=horizontal]/tabs:h-auto">
                    {KINDS.map((one) => (
                      <TabsTrigger key={one.id} value={one.id} className="h-8 flex-none rounded-full px-3 text-xs text-muted-foreground data-[state=active]:bg-primary/15 data-[state=active]:text-primary data-[state=active]:shadow-none data-[state=active]:ring-1 data-[state=active]:ring-primary/40 dark:data-[state=active]:bg-primary/15 dark:data-[state=active]:text-primary">
                        <one.icon className="size-3.5" />{t(`kind.${one.id}`)}
                      </TabsTrigger>
                    ))}
                  </TabsList>
                  </div>
                  <TabsContent value={kind}>
                    {/* The tabs are different heights: the frame slides from one to the next, and what is under it moves with it. */}
                    <AutoHeight>
                    {/* A tab that holds what is being added (a file and its columns, pasted DOIs, picked collections) stays drawn once opened, hidden while another is: going to another tab and back loses none of it. */}
                    {panelsOpened.includes("upload") ? <div hidden={kind !== "upload"}><UploadTab sources={draft.sources} onAdd={pick} {...(lookCredits === undefined ? {} : { lookCredits })} /></div> : null}
                    {panelsOpened.includes("dois") ? <div hidden={kind !== "dois"}><DoiTab sources={draft.sources} onAdd={pick} /></div> : null}
                    {panelsOpened.includes("zotero") ? <div hidden={kind !== "zotero"}><ZoteroTab sources={draft.sources} onAdd={pick} /></div> : null}
                    {panelsOpened.includes("evidenceLibrary") ? <div hidden={kind !== "evidenceLibrary"}><CommunityTab sources={draft.sources} onAdd={pick} /></div> : null}
                    {PANELS.includes(kind) ? null : (
                    <div className="space-y-2">
                      {/* A search is found by its words and a screening by its name. The library's collections are few enough to page through. */}
                      {kind !== "collection" ? (
                        <ListSearch value={find} onChange={(event) => setFind(event.target.value)} placeholder={t(`find.${kind as "search" | "screening"}`)} aria-label={t("papers.findSource")} className={SEARCH_PILL} />
                      ) : null}
                      {/* While a list is read, and while it runs to more than a page, it keeps a page's height, so a short last page moves nothing under it. A list that turns out shorter slides to its own height. */}
                      <AutoHeight>
                      <div className={cn("divide-y divide-border-subtle", offered.pager?.isStale && STALE_ROWS)} style={{ minHeight: offered.loading || offered.pager?.hasPages ? OFFER_PAGE * 57 : undefined }}>
                        {offered.loading && !offered.rows.length ? <ListRowsSkeleton rows={OFFER_PAGE} height={57} label={t("papers.loadingList")} /> : null}
                        {offered.rows.map((offer) => { const search = searchOf.get(offer.ref); const row = { offer, ...searchLook(offer), icon: kindIcon(offer.set.kind), added: taken_(offer.ref), href: linkHere(offer)?.href }; return search ? <SearchOfferRow key={offer.ref} {...row} search={search} onAdd={(filters) => pick(filters.length ? { ...offer, filters } : offer)} /> : <OfferRow key={offer.ref} {...row} onAdd={() => pick(offer)} />; })}
                        {!offered.rows.length && !offered.loading ? <p className="px-4 py-6 text-center text-sm text-muted-foreground">{typed ? t("papers.noneByName") : kind === "screening" ? (here?.kind === "personal" ? t("papers.noneOwnIncluded") : t("papers.noneIncluded", { workspace: workspace.name })) : kind === "search" ? t("papers.noSearches") : t("papers.nothingHere")}</p> : null}
                      </div>
                      {offered.pager?.hasPages ? <CommandCenterPagination className="pt-1" currentPage={offered.pager.page} itemLabel={kind === "search" ? t("papers.pagerSearches") : kind === "collection" ? t("papers.pagerCollections") : kind === "screening" ? t("papers.pagerScreenings") : t("papers.pagerSources")} steps={{ canPrevious: offered.pager.canPrevious, canNext: offered.pager.canNext, onPrevious: offered.pager.previous, onNext: offered.pager.next, offset: offered.pager.offset, shown: offered.pager.items.length, ...(kind === "search" ? { total: searches.total, pageCount: searches.pageCount } : {}) }} /> : null}
                      </AutoHeight>
                    </div>
                    )}
                    </AutoHeight>
                  </TabsContent>
                </Tabs>
              </Panel>

              {/* A living screening: its sources are checked again on a schedule, and only what is new is screened. */}
              <div id="new-papers" className={cn(LIST, BELOW_HEADER, "min-w-0 bg-card")}>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
                  <p className="flex min-w-48 flex-1 items-center gap-1 text-sm font-medium">
                    {t("living.title")}
                    <Help title={t("living.title")} facts={<><HelpFact>{t("living.factFixed")}</HelpFact><HelpFact>{t("living.factEmail")}</HelpFact><HelpFact icon={Coins}>{t("living.factCharge")}</HelpFact></>}>{t("living.help")}</Help>
                    {changed("new-papers")}
                  </p>
                  {/* Where no source can gain papers there is nothing to check: no schedule is offered, and the line under says why. One already set can still be turned off. */}
                  {draft.sources.length && !growing(draft).length && !draft.living ? null : <Segmented
                    label={t("living.check")}
                    value={draft.living?.every ?? "off"}
                    onChange={(next) => set({ living: next === "off" ? undefined : { every: next, next: Date.now() + EVERY_MS[next] } })}
                    options={[{ id: "off" as const, label: t("living.off") }, ...(["day", "week", "month"] as const).map((id) => ({ id, label: words.t(`every.${id}`) }))]}
                  />}
                </div>
                {draft.sources.length && !growing(draft).length && !draft.living ? (
                  <p className="bg-inset px-4 py-2.5 text-sm text-muted-foreground">{t("living.noneGrow")}</p>
                ) : draft.living ? (
                  growing(draft).length ? (
                    <div className="flex flex-wrap gap-1.5 bg-inset px-4 py-2.5">
                      <Chip icon={RefreshCw}>{growing(draft).length === draft.sources.length ? t("living.checksAll", { count: draft.sources.length }) : t("living.checksSome", { count: draft.sources.length, growing: growing(draft).length })}</Chip>
                      <Chip icon={Clock}>{saved?.finishedAt ? t("living.finished") : saved?.living ? t("living.nextCheck", { day: words.day(draft.living.next) }) : fresh ? t("living.firstCheck", { day: words.day(draft.living.next) }) : t("living.firstOnSave")}</Chip>
                      {models.length ? <Chip icon={Coins}>{t("living.perNew", { credits: words.creditsOf(perNew), pdf: String(pdfsCome) })}</Chip> : null}
                    </div>
                  ) : (
                    <p className="bg-warning/10 px-4 py-2.5 text-sm ink-warning">{draft.sources.length ? t("living.noneGrow") : t("living.addToCheck")}</p>
                  )
                ) : null}
              </div>
            </div>
          </Section>

          <Section
            id="criteria"
            problems={problemsIn("criteria")}
            className="@container/criteria"
            title={t("part.criteria")}
            help={<><Help title={t("criteria.helpTitle")} facts={<><HelpFact>{t("criteria.factPeople")}</HelpFact><HelpFact>{t("criteria.factModels")}</HelpFact></>}>{t("criteria.help")}</Help>{changed("criteria")}</>}
            aside={
              <span className="flex items-center gap-1">
                <span className="flex flex-wrap items-center justify-end gap-1 @max-[40rem]/criteria:hidden">
                  {importable.length ? (
                    <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => addCriteria(importable.map(({ question }) => ({ text: question })))}>
                      <ListChecks />{t("criteria.import", { count: importable.length, searches: importSearches })}
                    </Button>
                  ) : null}
                  {copyable.length ? (
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild><Button variant="ghost" size="sm" className="fade-enter h-7 text-xs"><Copy />{t("criteria.copyFrom")}<ChevronDown /></Button></DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-80">
                        <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">{t("criteria.copyAdds")}</DropdownMenuLabel>
                        {copyable.map((one) => (
                          <DropdownMenuItem key={one.id} onSelect={() => copyCriteria(one)}>
                            <span className="min-w-0 flex-1 truncate">{one.name}</span>
                            <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{words.count("criteria", one.criteria)}</span>
                          </DropdownMenuItem>
                        ))}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  ) : null}
                  <TooltipHint label={writing ? undefined : (cantWrite ?? undefined)}>
                    <span tabIndex={cantWrite && !writing ? 0 : -1} className="inline-flex rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring/50">
                      <Button variant="ghost" size="sm" className="h-7 text-xs" disabled={writing || Boolean(cantWrite)} onClick={writeCriteria}><AiIcon working={writing} />{t("criteria.write")}<ButtonCredits credits={writeCredits} /></Button>
                    </span>
                  </TooltipHint>
                </span>
                {/* Where the section's line is too short for them beside its title, the three are one menu: none wraps onto a line of its own. */}
                <DropdownMenu>
                  <TooltipHint label={t("criteria.more")}>
                    <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" className="size-8 text-muted-foreground @[40rem]/criteria:hidden" aria-label={t("criteria.actions")}><MoreHorizontal /></Button></DropdownMenuTrigger>
                  </TooltipHint>
                  <DropdownMenuContent align="end" className="w-72">
                    {importable.length ? <DropdownMenuItem onSelect={() => addCriteria(importable.map(({ question }) => ({ text: question })))}><ListChecks />{t("criteria.import", { count: importable.length, searches: importSearches })}</DropdownMenuItem> : null}
                    {/* Why it can't be pressed goes under the label, and the icon stays on the label's line. */}
                    <DropdownMenuItem disabled={writing || Boolean(cantWrite)} onSelect={writeCriteria} className="items-start"><span className="flex h-5 shrink-0 items-center"><AiIcon working={writing} /></span><span className="min-w-0 flex-1">{t("criteria.write")}<ButtonCredits credits={writeCredits} />{cantWrite ? <span className="block text-xs text-muted-foreground">{cantWrite}</span> : null}</span></DropdownMenuItem>
                    {copyable.length ? (
                      <>
                        <DropdownMenuSeparator />
                        <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">{t("criteria.copyCriteriaFrom")}</DropdownMenuLabel>
                        {copyable.map((one) => (
                          <DropdownMenuItem key={one.id} onSelect={() => copyCriteria(one)}>
                            <span className="min-w-0 flex-1 truncate">{one.name}</span>
                            <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{words.count("criteria", one.criteria)}</span>
                          </DropdownMenuItem>
                        ))}
                      </>
                    ) : null}
                  </DropdownMenuContent>
                </DropdownMenu>
              </span>
            }
          >
            <div className={cn(LIST, "bg-card")}>
              <AnimatePresence initial={false}>
                {criterionRows.map(({ criterion, gone }, i) => (
                  <motion.div key={criterion.key} initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.3, ease: EASE }} className={cn("overflow-hidden", DIVIDED_ROW)}>
                    {/* A criterion is its question, with what it is (must-have or nice to have) beside it, then each of its parts under it with its name: nothing sits beside the question but the choice that goes with it, so no column stands taller than the others. */}
                    {/* A criterion taken off shrinks to its struck-out line, and kept grows back, as a row comes and goes: what is under it slides, never jumps. */}
                    <AutoHeight>
                    <div className={cn("flex items-start gap-x-3 px-4 py-3 transition-colors", gone && TONE.warning.panel)}>
                      <span className="mt-2 w-4 shrink-0 text-xs tabular-nums text-muted-foreground">{words.num(i + 1)}</span>
                      {gone ? (
                        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
                          <p className="min-w-0 flex-1 basis-60 py-1.5 text-sm text-muted-foreground line-through">{criterion.text}</p>
                          <StateChip tone="warning" icon={Trash2}>{t("papers.removedOnSave")}</StateChip>
                          <Button variant="ghost" size="sm" className="h-8 shrink-0" onClick={() => keepCriterion(criterion)}><Undo2 />{t("papers.keep")}</Button>
                        </div>
                      ) : (
                        <div className="min-w-0 flex-1 space-y-3">
                          <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
                            <Textarea rows={1} value={criterion.text} onChange={(event) => patchCriterion(criterion.key, ((text) => (now: Criterion) => ({ text, short: isNamed(now) ? now.short : shortOf(text) }))(event.target.value))} aria-label={t("criteria.criterion", { n: i + 1 })} aria-invalid={!criterion.text.trim() || undefined} maxLength={CRITERION_LENGTH} placeholder={t("criteria.questionPlaceholder")} className="min-h-9 min-w-0 flex-1 basis-64 resize-none py-1.5 text-sm font-medium field-sizing-content" />
                            <span className="flex shrink-0 items-center gap-2 max-sm:max-w-full max-sm:flex-wrap">
                              <Segmented wraps label={t("criteria.is", { n: i + 1 })} value={criterion.must ? "must" : "nice"} onChange={(next) => patchCriterion(criterion.key, { must: next === "must" })} options={[{ id: "must", label: t("criteria.must") }, { id: "nice", label: t("criteria.nice") }]} />
                              <TooltipHint label={t("papers.remove", { name: criterionName(effectsSay, criterion) })}>
                                <Button variant="ghost" size="icon" className="size-8 shrink-0 text-muted-foreground" aria-label={t("papers.remove", { name: criterionName(effectsSay, criterion) })} onClick={() => removeCriterion(criterion)}><Trash2 /></Button>
                              </TooltipHint>
                            </span>
                          </div>
                          <CriterionPart id={`guidance-${criterion.key}`} label={t("criteria.guidanceLabel")} hint={t("criteria.guidanceHint", { models: String(models.length > 0) })}>
                            <Textarea id={`guidance-${criterion.key}`} rows={1} value={criterion.note ?? ""} onChange={(event) => patchCriterion(criterion.key, { note: event.target.value || undefined })} aria-label={t("criteria.guidanceFor", { n: i + 1 })} maxLength={GUIDANCE_LENGTH} placeholder={t("criteria.guidancePlaceholder")} className="min-h-8 resize-none py-1.5 text-sm field-sizing-content" />
                          </CriterionPart>
                          {/* Two short fields side by side where there is room, one under the other on a phone. Side by side they share their rows, so a name whose line wraps never sets one field lower than the other. */}
                          <div className="grid gap-x-4 gap-y-3 @2xl/criteria:grid-cols-2 @2xl/criteria:grid-rows-[auto_auto] @2xl/criteria:gap-y-1">
                            <CriterionPart paired id={`short-${criterion.key}`} label={t("criteria.shortName")} hint={t("criteria.shortNameHint", { count: SHORT_NAME_LENGTH })}>
                              <ShortName id={`short-${criterion.key}`} criterion={criterion} n={i + 1} onChange={(short) => patchCriterion(criterion.key, { short })} />
                            </CriterionPart>
                            <CriterionPart paired id={`words-${criterion.key}`} label={t("criteria.wordsLabel")} hint={t("criteria.wordsHint", { count: MAX_TERMS })}>
                              <MarkedWords id={`words-${criterion.key}`} criterion={criterion} n={i + 1} onChange={(terms) => patchCriterion(criterion.key, { terms })} />
                            </CriterionPart>
                          </div>
                        </div>
                      )}
                    </div>
                    </AutoHeight>
                  </motion.div>
                ))}
                {/* Criteria being written hold the room about five of them take, from the press of the button: what is under the list moves once, under the hand that pressed, and hardly again when they arrive. */}
                {writing ? <motion.div key="writing" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.3, ease: EASE }} className={cn("overflow-hidden", DIVIDED_ROW)}><p className="flex min-h-[17.5rem] items-center justify-center gap-2 px-4 py-4 text-sm text-muted-foreground"><AiIcon working className="size-4" />{t("criteria.writing")}</p></motion.div> : null}
                {/* The line a list with nothing in it shows grows in as its last row shrinks away, as a row does. */}
                {!criterionRows.length && !writing ? <motion.div key="none" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.3, ease: EASE }} className={cn("overflow-hidden", DIVIDED_ROW)}><p className="flex items-center gap-2 px-4 py-4 text-sm text-muted-foreground">{t("criteria.none")}</p></motion.div> : null}
              </AnimatePresence>
              {/* The question wraps as it is written, so it reads whole; Enter adds it. */}
              {/* A question already on the list, or one past the most a screening has, isn't taken: the field keeps it and says why, never clearing what was written. */}
              {(() => {
                const repeated = draft.criteria.some((criterion) => criterion.text.toLowerCase() === text.trim().toLowerCase());
                const full = draft.criteria.length >= MAX_QUESTIONS;
                const refused = repeated || full;
                return (
              <form className="px-4 py-2.5" onSubmit={(event) => { event.preventDefault(); if (refused) return; addCriterion(text); setText(""); }}>
                <div className="flex items-start gap-2">
                <Textarea id="new-criterion" aria-invalid={tried && needsCriteria && !draft.criteria.length} rows={1} value={text} maxLength={CRITERION_LENGTH} onKeyDown={(event) => { if (event.key === "Enter" && !event.nativeEvent.isComposing) { event.preventDefault(); event.currentTarget.form?.requestSubmit(); } }} onChange={(event) => setText(unbroken(event.target.value))} placeholder={t("criteria.newPlaceholder")} aria-label={t("criteria.new")} className="min-h-9 flex-1 resize-none py-2 text-sm field-sizing-content" />
                <Button type="submit" variant="outline" size="sm" className="h-9" disabled={!text.trim() || refused}><Plus />{t("criteria.add")}</Button>
                </div>
                {full ? <p className="mt-1.5 text-xs text-muted-foreground">{t("criteria.full", { count: MAX_QUESTIONS })}</p> : repeated && text.trim() ? <p className="mt-1.5 text-xs text-muted-foreground">{t("criteria.repeated")}</p> : null}
              </form>
                );
              })()}
              <div>
                <div className="flex items-center gap-1 px-4 py-2">
                  <button type="button" aria-expanded={scoring} aria-controls="scoring" onClick={() => setScoring(!scoring)} className="-ms-1.5 flex items-center gap-1.5 rounded-md px-1.5 py-1 text-sm font-medium outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/50">
                    {t("scoring.title")}
                    <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform duration-200", scoring && "rotate-180")} />
                  </button>
                  <Help title={t("scoring.title")} facts={<><HelpFact>{t("scoring.factPoints")}</HelpFact><HelpFact>{t("scoring.factStars")}</HelpFact></>}>{t("scoring.help")}</Help>
                </div>
                <AnimatePresence initial={false}>
                  {scoring ? (
                    <motion.div id="scoring" key="scoring" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.3, ease: EASE }} className="overflow-hidden">
                      <div className="space-y-4 px-4 pb-4">
                        {draft.criteria.length ? (
                          <div className="space-y-2">
                            <div className="grid grid-cols-[minmax(0,1fr)_repeat(3,3.5rem)] items-end gap-x-2 gap-y-1 text-xs text-muted-foreground">
                              <span />
                              <span className="col-span-3 border-b border-border-subtle pb-1 text-center">{t("scoring.pointsEach")}</span>
                              <span>{t("scoring.criterion")}</span><span className="text-center">{t("scoring.yes")}</span><span className="text-center">{t("scoring.no")}</span><span className="text-center">{t("scoring.unclear")}</span>
                            </div>
                            {draft.criteria.map((criterion) => (
                              <div key={criterion.key} className="grid grid-cols-[minmax(0,1fr)_repeat(3,3.5rem)] items-center gap-2">
                                <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-sm"><span className="min-w-0 [overflow-wrap:anywhere]">{criterion.short || criterion.text}</span>{criterion.must ? <Chip className="shrink-0">{t("criteria.must")}</Chip> : null}</span>
                                {[0, 1, 2].map((slot) => (
                                  <Input key={slot} type="number" value={draft.scoring.points[criterion.key]?.[slot] ?? 0} onChange={(event) => set({ scoring: { ...draft.scoring, points: { ...draft.scoring.points, [criterion.key]: (draft.scoring.points[criterion.key] ?? [1, 0, 0]).map((points, at) => (at === slot ? Number(event.target.value) : points)) as [number, number, number] } } })} aria-label={t("scoring.pointsFor", { answer: (["yes", "no", "unclear"] as const)[slot]!, name: criterionName(effectsSay, criterion) })} className="h-8 px-1 text-center text-sm tabular-nums" />
                                ))}
                              </div>
                            ))}
                          </div>
                        ) : null}
                        <div className="flex flex-wrap items-center gap-2 text-sm" role="group" aria-label={t("scoring.starsGroup")}>
                          <span>{t("scoring.starsBegin")}</span>
                          {draft.scoring.stars.map((points, star) => <Input key={star} type="number" value={points} onChange={(event) => set({ scoring: { ...draft.scoring, stars: draft.scoring.stars.map((now, at) => (at === star ? Number(event.target.value) : now)) } })} aria-label={t("scoring.pointsForStars", { count: star + 1 })} className="h-8 w-12 px-1 text-center text-sm tabular-nums" />)}
                          <span className="text-xs text-muted-foreground">{t("scoring.starsRange")}</span>
                        </div>
                      </div>
                    </motion.div>
                  ) : null}
                </AnimatePresence>
              </div>
            </div>
          </Section>

          <Section
            id="reviewers"
            title={t("part.reviewers")}
            problems={problemsIn("reviewers")}
            help={<><Help title={t("part.reviewers")} facts={<><HelpFact>{t("reviewers.factPeople")}</HelpFact><HelpFact icon={Coins}>{t("reviewers.factModels")}</HelpFact></>}>{t("reviewers.help")}</Help>{changed("reviewers")}</>}
            aside={<Chip>{words.listed(whoCounts) || t("summary.nobody")}</Chip>}
          >
            {/* People and models in one list, people first, each row the same height: what each costs, what each has voted, and the way to take them off. */}
            <div className={cn(LIST, "bg-card")}>
              <AnimatePresence initial={false}>
                {youFirst(reviewerRows, me).map(({ reviewer, gone, invitation, undelivered, expiresAt }) => {
                  const votes = wasOn(reviewer) || gone ? votesOf(reviewer) : 0;
                  const left = reviewer.kind === "model" ? ahead(reviewer) : 0;
                  return (
                    <ReviewerRow
                      key={reviewer.id}
                      reviewer={reviewer}
                      you={reviewer.id === me}
                      href={saved && (wasOn(reviewer) || gone) ? (reviewerHref(saved.id, reviewer) ?? undefined) : undefined}
                      gone={gone}
                      detail={reviewer.kind === "model" ? (reviewer.model?.effort && !words.twinEffort(reviewer) ? t("reviewers.aiModelAt", { effort: words.effortOf(reviewer.model.effort).toLocaleLowerCase() }) : t("reviewers.aiModel")) : reviewer.email ? (!saved ? words.t("person.toInviteAtStart") : invitation ? words.invitedSays({ failed: undelivered, role: "editor", expiresAt }, Boolean(saved.finishedAt)) : !wasOn(reviewer) ? words.t("person.toInvite") : words.t("person.invited")) : reviewer.id === draft.rule.resolver && conflicts ? words.t("person.settles") : words.standsTo(reviewer)}
                      chips={
                        gone ? (
                          <>
                            <StateChip tone="warning" icon={Trash2}>{t("papers.removedOnSave")}</StateChip>
                            {votes ? <Chip>{t("reviewers.votesKeep", { count: votes })}</Chip> : null}
                          </>
                        ) : (
                          <>
                            {reviewer.model ? (
                              <>
                                {paused ? <StateChip tone="warning" icon={MODELS_SAY.paused.icon}>{pieces("modelsSay.paused.row")}</StateChip> : null}
                                <Chip icon={Coins}>{perPaper({ words, t: list }, reviewer.model, reviewer.tally)}</Chip>
                                {/* A model that takes no files is given no paper that is only its PDF: said where it is picked, before it is paid for. */}
                                {pdfsMissed(reviewer.model, pdfs).papers ? <StateChip tone="warning" icon={FileText} className={SENTENCE_CHIP}>{t("reviewers.pdfsMissed", { why: pdfsMissed(reviewer.model, pdfs).why === "text" ? "text" : "long", count: pdfsMissed(reviewer.model, pdfs).papers })}</StateChip> : null}
                                {due(reviewer) ? (
                                  <Chip icon={Coins}>{t("reviewers.creditsFor", { credits: words.creditsOf(due(reviewer)), count: left })}</Chip>
                                ) : null}
                                {/* A paper it couldn't read shows beside what it still has to read: one never hides the other. */}
                                {saved && unreadBy(reviewer) ? (
                                  <LinkChip href={papersHref(saved.id, { reviewer: reviewer.id, voted: "failed" })} tone="destructive" icon={TriangleAlert}>{unreadText(unreadBy(reviewer))}</LinkChip>
                                ) : allRead(reviewer) ? <Chip icon={Check}>{t("reviewers.allRead")}</Chip> : null}
                              </>
                            ) : null}
                            {votes && saved ? <LinkChip href={papersHref(saved.id, { reviewer: reviewer.id })}>{words.count("votes", votes)}</LinkChip> : null}
                            {/* MOCK (mock/model-checks-settled-papers): a reviewer on it who was given nothing, since every paper was settled when they came, can check those papers. */}
                            {!gone && saved && wasOn(reviewer) && !(reviewer.tally?.dealt ?? 0) && settledFacts?.settled && checkFor[reviewer.id] === undefined ? (
                              <Button variant="outline" size="sm" className="h-6 gap-1 rounded-full px-2 text-xs" onClick={() => setCheckFor((now) => ({ ...now, [reviewer.id]: true }))}><ListChecks className="size-3.5" />{tc2("rowButton", { count: settledFacts.settled })}</Button>
                            ) : null}
                            {/* An invitation that couldn't be sent is sent again here, as from People. */}
                            {invitation && reviewer.email && words.invitationTrouble({ failed: undelivered, expiresAt }) ? <Button variant="outline" size="sm" className="h-6 gap-1 rounded-full px-2 text-xs" onClick={() => void share.invite(reviewer.email!).then(() => toast(tShare("sentAgain", { email: reviewer.email! })), (error) => showStyledToast("error", getErrorMessage(error, t("toast.failed"))))}><Repeat className="size-3.5" />{tShare("sendAgain")}</Button> : null}
                          </>
                        )
                      }
                      onRemove={() => (invitation && reviewer.email ? setUninviting((now) => [...now, reviewer.email!]) : removeReviewer(reviewer))}
                      onKeep={() => (invitation && reviewer.email ? setUninviting((now) => now.filter((email) => email !== reviewer.email)) : keepReviewer(reviewer))}
                    />
                  );
                })}
                {!reviewerRows.length ? <motion.div key="none" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.3, ease: EASE }} className={cn("overflow-hidden", DIVIDED_ROW)}><p className="px-4 py-4 text-sm text-muted-foreground">{t("reviewers.none")}</p></motion.div> : null}
              </AnimatePresence>
              {guestsLeft.length ? <p className="flex items-start gap-2 px-4 py-2.5 text-xs text-muted-foreground"><Users aria-hidden className="mt-0.5 size-3.5 shrink-0" /><span>{t("reviewers.guestsLeft", { count: guestsLeft.length, names: words.listed(guestsLeft) })}</span></p> : null}
              <div className="grid gap-2 px-4 py-2.5 sm:grid-cols-2">
                <AddPerson exclude={people.map((person) => person.id)} {...(saved ? { screening: saved.id } : {})} freeing={uninviting.length} onPick={(pick) => addReviewer("person" in pick ? personReviewer(pick.person, Date.now()) : invitedReviewer(pick.email, Date.now()))}>
                  <Button id="add-person" aria-invalid={tried && (!activeReviewers(draft).length || Boolean(orphaned))} variant="outline" size="sm" className="w-full"><UserPlus />{t("reviewers.addPerson")}</Button>
                </AddPerson>
                <AddModel taken={models.map((model) => modelKey(model.model!))} pdfs={pdfs} onPick={(model) => addReviewer(modelReviewer(model, Date.now()))}>
                  <Button aria-invalid={tried && !activeReviewers(draft).length} variant="outline" size="sm" className="w-full"><AiIcon />{t("reviewers.addModel")}</Button>
                </AddModel>
              </div>
            </div>
          </Section>

          <Section
            id="decided"
            title={t("part.decided")}
            help={<><Help title={t("part.decided")} facts={<><HelpFact icon={Check}><Named name={t("decided.votesAgree")}>{t("decided.settled")}</Named></HelpFact><HelpFact icon={GitCompare}><Named name={t("decided.votesSplit")}>{words.result("conflict")}</Named></HelpFact></>}>{t("decided.help")}</Help>{changed("decided")}</>}
          >
            <div className={cn(LIST, "bg-card")}>
              <RuleRow name={t("decided.each")} help={<Help title={t("decided.each")} facts={<><HelpFact>{t("decided.factModels")}</HelpFact><HelpFact>{t("decided.factEveryone")}</HelpFact></>}>{t("decided.eachHelp")}</Help>} detail={shareSays}>
                {draft.rule.settle === "one" && readers ? (
                  // The first vote settles a paper: a second person on it would read it for nothing, or at the same moment.
                  <span className="text-sm text-muted-foreground">{t("decided.onePerson")}</span>
                ) : readers ? (
                  // Every number up to the team's size, invited people included, then Everyone, which is its own choice: it goes on meaning everyone when someone joins, where a number stays that number. One person alone can choose it too, for whoever joins later.
                  (() => {
                    const value = draft.rule.each !== "all" && Number(draft.rule.each) > readers ? (String(readers) as Screening["rule"]["each"]) : draft.rule.each;
                    const options = [...Array.from({ length: readers }, (_, k) => ({ id: String(k + 1) as Screening["rule"]["each"], label: words.num(k + 1) })), { id: "all" as const, label: t("decided.everyone") }];
                    // Up to five people the numbers stand side by side; a larger team picks its number from a list, as long lists are picked.
                    return readers <= EACH_SIDE_BY_SIDE
                      ? <Segmented wraps label={t("decided.each")} value={value} onChange={(next) => set({ rule: { ...draft.rule, each: next } })} options={options} />
                      : <FilterMenu name={t("decided.each")} value={value} onChange={(next) => set({ rule: { ...draft.rule, each: next } })} narrows={false} choices={options.map((one) => ({ value: one.id, label: one.label }))} />;
                  })()
                ) : <span className="text-sm text-muted-foreground">{t("decided.addPerson")}</span>}
              </RuleRow>
              <RuleRow name={t("decided.settledWhen")} help={<Help title={t("decided.settlingTitle")}><p>{t("decided.oneVote")}</p>{(["all", "most", "one"] as const).map((rule) => <p key={rule}>{t.rich("decided.ruleMeans", { label: words.t(`settle.label.${rule}`), means: settleMeans(words, { reviewers: draft.reviewers, rule: { ...draft.rule, settle: rule } }, pending), b: (chunks) => <span className="font-medium text-foreground">{chunks}</span> })}</p>)}</Help>} {...(draft.rule.settle !== "one" && !conflicts ? { detail: t("decided.oneVoteNow") } : {})}>
                {/* With one vote on each paper there is nothing to agree on yet: the row says so beside the choice, which counts once more votes come to each paper. */}
                <Segmented wraps label={t("decided.settledWhen")} value={draft.rule.settle} onChange={(next) => { if (next === "one" && draft.rule.settle !== "one") setEachBefore(draft.rule.each); set({ rule: { ...draft.rule, settle: next, ...(next === "one" ? { each: "1" as const } : draft.rule.settle === "one" && eachBefore ? { each: eachBefore } : {}) } }); }} options={(["all", "most", "one"] as const).map((id) => ({ id, label: words.t(`settle.label.${id}`) }))} />
              </RuleRow>
              <RuleRow name={t("decided.modelVotes")} help={<Help title={t("decided.modelVotes")}><p>{t("decided.modelVotesVote")}</p><p>{t("decided.modelVotesAdvice")}</p><p>{t("decided.modelVotesNever")}</p></Help>}>
                {/* A rule that doesn't apply says why in its place: with no model there is nothing to count, with no person (nor anyone invited) the models' votes settle every paper whatever the setting, and the first vote is a person's whatever the setting. */}
                {!models.length ? <JumpLink to="reviewers" className={cn(INLINE_LINK, "text-sm font-normal")}>{t("decided.addModel")}</JumpLink>
                  : !readers ? <span className="text-sm text-muted-foreground">{t("decided.addPerson")}</span>
                  : draft.rule.settle === "one" ? <span className="text-sm text-muted-foreground">{t("decided.modelsUnderOne")}</span>
                  : <Segmented wraps label={t("decided.modelVotes")} value={draft.rule.models} onChange={(next) => set({ rule: { ...draft.rule, models: next } })} options={[{ id: "vote" as const, label: t("decided.countAsVote") }, { id: "advice" as const, label: t("decided.adviceOnly") }]} />}
              </RuleRow>
              <RuleRow name={t("decided.settledBy")} help={<Help title={t("decided.conflictsTitle")}>{t("decided.conflictsHelp")}</Help>}>
                {!conflicts ? (
                  <Chip icon={Check} className={SENTENCE_CHIP}>{draft.rule.settle === "one" ? t("decided.noConflicts") : t("decided.oneVoteEach")}</Chip>
                ) : joined.length ? (
                  <Select value={joined.some((person) => person.id === draft.rule.resolver) ? draft.rule.resolver : joined[0]!.id} onValueChange={(next) => set({ rule: { ...draft.rule, resolver: next } })}>
                    <SelectTrigger aria-label={t("decided.whoSettles")} className="h-8 w-56 rounded-full px-3.5 text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {joined.map((person) => <SelectItem key={person.id} value={person.id}><span className="flex items-center gap-2"><ReviewerMark reviewer={person} className="size-5" /><ReviewerName reviewer={person} you={person.id === me} /></span></SelectItem>)}
                    </SelectContent>
                  </Select>
                ) : <Settler person={personIn(draft, draft.createdBy)} you={draft.createdBy === me} />}
              </RuleRow>
              {/* With one person on each paper and the models as advice there is no vote to hide: the row says so beside the choice, which counts again once more people read each paper. */}
              <RuleRow name={t("decided.seeVotes")} help={<Help title={t("decided.seeingTitle")}>{t("decided.seeingHelp")}</Help>} {...(draft.rule.blind === "after" && models.length && advisory(draft.rule) && hidesVotes(draft.rule, hiding, modelsVoting(draft)) ? { detail: t("decided.seeingAdvice") } : {})}>
                {/* With one person on each paper and the models only advising, there is no vote to hide: the row says so in the choice's place, as a rule that doesn't apply does, and the choice comes back once more people read each paper. */}
                {/* Whether the choice could hide anything at all, asked as if votes were hidden until one votes: under At any time nothing is hidden either way. */}
                {!hidesVotes({ ...draft.rule, blind: "after" }, hiding, modelsVoting(draft)) ? (
                  <span className="text-sm text-muted-foreground">{t("decided.seeingNothing", { models: String(models.length > 0) })}</span>
                ) : (
                  <Segmented wraps label={t("decided.seeVotes")} value={draft.rule.blind} onChange={(next) => set({ rule: { ...draft.rule, blind: next } })} options={[{ id: "after" as const, label: t("decided.after") }, { id: "always" as const, label: t("decided.always") }]} />
                )}
              </RuleRow>
              {/* What the rule does, on three made-up papers. */}
              <div className="space-y-2 bg-inset px-4 py-3">
                {/* The examples show as many votes as a paper gets here. With nobody on it yet there are none to show. */}
                {/* Someone invited by email is counted: the rule waits for their vote as for anyone's. */}
                {models.length + each ? (
                  <>
                    {/* As advice the models' votes show on the papers, but the people's are the ones the examples count. */}
                    <p className="text-xs text-muted-foreground">{t("decided.withVotes", { count: (modelsAdvise(draft.rule, each, models.length) ? 0 : models.length) + each })}</p>
                    <RuleExamples rule={draft.rule} each={each} models={modelsAdvise(draft.rule, each, models.length) ? 0 : models.length} />
                  </>
                ) : <p className="text-xs text-muted-foreground">{t("decided.addReviewer")}</p>}
              </div>
            </div>
            {draft.rule.settle === "one" && models.length ? <p className="rounded-2xl bg-inset px-4 py-2.5 text-sm text-muted-foreground">{t("decided.modelSettles")}</p> : null}
          </Section>

          <Section
            id="goes-to"
            title={t("part.goesTo")}
            help={<><Help title={t("part.goesTo")}>{t("goesHelp")}</Help>{changed("goes-to")}</>}
            aside={communities.libraries.length || there ? <Segmented className="fade-enter" label={t("part.goesTo")} value={there ? "community" : "openscholar"} onChange={(next) => (next === "openscholar" ? toOwn() : community ? toCommunity(community.libraryId) : undefined)} options={[{ id: "openscholar" as const, label: t("goes.yourLibrary") }, { id: "community" as const, label: t("goes.aCommunity") }]} /> : undefined}
          >
            {there && community ? <LibrarySelect libraries={communities.libraries} value={community.libraryId} onChange={(libraryId) => toCommunity(libraryId)} /> : null}
            {/* The collections arrive after the page: the list slides to its length instead of pushing what is under it. */}
            <AutoHeight>
            <div className={cn(LIST, "bg-card")} role="radiogroup" aria-label={t("part.goesTo")}>
              {there ? (communities.loaded ? communityPlaces : <ListRowsSkeleton rows={3} height={57} label={t("goes.readingCommunity")} />) : places}
            </div>
            </AutoHeight>
            {/* The switch sits on its title's line; each collection it takes papers out of is named under it. */}
            {prunable.length ? (
              <div className="space-y-2 rounded-2xl border border-border-subtle bg-card px-4 py-3">
                <div className="flex items-center gap-3">
                  <span className="flex min-w-0 flex-1 items-center gap-1.5"><label htmlFor="prune" className="cursor-pointer text-sm font-medium">{t("goes.prune", { count: prunable.length })}</label><Help title={t("goes.prune", { count: prunable.length })} facts={<><HelpFact icon={X}>{t("goes.excludedLeave")}</HelpFact><HelpFact>{t("goes.othersStay")}</HelpFact></>}>{t("goes.pruneHelp")}</Help></span>
                  <Switch id="prune" checked={draft.destination.prune} onCheckedChange={(prune) => set({ destination: { ...draft.destination, prune } })} aria-describedby="prune-from" />
                </div>
                <div id="prune-from" className="flex flex-wrap gap-1.5">{prunable.map((source) => <CollectionName key={source.id} name={source.name} />)}</div>
              </div>
            ) : null}
          </Section>
        </div>

        {/* What it comes to: a well beside the form, in view while the form scrolls. */}
        <aside id="summary" aria-label={t("summaryLabel")} className={cn("min-w-0 border-border-subtle bg-inset/60 @max-6xl:border-t @6xl:border-s", BELOW_HEADER)}>
          <StickyColumn clear={fresh || dirty ? "5rem" : "1rem"} className="space-y-6 p-4 sm:p-6">
            {/* What saving will do, before it is done, and after it what the save did, until the next edit. Each line opens the part of the form it is about. */}
            {!fresh ? (
              <Section
                id="changes"
                title={t("changes.title")}
                help={
                  <Help title={t("changes.helpTitle")} side="left" facts={<><HelpFact icon={Check}>{t("changes.factVotes")}</HelpFact><HelpFact>{t("changes.factRemoved")}</HelpFact></>}>
                    {t("changes.help")}
                  </Help>
                }
                aside={<>{dirty ? <StateChip tone="warning" icon={PenLine}>{t("unsavedCount", { count: edits.length })}</StateChip> : lastSave ? <Chip icon={Check}>{t("changes.savedNow")}</Chip> : null}<PastChanges /></>}
                className={cn("rounded-2xl border p-4 transition-colors", dirty ? "border-warning/30 bg-warning/5" : "border-border-subtle bg-card")}
              >
                {dirty || lastSave ? (
                  <>
                    <ul className="space-y-0.5">
                      {(dirty ? edits : lastSave!.edits).map((edit) => (
                        <li key={edit.text}>
                          <JumpLink to={edit.section} className="-mx-1.5 flex items-start gap-2 rounded-md px-1.5 py-1 text-sm font-medium outline-none transition-colors hover:bg-foreground/5 focus-visible:ring-2 focus-visible:ring-ring/50">
                            <PenLine aria-hidden className={cn("mt-0.5 size-3.5 shrink-0", dirty ? "ink-warning" : "text-muted-foreground")} />
                            <span className="min-w-0 flex-1">{edit.text}</span>
                            <ChevronRight aria-hidden className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
                          </JumpLink>
                        </li>
                      ))}
                    </ul>
                    {/* What saving does arrives once it is counted: the block slides to its size rather than pushing what is under it. */}
                    <AutoHeight>
                    <div className="space-y-2 border-t border-border-subtle pt-3">
                      <p className="text-xs font-medium text-muted-foreground">{dirty ? t("changes.willDo") : t("changes.did")}</p>
                      <EffectList lines={dirty ? shownLines : lastSave!.lines} moves={dirty ? moves : lastSave!.moves} none={known ? undefined : holdUp ? holdUp.text : countFailed ? t("changes.countFailed") : t("changes.counting")} screening={saved?.id} jump done={!dirty} />
                      {dirty && countFailed && !holdUp ? <Button variant="outline" size="sm" onClick={() => void counted.mutate()}><RefreshCw />{effectsSay.t("countAgain")}</Button> : null}
                      {/* A change applies to the papers still open. Checking the settled ones again is asked for here, where the change would give some of them another result. */}
                      {dirty && !(onlyJoining && checkable.length) && (again > 0 || recheck) ? (
                        <label className="flex items-start gap-3 rounded-xl border border-border-subtle bg-card p-2.5 text-sm">
                          <span className="min-w-0 flex-1">
                            <span className="font-medium">{t("changes.recheck")}</span>
                            <span className="block text-xs text-muted-foreground">{recheck ? t("changes.recheckOn") : t("changes.recheckOff", { count: again })}</span>
                          </span>
                          <Switch checked={recheck} onCheckedChange={setRecheck} aria-label={t("changes.recheck")} />
                        </label>
                      ) : null}
                      {/* MOCK (mock/model-checks-settled-papers): each reviewer this change adds, or asks to check, can check the papers settled before they came. */}
                      {dirty ? checkable.map((reviewer) => {
                        const on = checks(reviewer);
                        const name = checkName(reviewer);
                        const back = sendsBack(reviewer);
                        const facts = settledFacts!;
                        const note = reviewer.kind === "model" && votesAdvise(draft.rule) ? tc2("adviceNote") : draft.rule.settle === "one" ? tc2("firstVoteNote") : back ? tc2("back", { kind: reviewer.kind, count: back, you: String(draft.rule.resolver === me), resolver: words.firstName(words.nameOn(draft, draft.rule.resolver)) }) : tc2("majorityNote");
                        return (
                          <label key={reviewer.id} className={cn("flex items-start gap-3 rounded-xl border bg-card p-2.5 text-sm transition-colors", on ? "border-border-subtle" : openNow === 0 ? "border-warning/40" : "border-border-subtle")}>
                            <ReviewerMark reviewer={reviewer} className="mt-0.5 size-5" />
                            <span className="min-w-0 flex-1 space-y-1">
                              <span className="block font-medium">{tc2("title")}</span>
                              {on ? (
                                <>
                                  <span className="block text-xs text-muted-foreground">{tc2("reads", { kind: reviewer.kind, name, count: facts.settled })} {note}</span>
                                  {back && facts.byHand ? <span className="block text-xs text-muted-foreground">{tc2("handKeep", { count: facts.byHand })}</span> : null}
                                  {!back ? <span className="block text-xs text-muted-foreground">{tc2("marked", { kind: reviewer.kind })}</span> : null}
                                  {reviewer.model ? <Chip icon={Coins} className="mt-1 font-medium text-foreground">{effectsSay.t("creditsChip", { credits: words.credits(readingOf(draft, reviewer.model, facts.settled)), each: "false" })}</Chip> : null}
                                </>
                              ) : (
                                <span className={cn("block text-xs", openNow === 0 ? "ink-warning" : "text-muted-foreground")}>{openNow === 0 ? tc2("offNone", { kind: reviewer.kind, name }) : tc2("offSome", { kind: reviewer.kind, name, count: openNow })}</span>
                              )}
                            </span>
                            <Switch checked={on} onCheckedChange={(next) => setCheckFor((now) => (!next && !joiningIds.has(reviewer.id) ? Object.fromEntries(Object.entries(now).filter(([one]) => one !== reviewer.id)) : { ...now, [reviewer.id]: next }))} aria-label={`${tc2("title")} ${name}`} />
                          </label>
                        );
                      }) : null}
                    </div>
                    </AutoHeight>
                  </>
                ) : (
                  <p className="text-sm text-muted-foreground">{t("changes.none")}</p>
                )}
              </Section>
            ) : null}
            {saved?.checking ? (
              <div className="flex items-center gap-2.5 rounded-2xl bg-card px-3 py-2.5 text-sm">
                <RefreshCw className="size-4 shrink-0 animate-spin text-muted-foreground motion-reduce:animate-none" />
                <span className="min-w-0 flex-1">{t("changes.checking")}</span>
                <Chip className="tabular-nums">{t("changes.checked", { done: words.num(saved.checking.done), of: saved.checking.of })}</Chip>
              </div>
            ) : lastSave && lastCheck && lastCheck.at > saved!.createdAt ? (
              <div className="flex items-center gap-2.5 rounded-2xl bg-primary/8 px-3 py-2.5 text-sm">
                <RefreshCw className="size-4 shrink-0 text-primary" />
                <span className="min-w-0 flex-1">{lastCheck.added ? t("changes.lastAdded", { count: lastCheck.added }) : t("changes.lastNothing")}</span>
                {lastCheck.added ? <Button asChild variant="ghost" size="sm" className="h-7 px-2 text-xs"><NextLink href={papersHref(saved!.id, { added: lastCheck.id })}>{t("changes.seePapers", { count: lastCheck.added })}<ChevronRight /></NextLink></Button> : null}
              </div>
            ) : null}

            {/* One line for each part of the form: each opens its part, and one that stops the start says so. */}
            <nav aria-label={t("changes.partsNav")} className={cn(LIST, "bg-card")}>
              {summary.map((line) => (
                <JumpLink key={line.id} to={line.id} className="flex items-center gap-3 px-3.5 py-2.5 outline-none transition-colors hover:bg-muted focus-visible:bg-muted">
                  {line.problem ? <TriangleAlert aria-label={saved ? t("neededToSave") : t("neededToStart")} className={cn("mt-0.5 size-4 shrink-0 self-start", tried ? "ink-destructive" : "ink-warning")} /> : line.unset ? <Minus aria-hidden className="mt-0.5 size-4 shrink-0 self-start text-muted-foreground opacity-60" /> : <Check aria-hidden className="mt-0.5 size-4 shrink-0 self-start text-muted-foreground" />}
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs text-muted-foreground">{line.label}</span>
                    <span className="block text-sm font-medium [overflow-wrap:anywhere]">{line.value}</span>
                  </span>
                  {line.aside}
                  <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                </JumpLink>
              ))}
            </nav>

            <Section
              id="cost"
              title={t("cost.title")}
              problems={problemsIn("cost")}
              help={
                <>
                  <Help title={t("cost.helpTitle")} side="left" facts={<><HelpFact>{t("cost.factPeople")}</HelpFact>{setup ? <HelpFact>{t("cost.factAtOnce", { count: setup.limits.atOnce })}</HelpFact> : null}</>}>
                    <p>{t("cost.help", { atOnce: setup ? words.num(setup.limits.atOnce) : "none" })}</p>
                    {models.length && draft.living ? <p>{t("cost.helpLiving")}</p> : null}
                  </Help>
                  {paused ? <StateChip tone="warning" icon={MODELS_SAY.paused.icon} className="ms-1.5 h-5 px-1.5">{pieces("modelsSay.paused.row")}</StateChip> : null}
                </>
              }
            >
              <div className="space-y-2.5">
                <div className="flex items-center gap-2 text-sm"><span className="min-w-0 flex-1 truncate">{t("cost.people")}</span><span className="text-muted-foreground">{t("cost.free")}</span></div>
                {models.map((model) => (
                  // The row opens the model's row under Reviewers, where a paper it couldn't read opens on the Papers page.
                  <JumpLink key={model.id} to={`reviewer-${model.id}`} block="center" className="-mx-1.5 flex min-h-7 items-center gap-2 rounded-md px-1.5 py-0.5 text-sm outline-none transition-colors hover:bg-muted focus-visible:bg-muted">
                    <ReviewerMark reviewer={model} className="size-5" />
                    <span className="min-w-0 truncate">{model.name}</span>
                    {!fresh && unreadBy(model) ? <StateChip tone="destructive" icon={TriangleAlert} className="h-5 px-1.5">{unreadText(unreadBy(model))}</StateChip> : allRead(model) ? <Chip icon={Check} className="h-5 px-1.5">{t("reviewers.allRead")}</Chip> : null}
                    <span className="ms-auto shrink-0 text-end tabular-nums">{due(model) ? t("cost.credits", { credits: words.creditsOf(due(model)) }) : fresh ? <span className="text-muted-foreground">{t("cost.noPapers")}</span> : null}</span>
                  </JumpLink>
                ))}
                {/* Said only where a model here reads one of them: one that can't says so on its own row. */}
                {pdfs.papers && models.some((model) => pdfsMissed(model.model!, pdfs).papers < pdfs.papers) ? <p className="flex items-start gap-1.5 text-xs text-muted-foreground"><FileText aria-hidden className="mt-0.5 size-3.5 shrink-0" /><span>{t("cost.pdfsRead", { count: pdfs.papers, pages: pdfs.pages, capped: String(Boolean(pdfCost)), credits: words.credits(pdfCost) })}</span></p> : null}
                {pdfsUnpriced ? <p className="flex items-start gap-1.5 text-xs text-muted-foreground"><FileText aria-hidden className="mt-0.5 size-3.5 shrink-0" /><span>{t("cost.pdfsUnpriced")}</span></p> : null}
                {handedPdfs && lookCredits ? <div className="flex items-center gap-2 text-sm"><span className="min-w-0 flex-1">{t("cost.firstReading", { count: handedPdfs })}</span><span className="shrink-0 text-end tabular-nums text-muted-foreground">{t("cost.upTo", { credits: words.creditsOf(handedPdfs * lookCredits) })}</span></div> : null}
                {/* What the change has the models read again is a part of their rows above, said under them as the PDFs are: it is in the total once. */}
                {reread ? <p className="flex items-start gap-1.5 text-xs text-muted-foreground"><RotateCcw aria-hidden className="mt-0.5 size-3.5 shrink-0" /><span className="min-w-0 flex-1">{added ? t("cost.answering", { count: draft.criteria.filter((criterion) => !saved?.criteria.some((one) => one.key === criterion.key)).length }) : t("cost.rereading")}</span><span className="shrink-0 tabular-nums">{t("cost.credits", { credits: words.creditsOf(reread) })}</span></p> : null}
                <div className="flex items-center gap-2 border-t border-border-subtle pt-2.5 text-sm font-semibold"><Coins className="size-4 text-primary" /><span className="flex-1">{fresh && !cost ? t("cost.total") : fresh ? t("cost.atMost", { still: String(Boolean(handedPdfs && lookCredits)), soFar }) : paused ? t("cost.resumed") : t("cost.still")}</span><span className="shrink-0 text-end tabular-nums">{cost ? t("cost.credits", { credits: words.creditsOf(cost) }) : fresh ? t("cost.free") : t("cost.nothing")}</span></div>
                <div role="img" aria-label={cost > wallet ? t("cost.overWallet", { credits: words.creditsOf(cost - wallet) }) : t("cost.walletShare", { share: format.number(Math.round((cost / Math.max(wallet, 1)) * 100) / 100, { style: "percent" }) })}>
                  <Meter value={cost} max={Math.max(wallet, 1)} fill={cost > wallet ? (fresh ? "bg-destructive" : "bg-warning") : "bg-primary"} />
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {cost && cost <= wallet ? <span className="text-xs tabular-nums text-muted-foreground">{cost / Math.max(wallet, 1) < 0.01 ? t("cost.shareOf", { under: "true", share: format.number(0.01, { style: "percent" }) }) : t("cost.shareOf", { under: "false", share: format.number(Math.round((cost / Math.max(wallet, 1)) * 100) / 100, { style: "percent" }) })}</span> : null}
                  <WorkspaceTag size="sm" workspace={saved ? lookOf(saved.workspace) : (here ?? { kind: "personal", name: workspace.name })}>{t("cost.inWorkspace", { credits: words.credits(wallet), workspace: workspace.name, own: String((saved ? saved.workspace.kind : here?.kind) === "personal" && (!saved || Boolean(open?.canChange))) })}</WorkspaceTag>
                  {/* Red where it stops the start; a running screening's models read until the credits run out, and only a warning says so. */}
                  {cost > wallet ? <LinkChip id="add-credits" href="/settings/billing" tone={fresh ? "destructive" : "warning"} icon={Coins}>{t("bar.addCredits")}</LinkChip> : cost ? <Chip>{t("cost.leftAfter", { credits: words.credits(wallet - cost) })}</Chip> : null}
                  {spentSoFar ? <Chip>{t("cost.spent", { credits: words.credits(spentSoFar) })}</Chip> : null}
                  {/* In the same run of chips, so the column stays short enough to stay in view. */}
                  {models.length && draft.living ? (
                    <>
                    <Chip className={SENTENCE_CHIP} icon={RefreshCw}>{t("living.perNew", { credits: words.creditsOf(perNew), pdf: String(pdfsCome) })}</Chip>
                    {lastCheck?.added && lastPerNew ? <Chip className={SENTENCE_CHIP} icon={Coins}>{t("living.lastSpent", { spent: words.creditsOf(lastCheck.added * lastPerNew), count: lastCheck.added })}</Chip> : null}
                    </>
                  ) : null}
                </div>
                {ahead_ && models.length ? <LinkChip href={overviewHref(ahead_.id)} icon={MODELS_SAY.waiting.icon} className="w-fit max-w-full [&>span]:shrink">{pieces.rich("modelsSay.waiting.says", { name: ahead_.name, link: (chunks) => chunks })}</LinkChip> : null}
              </div>
            </Section>

          </StickyColumn>
        </aside>
      </div>

      {/* The page's one action, at the foot of the window: what starting does, and why it can't yet. */}
      {fresh ? (
        <ActionBar>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3 sm:px-6 max-lg:pe-[5.5rem] max-lg:in-data-scrolls:pe-4">
            <div className="flex min-w-0 flex-wrap items-baseline gap-x-5 gap-y-0.5">
              <span className="text-sm">{t.rich("bar.toScreen", { count: papers, soFar, n: () => <span className="text-lg font-semibold tabular-nums"><AnimatedNumber value={papers} /></span>, m: (chunks) => <span className="text-muted-foreground">{chunks}</span> })}</span>
              <span className="text-sm">{models.length && !cost ? <span className="text-muted-foreground">{t("cost.total")} <span className="font-semibold text-foreground">{t("cost.free")}</span></span> : models.length ? t.rich("bar.cost", { still: String(Boolean(handedPdfs && lookCredits)), soFar, credits: words.creditsOf(cost), m: (chunks) => <span className="text-muted-foreground">{chunks}</span>, b: (chunks) => <span className="font-semibold tabular-nums">{chunks}</span> }) : <span className="text-muted-foreground">{t("bar.peopleOnly", { handed: String(Boolean(handedPdfs && lookCredits)) })}</span>}</span>
            </div>
            {/* On a phone at large text Start's label wraps between its words, as Save's does. */}
            <div className={cn("ms-auto flex max-w-full flex-wrap items-center justify-end gap-x-3 gap-y-2", BAR_BUTTONS)}>
              {tried && fixes.length ? <Blocker block={{ ...fixes[0]!, text: t("bar.toFix", { count: fixes.length, saving: "false" }) }} /> : tried && problems.length ? <span className="flex items-center gap-1.5 text-sm text-muted-foreground"><Spinner className="size-3.5" />{problems[0]!.text}</span> : refused ? <p role="alert" className="flex max-w-md items-start gap-1.5 text-sm font-medium ink-destructive"><TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />{refused}</p> : null}
              {/* The cost panel offers credits from the first: the bar does once Start has been pressed. */}
              {tried && owed > wallet ? <Button asChild variant="outline"><NextLink href="/settings/billing"><Coins />{t("bar.addCredits")}</NextLink></Button> : null}
              {/* Start is never greyed out: pressed while something stops it, it shows each thing at its place and goes to the first. */}
              <Button disabled={busy} onClick={() => (problems.length ? showProblems(fixes[0] ?? problems[0]!) : void start())}><ListChecks />{t("bar.start")}</Button>
            </div>
          </div>
        </ActionBar>
      ) : dirty ? (
        // While anything is unsaved: how much, what stops the save, and the three things to do about it. It rises in from the window's foot.
        <ActionBar className="animate-in fade-in slide-in-from-bottom-4 duration-300 motion-reduce:animate-none">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 px-4 py-3 sm:px-6 max-lg:pe-[5.5rem] max-lg:in-data-scrolls:pe-4">
            <span className="flex flex-wrap items-center gap-2 text-sm font-medium">
              <PenLine aria-hidden className="size-4 shrink-0 ink-warning" />{unsaved}
              {/* Papers that saving moves to another result are said here, where Save is: the summary that lists them can be far from it. */}
              {moved ? <StateChip tone="warning">{t("bar.moved", { count: moved })}</StateChip> : null}
              <Button asChild variant="ghost" size="sm" className="h-8"><JumpLink to="changes" find={() => document.getElementById("summary")}>{t("bar.review")}</JumpLink></Button>
            </span>
            {tried && holdUp ? <Blocker block={{ ...holdUp, text: t("bar.toFix", { count: lacking.length, saving: "true" }) }} /> : null}
            {/* On a phone at large text the two take a line each, and a label wraps between its words. */}
            <div className={cn("ms-auto flex max-w-full flex-wrap items-center justify-end gap-2", BAR_BUTTONS)}>
              <Button variant="ghost" onClick={() => { setDiscarding(edits); setAsksDiscard("edits"); }}>{t("bar.discard")}</Button>
              {/* What stops the save is said whatever the count is doing: the server refuses to count a change it would refuse to save. */}
              <Button disabled={!holdUp && (counting || countFailed)} onClick={() => (holdUp ? showProblems(holdUp) : void save())}><Check />{t("bar.save")}</Button>
            </div>
          </div>
        </ActionBar>
      ) : null}
      <ConfirmChange open={asksDiscard !== null && edits.length > 0} title={t("bar.discardTitle", { count: (edits.length ? edits : (discarding ?? [])).length })} confirm={t("bar.discard")} cancel={t("bar.keepEditing")} variant="destructive" onClose={() => setAsksDiscard(null)} onConfirm={discard}>
        <ul className="space-y-1.5">
          {(edits.length ? edits : (discarding ?? [])).map((edit) => <li key={edit.text} className="flex items-start gap-2 text-sm"><PenLine aria-hidden className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />{edit.text}</li>)}
        </ul>
      </ConfirmChange>
    </>
  );
  // A screening's settings are a page of its frame, which has the header, the trail and the page tabs. A new screening has no frame yet.
  if (!fresh) return body;
  return (
    <MotionConfig reducedMotion="user">
      <PageWrapper>
        <div className={`contents ${AVATARS_FADE_IN}`}>
          <LibraryPageShell
            wide
            icon={ListChecks}
            title={t("page.title")}
            trail={[crumb]}
            titleAside={<Help title={t("page.helpTitle")} side="bottom" facts={<><HelpFact>{t("page.factRead")}</HelpFact><HelpFact>{t("page.factWho")}</HelpFact></>}>{t("page.help")}</Help>}
          >
            {body}
          </LibraryPageShell>
        </div>
      </PageWrapper>
    </MotionConfig>
  );
}

type Block = { /** Which problem it is, whatever its words say now: a figure in them can change. */ id?: string; text: string; section?: "papers" | "reviewers" | "criteria" | "cost"; focus?: string; /** Nothing to fix, only to wait for: the papers still arriving. */ wait?: true };
/** How many things stop the form, once Start or Save was pressed: it opens the first and puts the cursor on the control that fixes it. */
function Blocker({ block }: { block: Block }) {
  const says = <><TriangleAlert aria-hidden className="size-4 shrink-0" />{block.text}</>;
  if (!block.section) return <span className="flex items-center gap-1.5 text-sm font-medium ink-destructive">{says}</span>;
  return <JumpLink to={block.section} find={() => (block.focus ? document.querySelector<HTMLElement>(block.focus) : null)} block="center" className="flex items-center gap-1.5 rounded text-sm font-medium ink-destructive outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/50">{says}</JumpLink>;
}

/** A reviewer on the screening, a person or a model, as the same row: what they are to it, what they cost, and the way to take them off. The summary's cost lines open a model's row. */
function ReviewerRow({ reviewer, you, detail, chips, href, gone, onRemove, onKeep }: { reviewer: Reviewer; you: boolean; detail: string; chips?: ReactNode; /** Their votes on the Papers page, for someone already on the screening. */ href?: string; /** Removed in the form and not saved yet: struck through, with Keep. */ gone: boolean; onRemove: () => void; onKeep: () => void }) {
  const t = useTranslations("screening.form");
  // Removed here and not saved yet: the chip beside the name says so, and the name carries no "Taken off" of its own.
  const name = <ReviewerName reviewer={gone ? { ...reviewer, left: undefined } : reviewer} you={you} className={cn("text-sm font-medium", gone && "text-muted-foreground line-through")} />;
  return (
    <motion.div id={`reviewer-${reviewer.id}`} initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.3, ease: EASE }} className={cn("overflow-hidden", BELOW_HEADER, DIVIDED_ROW)}>
      {/* Mark, name and chips start on one line: where the chips run onto more lines, the name stays beside the mark, never centred below it. */}
      <div className={cn("flex min-h-14 items-start gap-x-3 gap-y-2 px-4 py-2.5 transition-colors max-sm:flex-wrap", gone && TONE.warning.panel)}>
        <ReviewerMark reviewer={reviewer} className="size-9" />
        {/* The name keeps its room: where the chips beside it are many, they run onto a second line among themselves. */}
        <div className="min-w-40 flex-1">
          {href && !gone ? <NextLink href={href} className="flex w-fit max-w-full rounded outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/50">{name}</NextLink> : name}
          <p className="truncate text-xs text-muted-foreground">{detail}</p>
        </div>
        {/* On a phone the chips take a line of their own under the name. */}
        {chips ? <span className="flex min-w-0 shrink flex-wrap items-center justify-end gap-1.5 max-sm:order-last max-sm:basis-full max-sm:justify-start max-sm:ps-12">{chips}</span> : null}
        {gone ? (
          <Button variant="ghost" size="sm" className="h-8" onClick={onKeep}><Undo2 />{t("papers.keep")}</Button>
        ) : (
          <TooltipHint label={t("papers.remove", { name: reviewer.name })}><Button variant="ghost" size="icon" className="size-8 text-muted-foreground" aria-label={t("papers.remove", { name: reviewer.name })} onClick={onRemove}><Trash2 /></Button></TooltipHint>
        )}
      </div>
    </motion.div>
  );
}

/** One choice of the rule: its name and "?" on the left, and the choice on the right with a live figure beside it where there is one. */

function RuleRow({ name, help, detail, children }: { name: string; help: ReactNode; detail?: string; children: ReactNode }) {
  return (
    <div className="flex min-h-14 flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
      <p className="flex min-w-48 flex-1 items-center gap-1 text-sm font-medium">{name}{help}</p>
      {detail ? <Chip className={SENTENCE_CHIP}>{detail}</Chip> : null}
      {children}
    </div>
  );
}

/** One place the included papers can go, as a radio row. `below` is what the choice asks for once picked, under the row. */
function Destination({ on, onPick, icon: Icon, name, facts, below }: { on: boolean; onPick: () => void; /** None where its name is a collection's, which carries its own. */ icon?: AppIcon; name: ReactNode; facts?: ReactNode; below?: ReactNode }) {
  return (
    <div className={cn("transition-colors", on && "bg-primary/5")}>
      <div role="radio" aria-checked={on} tabIndex={0} onClick={onPick} onKeyDown={(event) => (event.key === " " || event.key === "Enter") && event.target === event.currentTarget && onPick()} className={cn("flex min-h-12 cursor-pointer items-center gap-3 px-4 py-2 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-inset", !on && "hover:bg-muted")}>
        {/* On a phone, where a name runs onto a second line, the icon and the count stay on its first. */}
        <div className="flex min-w-0 flex-1 items-start gap-3 sm:items-center">
          {Icon ? <span className="flex h-5 shrink-0 items-center"><Icon className={cn("size-4", on ? "text-primary" : "text-muted-foreground")} /></span> : null}
          <div className="flex min-w-0 flex-1 items-center gap-3 max-sm:items-start">
            <span className="flex min-w-0 max-w-full flex-1 items-baseline gap-1.5 text-sm font-medium">{name}</span>
            {facts}
          </div>
        </div>
        <PickMark on={on} />
      </div>
      {below}
    </div>
  );
}

/** The words around a collection's name in "Add to": a phone gives the row to the name, and they stay in what the row is called. */
const addToVerb = (chunks: ReactNode) => <span className="shrink-0 whitespace-nowrap max-sm:sr-only">{chunks}</span>;

/** Opens the screening's record of past changes. A screening's settings are inside its frame, which has that record. */
function PastChanges() {
  const frame = useFrame();
  const t = useTranslations("screening.form");
  return <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={frame?.openActivity}>{t("changes.activity")}</Button>;
}

/** Whoever settles conflicts where nobody else can be picked: the person who started the screening. */
function Settler({ person, you }: { person: Person | undefined; you: boolean }) {
  if (!person) return null;
  const reviewer = personReviewer(person, 0);
  return <span className="flex items-center gap-2 text-sm"><ReviewerMark reviewer={reviewer} className="size-5" /><ReviewerName reviewer={reviewer} you={you} /></span>;
}

/**
 * The words a criterion marks in each abstract for whoever votes, typed with commas between them. What is typed
 * stays here while the field has the keyboard, so a comma just typed isn't taken away.
 */
function MarkedWords({ id, criterion, n, onChange }: { id: string; criterion: Criterion; n: number; onChange: (terms: string[]) => void }) {
  const [typing, setTyping] = useState<string | null>(null);
  const t = useTranslations("screening.form");
  const words = (text: string) => [...new Set(text.split(",").map((term) => term.trim()).filter(Boolean))];
  const read = (text: string) => words(text).slice(0, MAX_TERMS);
  // Words past the most a criterion marks are said to be left out while they are typed, never dropped without a word.
  const over = typing !== null && words(typing).length > MAX_TERMS;
  return (
    <span className="block space-y-1">
      <Textarea id={id} rows={1} value={typing ?? criterion.terms.join(", ")} onChange={(event) => { setTyping(event.target.value); onChange(read(event.target.value)); }} onBlur={() => setTyping(null)} aria-label={t("criteria.wordsFor", { n })} placeholder={t("criteria.wordsPlaceholder")} className="min-h-8 resize-none py-1.5 text-sm field-sizing-content" aria-invalid={over || undefined} />
      {over ? <span className="block text-xs text-destructive">{t("criteria.wordsFull", { count: MAX_TERMS })}</span> : null}
    </span>
  );
}

/** Rows one page of what a source left out holds. */
const LEFT_PAGE = 8;

/**
 * The records a source held that the screening already had, a page at a time: each with the source whose record
 * stands for it, which opens that paper once the screening is running.
 */
function Merged({ jobId, sourceId, total, open, sources }: { jobId: Id<"screeningJobs">; sourceId: Id<"screeningSources">; total: number; /** The running screening, whose papers open. */ open: string | null; sources: Source[] }) {
  const t = useTranslations("screening.form");
  const rows = useCursorPageAt("records", api.screening.view.merged, inWorkspace(usePageWorkspace(), { jobId, sourceId }), LEFT_PAGE);
  return (
    <div className="space-y-2">
      {/* The list holds its rows' height from the first frame: how many there are is known before they are read. */}
      {rows.isLoading ? <ListRowsSkeleton rows={Math.min(total, LEFT_PAGE)} height={45} icon={false} label={t("papers.loadingList")} className="[&>div]:px-0" /> : (
      <ul className={cn("divide-y divide-border-subtle", rows.isStale && STALE_ROWS)} style={{ minHeight: Math.min(total, LEFT_PAGE) * 45 }}>
        {rows.items.map((row) => {
          // The source that brought the paper this record is the same as: another one, or this one where it lists the paper more than once.
          const from = row.paper?.sourceId === sourceId ? t("papers.mergedSame") : row.paper ? t("papers.mergedFrom", { source: sources.find((one) => one.id === row.paper!.sourceId)?.name ?? t("papers.mergedElsewhere") }) : t("papers.mergedGone");
          return (
            <li key={row.id} className="flex min-h-11 items-center gap-x-3 gap-y-1 py-1.5 max-sm:flex-wrap">
              <p dir="auto" className="min-w-0 flex-1 text-sm [overflow-wrap:anywhere] max-sm:basis-full">{row.name}</p>
              {row.paper && open ? <LinkChip href={papersHref(open, { paper: row.paper.id })} className="max-w-64 shrink-0 self-start"><span className="truncate">{from}</span></LinkChip> : <Chip className="max-w-64 shrink-0 self-start"><span className="truncate">{from}</span></Chip>}
            </li>
          );
        })}
      </ul>
      )}
      {/* Its pager is there from the first frame where the count says there is more than a page. */}
      {rows.hasPages || (rows.isLoading && total > LEFT_PAGE) ? <CommandCenterPagination className="pt-1" currentPage={rows.page} itemLabel={t("papers.pagerMerged")} steps={{ canPrevious: rows.canPrevious, canNext: rows.canNext, onPrevious: rows.previous, onNext: rows.next, offset: rows.offset, shown: rows.isLoading ? Math.min(total, LEFT_PAGE) : rows.items.length, total, pageCount: Math.ceil(total / LEFT_PAGE) }} /> : null}
    </div>
  );
}
/** A DOI the screening found no record of: put right where it was mistyped, or tried again as it is. The list is read again from its start, and a DOI found this time joins the screening. */
function CorrectDoi({ sourceId, doi, onList }: { sourceId: Id<"screeningSources">; doi: string; onList?: (file: Id<"_storage">, from: string, to: string) => void }) {
  const t = useTranslations("screening.form");
  const [text, setText] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const correct = useWorkspaceAction(api.screening.held.correctDoi);
  const send = (to: string) => {
    setBusy(true);
    void correct({ sourceId, from: doi, to: to.trim() }).then((file) => { onList?.(file, doi, to.trim()); setText(null); toast(t("papers.doiAgain")); }, (error: unknown) => showStyledToast("error", getErrorMessage(error, t("toast.failed")))).finally(() => setBusy(false));
  };
  // A DOI the index has no record of yet may have one by now: it is tried again as it is, or corrected first.
  if (text === null) {
    return (
      <span className="flex shrink-0 gap-1 self-start">
        <Button variant="ghost" size="sm" className="h-7 text-xs" disabled={busy} onClick={() => send(doi)}>{busy ? <Spinner className="size-3.5" /> : <RefreshCw />}{t("papers.tryAgain")}</Button>
        <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => setText(doi)}><PenLine />{t("papers.correctDoi")}</Button>
      </span>
    );
  }
  // The editor takes a line of its own under the DOI it corrects, whatever the width.
  return (
    <form className="flex basis-full items-center gap-2" onSubmit={(event) => { event.preventDefault(); send(text); }}>
      <Input autoFocus value={text} onChange={(event) => setText(event.target.value)} aria-label={t("papers.correctDoiFor", { doi })} className="h-8 min-w-0 flex-1 px-2 text-sm" />
      <Button type="submit" variant="outline" size="sm" className="h-8 shrink-0" disabled={busy || !text.trim()}>{busy ? <Spinner className="size-3.5" /> : <RefreshCw />}{t("papers.tryAgain")}</Button>
      <Button type="button" variant="ghost" size="sm" className="h-8 shrink-0" onClick={() => setText(null)}>{t("papers.cancel")}</Button>
    </form>
  );
}
/** What one of a running screening's sources held and didn't take, a page at a time, each with why. */
function LeftOut({ jobId, sourceId, total, dois = false, onList }: { jobId: Id<"screeningJobs">; sourceId: Id<"screeningSources">; total: number; /** A list of DOIs: one that wasn't found can be corrected, or tried again. */ dois?: boolean; /** The list a correction kept, for a screening still being set up, whose form starts it with that list. */ onList?: (file: Id<"_storage">, from: string, to: string) => void }) {
  const t = useTranslations("screening.form");
  const words = useWords();
  const rows = useCursorPageAt("records", api.screening.view.leftOut, inWorkspace(usePageWorkspace(), { jobId, sourceId }), LEFT_PAGE);
  return (
    <div className="space-y-2">
      {/* The list holds its rows' height from the first frame: how many there are is known before they are read. */}
      {rows.isLoading ? <ListRowsSkeleton rows={Math.min(total, LEFT_PAGE)} height={45} icon={false} label={t("papers.loadingList")} className="[&>div]:px-0" /> : (
      <ul className={cn("divide-y divide-border-subtle", rows.isStale && STALE_ROWS)} style={{ minHeight: Math.min(total, LEFT_PAGE) * 45 }}>
        {rows.items.map((row) => (
          <li key={row.id} className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 py-1.5">
            {/* A title is read in full here: this list is where someone finds out what was left out. */}
            <p dir="auto" className="min-w-0 flex-1 text-sm [overflow-wrap:anywhere] max-sm:basis-full">{row.name}</p>
            <StateChip tone="warning" icon={FileX} className="shrink-0 self-start">{words.t(`leftWhy.${row.why}`)}</StateChip>
            {dois && row.why === "record" ? <CorrectDoi sourceId={sourceId} doi={row.name} onList={onList} /> : null}
          </li>
        ))}
      </ul>
      )}
      {rows.hasPages || (rows.isLoading && total > LEFT_PAGE) ? <CommandCenterPagination className="pt-1" currentPage={rows.page} itemLabel={t("papers.pagerLeftOut")} steps={{ canPrevious: rows.canPrevious, canNext: rows.canNext, onPrevious: rows.previous, onNext: rows.next, offset: rows.offset, shown: rows.isLoading ? Math.min(total, LEFT_PAGE) : rows.items.length, total, pageCount: Math.ceil(total / LEFT_PAGE) }} /> : null}
    </div>
  );
}

/**
 * A saved search offered as a source. Its filters go with it once added, in the words its chips say them, so two
 * searches for the same words, or with no words, stay told apart wherever the screening names its sources.
 */
// ponytail: the filters are kept in the words of whoever added the search; reading them from the search itself would name them in each reader's language.
function SearchOfferRow({ search, onAdd, ...row }: Omit<ComponentProps<typeof OfferRow>, "onAdd"> & { search: ComponentProps<typeof FilterChips>["filters"]; onAdd: (filters: string[]) => void }) {
  const filters = useFilterLabels(search);
  return <OfferRow {...row} onAdd={() => onAdd(filters)} />;
}
