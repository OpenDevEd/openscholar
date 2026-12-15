"use client";
import {useResultPages} from "@/lib/hooks/use-result-pages";
import {useTranslations} from "next-intl";
import {parseAsString, useQueryState} from "nuqs";
import {readTopicPublications} from "@/app/actions/topic-publications";
import type {TopicPublicationPage} from "@/lib/topics/publications";
import {PublicationListItem} from "@/components/evidence-libraries/publication-list-item";
import {Button} from "@/components/ui/button";
import {Spinner} from "@/components/ui/spinner";
import {ListEmpty, ListLoading} from "@/components/evidence-libraries/list-controls";
import {BookOpen, SearchX} from "@/components/icons";

/** The topic's library publications, loaded by the page so its tab can show the count. The server may send the first page with the page. */
export function useTopicLibraryResults(topicId: string, firstPage: TopicPublicationPage | null) {
  const [query, setQuery] = useQueryState("libraryQuery", parseAsString.withDefault(""));
  const sent = firstPage && !query ? [firstPage] : undefined;
  const {pages: results, showMore} = useResultPages((index, previous: TopicPublicationPage | null) => {
    if (index > 0 && !previous?.nextCursor) return null;
    return ["topic-publications", topicId, query, previous?.nextCursor ?? null] as const;
  }, ([, id, search, cursor]) => readTopicPublications(id, search, cursor), {fallbackData: sent});
  const papers = results.data?.flatMap(page => page.papers) ?? [];
  const unavailable = results.data?.some(page => page.unavailableCount);
  const complete = results.data?.at(-1)?.complete && !unavailable;
  // Unknown while loading; "10+" while more pages or libraries are still out.
  const count = results.data ? `${papers.length}${complete ? "" : "+"}` : undefined;
  // An incomplete first page can recover while the reader continues.
  const first = results.data?.[0];
  const loadMore = () => showMore(Boolean(first?.updating || first?.unavailableCount));
  return {query, setQuery, results, papers, unavailable, count, loadMore};
}

export function TopicLibraryResults({state: {query, results, papers, unavailable, loadMore}}: {state: ReturnType<typeof useTopicLibraryResults>}) {
  const t = useTranslations("topics");
  const updating = results.data?.some(page => page.updating);
  const more = results.data?.at(-1)?.nextCursor;
  return <div>
    {(results.error || unavailable || updating) && <div role="alert" className="flex flex-wrap items-center gap-3 px-6 py-4 text-sm"><span>{results.error ? t("publicationsFailed") : updating ? t("updating") : t("unavailable")}</span><Button variant="outline" size="sm" onClick={() => void results.setSize(1)}>{t("tryAgain")}</Button></div>}
    {/* The server may have sent the first records; the browser still reads them again, so loading only shows while there are none. */}
    {results.isLoading && !papers.length && <ListLoading label={t("loadingLibrary")} />}
    {papers.map(paper => <PublicationListItem key={paper.id} publication={paper} locations={paper.locations} />)}
    {!results.isLoading && !results.error && !papers.length && <ListEmpty icon={more || query ? SearchX : BookOpen}>{more ? t("noPageMatches") : query ? t("noLibraryMatches") : t("noLibraryRecords")}</ListEmpty>}
    {more && <div className="flex justify-center p-3"><Button variant="ghost" disabled={results.isValidating} onClick={() => void loadMore()}>{results.isValidating && <Spinner />}{t("showMore")}</Button></div>}
  </div>;
}
