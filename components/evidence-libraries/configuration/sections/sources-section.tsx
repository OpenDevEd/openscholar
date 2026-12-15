"use client";

import { useTranslations } from "next-intl";
import { sectionEditor, SectionShell } from "../section-shell";
import { SourcesField } from "./sources-field";
import { SourcesIcon } from "@/components/icons";

export const SourcesSection = sectionEditor(["ai", "content", "features", "sources"], function SourcesSection({
  libraryId,
  draft,
  review,
  patch,
  reset,
}) {
  const t = useTranslations("evidenceLibraryConfiguration.sources");
  return (
    <SectionShell
      sectionKey="sources"
      icon={SourcesIcon}
      description={t("description")}
      review={review}
      reset={reset}
    >
      <SourcesField
        libraryId={libraryId}
        value={draft.sources}
        onChange={(sources) =>
          patch((d) => {
            d.sources = sources;
            return d;
          })
        }
        aiReady={draft.features.ai && draft.ai.keySaved}
        tags={draft.content.tags}
        onTagsChange={(tags) =>
          patch((d) => {
            d.content.tags = tags;
            return d;
          })
        }
      />
    </SectionShell>
  );
});
