"use client";

import { useTranslations } from "next-intl";
import { sectionEditor, SectionShell } from "../section-shell";
import { CollectionsField } from "./collections-field";
import { CollectionsIcon } from "@/components/icons";

export const CollectionsSection = sectionEditor(["collections"], function CollectionsSection({
  libraryId,
  draft,
  review,
  patch,
  reset,
}) {
  const t = useTranslations("evidenceLibraryConfiguration.collections");
  return (
    <SectionShell
      sectionKey="collections"
      icon={CollectionsIcon}
      description={t("description")}
      review={review}
      reset={reset}
    >
      <CollectionsField
        libraryId={libraryId}
        value={draft.collections}
        onChange={(collections) =>
          patch((d) => {
            d.collections = collections;
            return d;
          })
        }
      />
    </SectionShell>
  );
});
