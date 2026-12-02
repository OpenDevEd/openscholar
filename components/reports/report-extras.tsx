"use client";

// A report's details that a paper's record has no place for, in the paper page's own sections (plans/publish-reports).
import { parseAsInteger, useQueryState } from "nuqs";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { Section } from "@/components/papers/paper-page";
import { Paged, pagerOf } from "@/components/settings/parts";
import { getRegionDisplayName } from "@/lib/i18n/region-names";
import { CountryFlag } from "@/components/ui/country-flag";
import { ExternalLink, FileText, Link2, Lock, PenLine } from "@/components/icons";
import { Button } from "@/components/ui/button";
import Link from "next/link";
import WorkspaceLink from "@/components/workspace-link";
import { AuthorName } from "@/components/papers/paper-entities";
import { buildShareableUrl } from "@/lib/search-params";
import { useVocabulary } from "@/lib/openalex/use-vocabulary";
import { useKindName, useRelationName, useRoleName } from "@/components/reports/words";
import { TooltipHint } from "@/components/ui/tooltip";
import { isAuthor, linkHref, supplementAddress, type FileAccess, type Metadata, type Supplement } from "@/lib/reports/report";
import { useBytes } from "@/lib/files/use-bytes";
import { cn } from "@/lib/utils";

const CHIP = "inline-flex h-6 items-center gap-1.5 rounded-md bg-inset px-2 text-xs text-muted-foreground";
/** A chip that starts a search by what it names, as the page's goals and keywords do. */
const FILTER_CHIP = `${CHIP} transition-colors hover:bg-primary/10 hover:text-primary focus-visible:outline-2 focus-visible:outline-ring`;
const REFS_PER_PAGE = 8;
const REF_ROW = 24;

/** A place's name: a country's, or a region's as the country filter names it ("africa", "eastern_africa"). */
export function usePlaceName() {
  const locale = useLocale();
  const tf = useTranslations("searchFilters");
  return (id: string) => getRegionDisplayName(id, locale, (key) => (tf as (key: string) => string)(key));
}

/** Under the authors: who did what, what the report cites, and where its data and code are. */
export function ReportMain({ m, reportKey, filesOut }: { m: Metadata; reportKey: string; /** Its readers get its files now: an uploaded supplement opens only then, as its PDF does. */ filesOut: boolean }) {
  const t = useTranslations("publishReports.page");
  const roleName = useRoleName();
  const relationName = useRelationName();
  const kindName = useKindName();
  // Everyone the report credits for what they did, and everyone who isn't one of its authors, with their role.
  const credited = m.authors.filter((a) => a.roles.length || !isAuthor(a));
  const links = m.relations.flatMap((r) => {
    const href = linkHref(r.target);
    return href ? [{ ...r, href }] : [];
  });
  // The page of references is in the address, and turning it is a step in the browser's history.
  const [page, setPage] = useQueryState("refs", parseAsInteger.withDefault(1).withOptions({ history: "push", scroll: false }));
  // The works it cites as their list writes them, where its author gave them so; else by their DOIs.
  const cited = m.citations ?? m.references.map((doi) => ({ text: "", doi }));
  const refs = pagerOf(cited.length, REFS_PER_PAGE, page, (next) => void setPage(next));
  const shownRefs = cited.slice((refs.page - 1) * REFS_PER_PAGE, refs.page * REFS_PER_PAGE);
  return (
    <>
      {credited.length ? (
        <Section id="report-contributions" title={t("contributions")}>
          <ul className="space-y-3">
            {credited.map((a) => (
              <li key={a.name} className="text-sm">
                <p className="font-medium"><AuthorName id={a.openalexId} name={a.name} /></p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {isAuthor(a) ? null : <span className={cn(CHIP, "font-medium text-foreground")}>{kindName(a.kind!)}</span>}
                  {a.roles.map((role) => (
                    <span key={role} className={CHIP}>
                      {roleName(role)}
                    </span>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
      {links.length ? (
        <Section id="report-links" title={t("links")}>
          <ul className="divide-y divide-border-subtle overflow-hidden rounded-xl border border-border-subtle">
            {links.map((r) => (
              <li key={r.href}>
                <a href={r.href} target="_blank" rel="noopener noreferrer" className="flex h-11 items-center gap-3 px-3 text-sm transition-colors hover:bg-muted">
                  <span className={CHIP}>{relationName(r.kind)}</span>
                  <span className="min-w-0 flex-1 truncate font-mono text-xs">{r.target}</span>
                  <ExternalLink className="size-3.5 shrink-0 text-muted-foreground" />
                </a>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
      {m.supplements?.length ? <SupplementList supplements={m.supplements} reportKey={reportKey} filesOut={filesOut} /> : null}
      {cited.length ? (
        <Section id="report-references" title={t("references")} count={cited.length}>
          <Paged pager={refs} rowHeight={REF_ROW} label={t("referencesPager")}>
          <ul>
            {shownRefs.map((c, at) => (
              // One line a reference, so a page of them is always as tall; the rest of a long one shows on hover.
              <li key={`${refs.page}-${at}`} style={{ height: REF_ROW }} className="flex min-w-0 items-center gap-1.5">
                {c.text ? (
                  <>
                    <TooltipHint label={c.text} onlyWhenClipped>
                      <span className="min-w-0 truncate text-xs text-muted-foreground">{c.text}</span>
                    </TooltipHint>
                    {c.doi ? (
                      <a href={`https://doi.org/${c.doi}`} target="_blank" rel="noopener noreferrer" aria-label={t("openDoi", { doi: c.doi })} className="shrink-0 text-muted-foreground hover:text-primary">
                        <ExternalLink className="size-3.5" />
                      </a>
                    ) : null}
                  </>
                ) : (
                  <a href={`https://doi.org/${c.doi}`} target="_blank" rel="noopener noreferrer" className="font-mono text-xs text-muted-foreground underline-offset-4 hover:text-primary hover:underline">
                    {c.doi}
                  </a>
                )}
              </li>
            ))}
          </ul>
          </Paged>
        </Section>
      ) : null}
    </>
  );
}

/** In the sidebar: the places the report is about and how it was studied. */
/**
 * Under a report's cover, to anyone, when its PDF is held back: that it is private, and until when. Its page offers no PDF
 * then, so a reader isn't left looking for one.
 */
export function ReportFileNote({ access }: { access: FileAccess }) {
  const t = useTranslations("publishReports.page");
  const format = useFormatter();
  return (
    <p className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground">
      <Lock aria-hidden className="size-3.5 shrink-0" />
      {access.mode === "embargo" ? t("fileUntil", { date: format.dateTime(new Date(`${access.until}T00:00:00Z`), { dateStyle: "long", timeZone: "UTC" }) }) : t("filePrivate")}
    </p>
  );
}

export function ReportSide({ m }: { m: Metadata }) {
  const t = useTranslations("publishReports.page");
  const placeName = usePlaceName();
  const designs = useVocabulary().studyDesigns.filter((d) => m.studyDesigns.includes(d.id));
  return (
    <>
      {m.countries.length ? (
        <Section id="report-places" title={t("places")}>
          <div className="flex flex-wrap gap-1.5">
            {m.countries.map((code) => (
              // A search of works about the place, as the search's Country focus finds them.
              <WorkspaceLink key={code} href={buildShareableUrl("", { focus: [code] })} className={FILTER_CHIP}>
                {code.length === 2 ? <CountryFlag countryCode={code} /> : null}
                {placeName(code)}
              </WorkspaceLink>
            ))}
          </div>
        </Section>
      ) : null}
      {designs.length ? (
        <Section id="report-design" title={t("studyDesign")}>
          <div className="flex flex-wrap gap-1.5">
            {designs.map((d) => (
              // Not a search: our index refuses the study design filter (study_designs.id), checked 2026-11-30.
              <span key={d.id} className={CHIP}>
                {d.name}
              </span>
            ))}
          </div>
        </Section>
      ) : null}
    </>
  );
}

/** On a report's own page, for its workspace, at the end of the row of actions: the way to correct its details, which opens them on the Publish page.
 * With changes already waiting, it opens where they stand. */
export function CorrectReport({ id, waiting, slug }: { id: string; waiting: boolean; /** Its workspace's address: an organisation's slug, or null for its owner's own. */ slug: string | null }) {
  // The report's own workspace, whichever the page was opened in: a plain address, not one this workspace's links make.
  const t = useTranslations("publishReports.page");
  const publish = `${slug ? `/o/${slug}` : ""}/publish?report=${id}`;
  return (
    <Button size="sm" variant="outline" asChild>
      <Link href={waiting ? publish : `${publish}&correct=true`}>
        <PenLine aria-hidden />
        {t(waiting ? "seeChanges" : "correct")}
      </Link>
    </Button>
  );
}

/**
 * A report's supplements (#1697): each uploaded one opens at its own address while the report's readers get its files,
 * and each linked one where it lives. One taken off the report stays listed, struck through, with when.
 */
function SupplementList({ supplements, reportKey, filesOut }: { supplements: Supplement[]; reportKey: string; filesOut: boolean }) {
  const t = useTranslations("publishReports.page");
  const format = useFormatter();
  const bytes = useBytes();
  const held = !filesOut && supplements.some((supplement) => supplement.file && supplement.removedAt === undefined);
  return (
    <Section id="report-supplements" title={t("supplements")}>
      {held ? <p className="mb-2 flex items-center gap-1.5 text-xs text-muted-foreground"><Lock className="size-3.5 shrink-0" /> {t("supplementsHeld")}</p> : null}
      <ul className="divide-y divide-border-subtle overflow-hidden rounded-xl border border-border-subtle">
        {supplements.map((supplement) => {
          const gone = supplement.removedAt !== undefined;
          const href = gone ? null : supplement.file ? (filesOut ? supplementAddress(reportKey, supplement.id) : null) : supplement.url ? linkHref(supplement.url) : null;
          const Icon = supplement.file ? FileText : Link2;
          const body = (
            <>
              <Icon className="mt-0.5 size-4 shrink-0 self-start text-muted-foreground" />
              <span className="min-w-0 flex-1 space-y-0.5">
                <span className={cn("block text-sm font-medium", gone && "text-muted-foreground line-through decoration-muted-foreground/50")}>{supplement.title}</span>
                {supplement.description && !gone ? <span className="block text-xs text-pretty text-muted-foreground">{supplement.description}</span> : null}
                <span className="flex flex-wrap items-center gap-x-3 text-xs text-muted-foreground">
                  {supplement.file ? <span className="min-w-0 truncate">{supplement.file.name}</span> : null}
                  {supplement.file ? <span className="tabular-nums">{bytes(supplement.file.bytes)}</span> : supplement.url && supplement.url !== supplement.title ? <span className="min-w-0 truncate font-mono">{supplement.url}</span> : null}
                  {gone ? <span>{t("supplementRemoved", { date: format.dateTime(supplement.removedAt!, { dateStyle: "medium" }) })}</span> : null}
                </span>
              </span>
              {href ? <ExternalLink className="mt-0.5 size-3.5 shrink-0 self-start text-muted-foreground" /> : null}
            </>
          );
          return (
            <li key={supplement.id}>
              {href ? (
                <a href={href} target="_blank" rel="noopener noreferrer" className="flex items-start gap-3 px-3 py-2.5 transition-colors hover:bg-muted">
                  {body}
                </a>
              ) : (
                <div className="flex items-start gap-3 px-3 py-2.5">{body}</div>
              )}
            </li>
          );
        })}
      </ul>
    </Section>
  );
}
