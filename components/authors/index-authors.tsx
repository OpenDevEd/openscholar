"use client";
import { useFormatter, useTranslations } from "next-intl";
import { useMemo, type ReactNode } from "react";
import { usePaginatedQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { api } from "@/convex/_generated/api";
import { useResultPages } from "@/lib/hooks/use-result-pages";
import { searchIndexAuthors } from "@/app/actions/author-card";
import type { IndexAuthor } from "@/lib/authors/index-row";
import { ListLoading } from "@/components/evidence-libraries/list-controls";
import { ArrowUpRight } from "@/components/icons";
import { OpenAlexIcon } from "@/components/icons/openalex-icon";
import { LogoMark } from "@/components/logo";
import { AutoHeight } from "@/components/ui/auto-height";
import { Button } from "@/components/ui/button";
import { CountryFlag } from "@/components/ui/country-flag";
import { Spinner } from "@/components/ui/spinner";
import Link from "@/components/workspace-link";
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value";
import { useHeld } from "@/lib/hooks/use-held";
import { unlessLimited } from "@/lib/openalex/limited";
import { SEARCH_SOURCE_NAMES, type SearchSource } from "@/lib/search/source";
import { useSearchSource } from "@/lib/search/use-search-source";
import { cn } from "@/lib/utils";
import { AuthorAvatar } from "./author-avatar";
import { AUTHOR_PAGE_SIZE } from "./types";

/** One author from the index, as a profile's row reads, with their counts in place of a headline. */
function AuthorRow({ author, showId = true }: { author: IndexAuthor; showId?: boolean }) {
  const format = useFormatter();
  const t = useTranslations("entityCards");
  return (
    <li className="fade-enter">
      <Link href={`/authors/${author.id}`} className="group flex items-center gap-3 px-4 py-3 transition-colors hover:bg-muted/50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring">
        <AuthorAvatar className="me-1 size-10 shrink-0 self-start" />
        <div className="min-w-0 flex-1">
          {/* Several people, or several unpaired records of one, can share a name: its ID tells them apart. */}
          <p className="flex min-w-0 items-baseline gap-2"><span className="truncate text-sm font-medium group-hover:underline">{author.name}</span>{showId && <code className="hidden shrink-0 text-3xs font-normal text-muted-foreground sm:inline">{author.id}</code>}</p>
          <p className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
            {author.country && <CountryFlag countryCode={author.country} className="shrink-0" />}
            <span className="truncate">{author.institution ?? t("noInstitution")}</span>
          </p>
        </div>
        <div className="hidden shrink-0 grid-cols-[4.5rem_5.5rem] text-end sm:grid">
          <div>
            <p className="text-sm font-medium tabular-nums">{format.number(author.works)}</p>
            <p className="text-3xs text-muted-foreground">{t("papers")}</p>
          </div>
          <div>
            <p className="text-sm font-medium tabular-nums">{format.number(author.citations)}</p>
            <p className="text-3xs text-muted-foreground">{t("citations")}</p>
          </div>
        </div>
        <ArrowUpRight aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
      </Link>
    </li>
  );
}

/** Real authors under the search box, each opening their page: what a search finds, before anything is typed. */
function ExampleAuthors({ authors }: { authors: IndexAuthor[] }) {
  const t = useTranslations("authorPages");
  return (
    <section aria-label={t("authorExamplesLabel")} className="border-t border-border-subtle">
      <p className="px-4 pt-4 pb-1 text-xs font-medium text-muted-foreground">{t("authorExamplesLabel")}</p>
      <ul className="divide-y divide-border-subtle">{authors.map((author) => <AuthorRow key={author.id} author={author} showId={false} />)}</ul>
    </section>
  );
}

type ProfilePage = FunctionReturnType<typeof api.authors.profiles.list>;
type AuthorSearch = { search: string; examples: IndexAuthor[] };

function Matches({ held, children }: { held: boolean; children: ReactNode }) {
  return <div inert={held} aria-busy={held} className={cn("transition-opacity duration-200", held && "opacity-50")}>{children}</div>;
}

function ShowMore({ loading, disabled, onClick }: { loading: boolean; disabled?: boolean; onClick: () => void }) {
  const t = useTranslations("authorPages");
  return (
    <div className="flex justify-center border-t border-border-subtle p-3">
      <Button variant="ghost" size="sm" disabled={disabled || loading} onClick={onClick}>
        {loading && <Spinner />}{t("showMore")}
      </Button>
    </div>
  );
}

/** The profiles and index matches share a single sliding frame. Only plans that make profiles read them. */
export function AuthorResults({ search, creates, firstPage, examples }: AuthorSearch & { creates: boolean; firstPage: ProfilePage }) {
  const source = useSearchSource();
  const t = useTranslations("authorPages");
  const { results, status, loadMore } = usePaginatedQuery(api.authors.profiles.list, creates ? { search } : "skip", { initialNumItems: AUTHOR_PAGE_SIZE });
  const answer = useMemo(() => {
    if (!creates) return null;
    if (status === "LoadingFirstPage") return search ? undefined : firstPage;
    return { page: results, isDone: status === "Exhausted" };
  }, [creates, status, search, firstPage, results]);
  const { value, fresh } = useHeld(answer);
  const profiles = value?.page;
  return (
    <AutoHeight>
      {value && (
        <Matches held={!fresh}>
          {!!profiles?.length && <p className="border-t border-border-subtle px-4 pt-4 pb-1 text-xs font-medium text-muted-foreground">{t("authorProfilesLabel")}</p>}
          {!!profiles?.length && <ul className="divide-y divide-border-subtle">
            {profiles.map((profile) => (
              <li key={profile._id} className="fade-enter">
                <Link href={`/authors/${profile._id}`} className="group flex items-center gap-3 p-4 hover:bg-muted">
                  <AuthorAvatar photo={profile.photo} className="me-1 size-10 shrink-0 self-start" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium group-hover:underline">{profile.name}</p>
                    <p className="truncate text-xs text-muted-foreground">{profile.headline || profile.affiliation}</p>
                  </div>
                  <ArrowUpRight aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
                </Link>
              </li>
            ))}
          </ul>}
          {!value.isDone && <ShowMore loading={status === "LoadingMore"} disabled={fresh && status === "LoadingFirstPage"} onClick={() => loadMore(AUTHOR_PAGE_SIZE)} />}
        </Matches>
      )}
      <IndexResults key={source} search={search} source={source} profiles={profiles} examples={examples} />
    </AutoHeight>
  );
}

/** Keep the last answer only within the same index. An author with a matching profile shows there alone. */
function IndexResults({ search, profiles, examples, source }: AuthorSearch & { source: SearchSource; profiles?: ProfilePage["page"] }) {
  const t = useTranslations("authorPages");
  const typed = search.trim();
  const debounced = useDebouncedValue(typed);
  // Clearing the box goes back at once.
  const query = typed ? debounced : "";
  const { pages, showMore } = useResultPages(
    (page, previous: { authors: IndexAuthor[]; more: boolean } | null) => (query && (!previous || previous.more) ? (["index-authors", query, page + 1, source] as const) : null),
    ([, value, page, reading]) => unlessLimited(searchIndexAuthors(value, page, reading)),
    { revalidateFirstPage: false, revalidateOnFocus: false },
  );
  // Keep the rows still while typing and fetching. Clearing the box or a failed first page ends the hold.
  const { value: results, fresh } = useHeld(query ? pages.data ?? (pages.error ? null : undefined) : null);
  const pending = typed !== query || !fresh;
  // Profiles can answer first. Never reveal rows or examples suppressed in the held list.
  const { value: previous } = useHeld(pending ? undefined : profiles ?? null);
  const seen = new Set(profiles?.map((profile) => profile.openalex));
  if (previous && previous !== profiles) {
    for (const profile of previous) seen.add(profile.openalex);
  }
  const authors = (results ?? []).flatMap((page) => page.authors).filter((author) => {
    if (seen.has(author.id)) return false;
    seen.add(author.id);
    return true;
  });
  const more = results?.at(-1)?.more;
  const SourceIcon = source === "openalex" ? OpenAlexIcon : LogoMark;
  const showExamples = examples.length > 0 && !profiles?.length && !previous?.length && !results && !pages.error;
  const held = pending && (showExamples || !!results);
  return (
    <Matches held={held}>
      {showExamples ? <ExampleAuthors authors={examples} /> : query ? (
        <section aria-label={t("authorsIn", { source: SEARCH_SOURCE_NAMES[source] })} className="border-t border-border-subtle">
          <p className="flex items-center gap-2 px-4 pt-4 pb-1 text-xs font-medium text-muted-foreground">
            <SourceIcon className="size-3.5 shrink-0" />
            {t("authorsIn", { source: SEARCH_SOURCE_NAMES[source] })}
          </p>
          {!results && pages.isLoading && <ListLoading compact label={t("searchingAuthors")} />}
          {pages.error && <p className="px-4 py-3 text-sm text-muted-foreground">{t("couldNotSearchAuthors")}</p>}
          {results && !authors.length && <p className="fade-enter px-4 py-3 text-sm text-muted-foreground">{t("noAuthorsMatchYourSearch")}</p>}
          {!!authors.length && <ul className="divide-y divide-border-subtle">{authors.map((author) => <AuthorRow key={author.id} author={author} />)}</ul>}
          {more && <ShowMore loading={!pending && pages.isValidating} onClick={() => void showMore()} />}
        </section>
      ) : null}
    </Matches>
  );
}
