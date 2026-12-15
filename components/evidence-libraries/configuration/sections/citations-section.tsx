"use client";

import { useTranslations } from "next-intl";
import { EXPORT_FORMATS, settleFeatures } from "@/lib/evidence-libraries/configuration/rules";
import { FieldGroup, ToggleRow } from "../fields";
import { sectionEditor, SectionShell } from "../section-shell";
import { QuoteIcon } from "@/components/icons";

export const CitationsSection = sectionEditor(["citations", "exports"], function CitationsSection({
  draft,
  review,
  patch,
  reset,
}) {
  const t = useTranslations("evidenceLibraryConfiguration.citations");
  return (
    <SectionShell
      sectionKey="citations"
      icon={QuoteIcon}
      description={t("description")}
      review={review}
      reset={reset}
    >
      <ToggleRow
        label={t("showUrl")}
        hint={t("showUrlHint")}
        checked={draft.citations.showUrl}
        onChange={(checked) =>
          patch((d) => {
            d.citations.showUrl = checked;
            return d;
          })
        }
      />
      <FieldGroup title={t("exportsHeading")}>
        {EXPORT_FORMATS.map((format) => (
          <ToggleRow
            key={format}
            data-format={format}
            label={t(`formats.${format}`)}
            hint={t(`formatHints.${format}`)}
            checked={draft.exports[format]}
            onChange={(checked) =>
              patch((d) => {
                d.exports[format] = checked;
                return settleFeatures(d);
              })
            }
          />
        ))}
      </FieldGroup>
    </SectionShell>
  );
});
