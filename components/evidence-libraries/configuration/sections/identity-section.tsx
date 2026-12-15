"use client";

import { Copy, GlobeIcon } from "@/components/icons";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { SCHEMA_LIMITS } from "@/lib/evidence-libraries/configuration/rules";
import { Field } from "../section-card";
import { ReadOnlyValue, ToggleRow, UploadField } from "../fields";
import { sectionEditor, SectionShell } from "../section-shell";

const LIMITS = SCHEMA_LIMITS.identity;

export const IdentitySection = sectionEditor(["identity"], function IdentitySection({
  draft,
  review,
  patch,
  reset,
}) {
  const t = useTranslations("evidenceLibraryConfiguration.identity");
  const identity = draft.identity;

  function copyAddress() {
    navigator.clipboard?.writeText(identity.baseUrl).catch(() => {});
    toast.success(t("copied"), { description: identity.baseUrl });
  }

  return (
    <SectionShell
      sectionKey="identity"
      icon={GlobeIcon}
      description={t("description")}
      review={review}
      reset={reset}
    >
      <Field
        label={t("nameLabel")}
        counter={`${identity.name.length} / ${LIMITS.name}`}
        error={!identity.name.trim() ? t("nameError") : null}
      >
        {(id, invalid) => (
          <Input
            id={id}
            maxLength={LIMITS.name}
            className="bg-background"
            value={identity.name}
            aria-invalid={invalid || undefined}
            onChange={(e) =>
              patch((d) => {
                d.identity.name = e.target.value;
                return d;
              })
            }
          />
        )}
      </Field>

      <ToggleRow
        label={t("showNameLabel")}
        hint={t("showNameHint")}
        checked={identity.showName}
        onChange={(checked) =>
          patch((d) => {
            d.identity.showName = checked;
            return d;
          })
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 [&>*]:min-w-0">
        <Field
          label={t("shortNameLabel")}
          hint={t("shortNameHint")}
          counter={`${identity.shortName.length} / ${LIMITS.shortName}`}
          error={!identity.shortName.trim() ? t("shortNameError") : null}
        >
          {(id, invalid) => (
            <Input
              id={id}
              maxLength={LIMITS.shortName}
              className="bg-background"
              value={identity.shortName}
              aria-invalid={invalid || undefined}
              onChange={(e) =>
                patch((d) => {
                  d.identity.shortName = e.target.value;
                  return d;
                })
              }
            />
          )}
        </Field>
        <Field label={t("addressLabel")} hint={t("addressHint")}>
          {(id) => (
            <div className="flex min-w-0 gap-1.5">
              <ReadOnlyValue id={id} value={identity.baseUrl} className="min-w-0 flex-1" />
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label={t("copyAddress")}
                onClick={copyAddress}
              >
                <Copy />
              </Button>
            </div>
          )}
        </Field>
      </div>

      <Field
        label={t("taglineLabel")}
        hint={t("taglineHint")}
        counter={`${identity.tagline.length} / ${LIMITS.tagline}`}
      >
        {(id) => (
          <Input
            id={id}
            maxLength={LIMITS.tagline}
            className="bg-background"
            value={identity.tagline}
            placeholder={t("taglinePlaceholder")}
            onChange={(e) =>
              patch((d) => {
                d.identity.tagline = e.target.value;
                return d;
              })
            }
          />
        )}
      </Field>

      <Field
        label={t("searchTitleLabel")}
        hint={t("searchTitleHint")}
        counter={`${identity.searchTitle.length} / ${LIMITS.searchTitle}`}
      >
        {(id) => (
          <Input
            id={id}
            maxLength={LIMITS.searchTitle}
            className="bg-background"
            value={identity.searchTitle}
            placeholder={t("searchTitlePlaceholder")}
            onChange={(e) =>
              patch((d) => {
                d.identity.searchTitle = e.target.value;
                return d;
              })
            }
          />
        )}
      </Field>

      <Field
        label={t("descriptionLabel")}
        hint={t("descriptionHint")}
        counter={`${identity.description.length} / ${LIMITS.description}`}
      >
        {(id) => (
          <Textarea
            id={id}
            maxLength={LIMITS.description}
            className="bg-background"
            value={identity.description}
            onChange={(e) =>
              patch((d) => {
                d.identity.description = e.target.value;
                return d;
              })
            }
          />
        )}
      </Field>

      <UploadField
        label={t("shareImageLabel")}
        hint={t("shareImageHint")}
        kind="shareImage"
        optional
        value={identity.assets.shareImage || null}
        onChange={(url) =>
          patch((d) => {
            d.identity.assets.shareImage = url ?? "";
            return d;
          })
        }
      />
    </SectionShell>
  );
});
