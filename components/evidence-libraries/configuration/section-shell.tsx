"use client";

import type { AppIcon } from "@/components/icons";
import type { Id } from "@/convex/_generated/dataModel";
import { useTranslations } from "next-intl";
import { memo, type ReactNode } from "react";
import {
  type ConfigurationDraft,
  type PageSectionKey,
  type SectionReview,
  type SectionState,
  sameDraftValue,
} from "@/lib/evidence-libraries/configuration/rules";
import { StatusChip, type StatusTone } from "./status-chip";
import { InlineNotice, SectionCard } from "./section-card";
import { ResetButton } from "./fields";
import { useReadOnly } from "./read-only";

type Field = keyof ConfigurationDraft;

export type SectionProps<K extends Field = Field> = {
  libraryId: Id<"evidenceLibraries">;
  draft: Pick<ConfigurationDraft, K>;
  review: SectionReview & {
    /** A refusal from the last save that belongs to this card. */
    refused: string | null;
    /** Someone else changed the saved copy while this card had edits. */
    elsewhere: boolean;
  };
  /** Update the draft. Return a new draft; the passed draft is a fresh clone. */
  patch: (update: (draft: ConfigurationDraft) => ConfigurationDraft) => void;
  /** Copy one card's values back from the saved rows. */
  reset: (sectionKey: PageSectionKey) => void;
};

/**
 * Each edit clones the draft. A card reads only its declared fields, plus the
 * review of the whole draft so warnings from other sections still reach it.
 */
export function sectionEditor<K extends Field>(
  fields: readonly K[],
  render: (props: SectionProps<K>) => ReactNode,
) {
  return memo(render, (a, b) =>
    a.libraryId === b.libraryId &&
    a.patch === b.patch &&
    a.reset === b.reset &&
    sameDraftValue(a.review, b.review) &&
    fields.every((field) => sameDraftValue(a.draft[field], b.draft[field])),
  );
}

export const STATE_TONE: Record<SectionState, StatusTone> = {
  complete: "success",
  edited: "warning",
  attention: "danger",
};

/**
 * Card for one configuration section: id for the rail, state chip,
 * per-section reset, and a list of problems when something is wrong.
 */
export function SectionShell({
  sectionKey,
  icon,
  description,
  review,
  reset,
  children,
}: Pick<SectionProps, "review" | "reset"> & {
  sectionKey: PageSectionKey;
  icon: AppIcon;
  description: ReactNode;
  children: ReactNode;
}) {
  const t = useTranslations("evidenceLibraryConfiguration");
  const { state, problems, changed, refused, elsewhere } = review;
  const readOnly = useReadOnly();
  return (
    <SectionCard
      id={`sec-${sectionKey}`}
      icon={icon}
      title={t(`sections.${sectionKey}`)}
      description={description}
      aside={readOnly ? undefined : (
        <span className="flex items-center gap-2">
          {changed ? <ResetButton onClick={() => reset(sectionKey)} /> : null}
          <StatusChip tone={STATE_TONE[state]} data-section-state={state}>
            {t(`sectionState.${state}`)}
          </StatusChip>
        </span>
      )}
      data-section-state={state}
    >
      {refused ? (
        <InlineNotice
          tone="danger"
          role="alert"
          title={t("saveRefused")}
          data-save-refused
        >
          {refused}
        </InlineNotice>
      ) : null}
      {elsewhere ? (
        // The card's own gap is inside the row, so the fields below move down with it instead of jumping.
        <div className="row-open mb-0">
          <div className="min-h-0 overflow-hidden pb-4">
            <InlineNotice
              tone="warning"
              role="status"
              title={t("savedElsewhere")}
              data-saved-elsewhere
            >
              {t("savedElsewhereBody")}
            </InlineNotice>
          </div>
        </div>
      ) : null}
      {problems.length > 0 ? (
        <InlineNotice tone="danger" data-problems>
          <ul className="list-disc space-y-0.5 ps-4">
            {problems.map((problem) => (
              <li key={problem}>{t(`problems.${problem}`)}</li>
            ))}
          </ul>
        </InlineNotice>
      ) : null}
      {children}
    </SectionCard>
  );
}
