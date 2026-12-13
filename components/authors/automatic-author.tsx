"use client";
import { useTranslations } from "next-intl";
import { useState } from "react";
import type { AuthorWorksPage } from "@/app/actions/authors";
import { useAuthorWorks } from "./use-author-works";
import type { AuthorCard } from "@/lib/authors/card";
import { UserPlus } from "@/components/icons";
import { BAR_ACTION, BAR_LABEL } from "@/components/evidence-libraries/configuration/panel-header";
import { Button } from "@/components/ui/button";
import { api } from "@/convex/_generated/api";
import { readConvexErrorData } from "@/convex/lib/errors";
import type { Id } from "@/convex/_generated/dataModel";
import { OpenAlexLimitedError } from "@/lib/openalex/limited";
import { useSearchSource } from "@/lib/search/use-search-source";
import { useAppToast } from "@/lib/toast";
import { useWorkspaceRouter } from "@/lib/workspaces/href";
import { useWorkspaceMutation } from "@/lib/workspaces/url";
import { useWorkspaceFeatures } from "@/lib/workspaces/use-workspace-features";
import AuthorPage from "./author-page";
import type { AuthorProfile } from "./types";

/** Makes this author a hand-made profile, for whoever can make one, and opens its settings with the record linked. */
function ClaimAuthor({ card }: { card: AuthorCard }) {
  const claim = useWorkspaceMutation(api.authors.links.claim);
  const t = useTranslations("authorPages");
  const router = useWorkspaceRouter();
  const toast = useAppToast();
  const [claiming, setClaiming] = useState(false);
  if (!useWorkspaceFeatures().data?.createsAuthors) return null;
  return (
    <Button
      size="sm"
      className={BAR_ACTION}
      disabled={claiming}
      onClick={async () => {
        setClaiming(true);
        try {
          const id = await claim({ authorId: card.paired ?? card.id, knownAs: card.records, name: card.name });
          router.push(`/authors/${id}/configuration`);
        } catch (error) {
          toast.error(readConvexErrorData(error)?.message ?? t("couldNotCreateProfile"));
          setClaiming(false);
        }
      }}
    >
      <UserPlus />
      <span className={BAR_LABEL}>{t("claimAuthor")}</span>
    </Button>
  );
}

/** The page of any author in the index with no profile yet: the profile's own page, drawn from their record. */
export function AutomaticAuthor({ card, firstWorks }: { card: AuthorCard; firstWorks: AuthorWorksPage | null }) {
  const source = useSearchSource();
  const t = useTranslations("authorPages");
  const { error, ...works } = useAuthorWorks(card.id, source, firstWorks);
  const profile: AuthorProfile = {
    id: card.id as Id<"authorProfiles">,
    revision: 0,
    name: card.name,
    headline: "",
    affiliation: card.institution?.name ?? "",
    bio: "",
    website: "",
    linkedin: "",
    orcid: card.orcid ?? "",
    openalex: card.paired ?? card.id,
    featured: [],
    match: { id: card.id, name: card.name, affiliation: card.institution?.name ?? "", topics: "", works: [] },
  };
  return (
    <AuthorPage
      profile={profile}
      configuration={false}
      canEdit={false}
      onSave={async (next) => next}
      accessSection={null}
      papers={[]}
      publicationStatus={null}
      loadingPublications={false}
      loadingAuthors={false}
      openAlexAuthors={[]}
      {...works}
      onSearchAuthors={() => {}}
      openAlexError={error instanceof OpenAlexLimitedError ? error.message : error ? t("couldNotLoadThisAuthorS") : null}
      card={card}
      automatic
      extraActions={<ClaimAuthor card={card} />}
    />
  );
}
