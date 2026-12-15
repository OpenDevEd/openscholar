"use client";

import { useRatedPapers } from "@/lib/research/reads";
import Link from "@/components/workspace-link";
import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import useSWR from "swr";
import { useResultPages } from "@/lib/hooks/use-result-pages";
import { ArrowUpRight, BookOpen, ChevronRight, Copy, Network, Search, TopicsIcon } from "@/components/icons";
import { toast } from "sonner";
import { readTopic, readTopicWorks } from "@/app/actions/topics";
import { LibraryPageShell } from "@/components/evidence-libraries/library-page-shell";
import { BAR_ACTION, BAR_LABEL } from "@/components/evidence-libraries/configuration/panel-header";
import { OpenAlexIcon } from "@/components/icons/openalex-icon";
import { LogoMark } from "@/components/logo";
import { SEARCH_SOURCE_NAMES } from "@/lib/search/source";
import { useSearchSource } from "@/lib/search/use-search-source";
import { PaperCard } from "@/components/paper-card";
import { PaperCardList } from "@/components/papers/list-icons";
import { AutoHeight } from "@/components/ui/auto-height";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { TooltipHint } from "@/components/ui/tooltip";
import { FocusMode } from "@/components/ui/focus-mode";
import { downloadLibraryItem, downloadLibraryEssentialItem } from "@/lib/library/download-handlers";
import { closeListFocus, usePaperFocus } from "@/lib/store/focus";
import type { TopicNode } from "@/lib/topics/catalog";
import { topicHref } from "@/lib/topics/links";
import { TopicLibraryResults, useTopicLibraryResults } from "./topic-library-results";
import type { TopicPublicationPage } from "@/lib/topics/publications";
import { ListEmpty, ListLoading, ListSearch, ListViewTabs } from "@/components/evidence-libraries/list-controls";
import { buildShareableUrl } from "@/lib/search-params";
import { type OpenAlexLimited, OpenAlexLimitedError, unlessLimited } from "@/lib/openalex/limited";

type TopicWorksPage = Exclude<Awaited<ReturnType<typeof readTopicWorks>>, OpenAlexLimited>;

export function TopicPage({ topic, path, related, detail: initialDetail, publications }: { topic: TopicNode; path: TopicNode[]; related: TopicNode[]; detail: Awaited<ReturnType<typeof readTopic>> | null; publications: TopicPublicationPage | null }) {
  const t = useTranslations("topics");
  const tc = useTranslations("common");
  const tToast = useTranslations("toast");
  const locale = useLocale();
  const [tab, setTab] = useState<"libraries" | "openalex">("libraries");
  const source = useSearchSource();
  const SourceIcon = source === "openalex" ? OpenAlexIcon : LogoMark;
  const library = useTopicLibraryResults(topic.id, publications);
  const [showRelated, setShowRelated] = useState(false);
  // The server sends the saved description; the browser only asks when that failed.
  const detail = useSWR(["topic", topic.id, source], ([, id]) => readTopic(id), {fallbackData: initialDetail ?? undefined, revalidateOnMount: !initialDetail, revalidateOnFocus: false});
  const { pages: works, showMore } = useResultPages((_page, previous: TopicWorksPage | null) => {
    if (tab !== "openalex" || (previous && !previous.meta.next_cursor)) return null;
    return ["topic-works", topic.id, previous?.meta.next_cursor ?? "*", source] as const;
  }, ([, id, cursor, reading]) => unlessLimited(readTopicWorks(id, cursor, reading)));
  // A paper is shown once its rating is read, so its card opens at its final size.
  const rated = useRatedPapers(works.data?.flatMap(page => page.results) ?? []);
  const papers = rated.papers;
  const loadingFirst = !papers.length && (works.isLoading || rated.loading);
  const loadingMore = works.isValidating || rated.loading;
  const total = works.data?.[0]?.meta.count ?? 0;
  const isFocusModeOpen = usePaperFocus((state) => state.open);

  return <LibraryPageShell icon={TopicsIcon} title={topic.name} backHref="/topics" backLabel={t("back")} actions={<>
    <TooltipHint label={tc("searchPapers")}><Button variant="outline" size="sm" className="w-8 px-0" aria-label={tc("searchPapers")} asChild><Link href={buildShareableUrl("", { area: [topic.id], sort: "cited_by_count:desc" })}><Search aria-hidden /></Link></Button></TooltipHint>
    <Button variant="outline" size="sm" className={BAR_ACTION} onClick={async () => {
      try { await navigator.clipboard.writeText(location.href); toast.success(t("linkCopied")); }
      catch { toast.error(t("copyFailed"), { description: tToast("copyFailedDescription") }); }
    }}><Copy aria-hidden /><span className={BAR_LABEL}>{t("copyLink")}</span></Button>
    {source === "openalex" && <Button variant="outline" size="sm" className={BAR_ACTION} asChild><a href={`https://openalex.org/${topic.id}`} target="_blank" rel="noreferrer"><OpenAlexIcon className="size-4 shrink-0" /><span className={BAR_LABEL}>OpenAlex</span><ArrowUpRight aria-hidden className="@max-3xl:hidden" /></a></Button>}
  </>} tabs={<ListViewTabs label={t("publicationsView")} value={tab} onChange={setTab} tabs={[
    {value: "libraries", label: tc("evidenceLibraries"), icon: <BookOpen aria-hidden className="size-3.5" />, count: library.count},
    {value: "openalex", label: SEARCH_SOURCE_NAMES[source], icon: <SourceIcon className="size-3.5 shrink-0" />, count: detail.data?.worksCount.toLocaleString(locale)},
  ]} />} filters={tab === "libraries" && <ListSearch aria-label={t("searchLibrary")} placeholder={t("searchPlaceholder")} value={library.query} maxLength={200} onChange={event => void library.setQuery(event.target.value)} />} filtersInCard intro={
    <div className="space-y-4 p-4 sm:p-6">
      <nav aria-label={t("classification")} className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
        {path.map((node, index) => <span key={node.id} className="inline-flex items-center gap-2">
          {index > 0 && <ChevronRight aria-hidden className="size-3" />}
          <Link href={topicHref(node.id, node.name)} className="hover:text-primary">{node.name}</Link>
        </span>)}
      </nav>
      {detail.data?.description && <p className="max-w-4xl text-sm leading-relaxed">{detail.data.description}</p>}
      {!detail.data && !detail.error && <Spinner aria-label={t("loadingDescription")} className="size-4 text-muted-foreground" />}
      {detail.error && <div role="alert" className="flex items-center gap-2 text-sm text-muted-foreground">{t("descriptionFailed")}<Button size="sm" variant="ghost" onClick={() => void detail.mutate()}>{t("tryAgain")}</Button></div>}
      {!!detail.data?.keywords.length && <div className="flex flex-wrap gap-2" aria-label={t("keywords")}>{detail.data.keywords.map(keyword => <Link key={keyword} href={buildShareableUrl("", { q: keyword })} className="rounded-md bg-inset px-2.5 py-1 text-xs text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary focus-visible:outline-2 focus-visible:outline-ring">{keyword}</Link>)}</div>}
      {!!related.length && <div>
        <Button variant="ghost" size="sm" className="-ms-3" aria-expanded={showRelated} onClick={() => setShowRelated(value => !value)}><Network aria-hidden />{showRelated ? t("hideRelated") : t("related")}<span className="text-muted-foreground">{related.length}</span></Button>
        {showRelated && <div className="mt-2 grid gap-1 sm:grid-cols-2">{related.map(node => <Link className="flex items-center justify-between gap-3 rounded-lg px-3 py-2 text-sm hover:bg-muted hover:text-primary" key={node.id} href={`/topics/${node.id}`}>{node.name}<ArrowUpRight aria-hidden className="size-3.5 shrink-0" /></Link>)}</div>}
      </div>}
    </div>
  }>
    {/* Keyed by tab, so the new list fades in instead of popping. */}
    <div key={tab} className="fade-enter">
    {tab === "libraries" ? <TopicLibraryResults state={library} /> : <AutoHeight className="duration-200 ease-in-out">
        <FocusMode isOpen={isFocusModeOpen} onClose={closeListFocus} papers={papers} onDownloadItem={downloadLibraryItem} onDownloadEssentialItem={downloadLibraryEssentialItem} />
        {works.error && <div role="alert" className="flex items-center gap-3 p-6 text-sm">{works.error instanceof OpenAlexLimitedError ? tToast("tooManyRequestsDescription") : t("publicationsFailed")}<Button variant="outline" size="sm" onClick={() => void works.mutate()}>{t("tryAgain")}</Button></div>}
        {/* Reserve the first screen of papers so a late reply never pushes a visible footer out of view. */}
        {loadingFirst && <div className="min-h-svh"><ListLoading label={t("loadingPublications")} /></div>}
        {papers.length > 0 && <PaperCardList count={papers.length} className="space-y-4 p-4 sm:p-6">
          {papers.map((paper, index) => <PaperCard key={paper.id} result={paper} resultIndex={index} viewMode="list-simple" onDownloadItem={downloadLibraryItem} onDownloadEssentialItem={downloadLibraryEssentialItem} />)}
        </PaperCardList>}
        {!loadingFirst && !works.error && !papers.length && <ListEmpty icon={SourceIcon}>{t("noPublications", {source: SEARCH_SOURCE_NAMES[source]})}</ListEmpty>}
        {!loadingFirst && works.data?.at(-1)?.meta.next_cursor && <div className="flex items-center justify-between gap-3 border-t border-border-subtle px-6 py-3">
          <span className="text-sm text-muted-foreground">{t("progress", { loaded: papers.length, total })}</span>
          <Button variant="ghost" size="sm" disabled={loadingMore} onClick={() => void showMore()}>{loadingMore && <Spinner />}{t("showMore")}</Button>
        </div>}
    </AutoHeight>}
    </div>
  </LibraryPageShell>;
}
