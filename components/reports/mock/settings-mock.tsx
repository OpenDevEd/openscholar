"use client";

// A mock of Settings > Admin > Publishing's Identifiers, for the publish mock (mock/publish-choices). Today Zenodo is
// locked on while Crossref is used. Here it is the publisher's to say, as Crossref and DOCiD are: it can go with every
// Crossref DOI, which is what every publisher has today, or be given to every report, left to the author, or switched
// off, as an organisation that registers its own DOIs may want. With it are the two settings the report's mock reads
// besides: how many of the services left to authors a report picks, and what of its DOI an author may change. Nothing is
// saved: what is picked is kept in the page's address, and the mock of a report reads it from there.

import NextLink from "next/link";
import { useSearchParams } from "next/navigation";
import { useQueryStates } from "nuqs";
import { useTranslations } from "next-intl";
import { AnimatePresence } from "motion/react";
import { DoiEditRow } from "@/components/reports/admin-settings";
import { StatusChip } from "@/components/evidence-libraries/configuration/status-chip";
import { ArrowLeft } from "@/components/icons";
import { PickRuleRow, ServiceRows } from "@/components/reports/identifier-settings";
import { LIST, Zone } from "@/components/settings/parts";
import { Button } from "@/components/ui/button";
import { SERVICES, SERVICE_IDS } from "@/lib/reports/identifiers";
import { LandingZone } from "@/components/reports/doi-landing";
import { OFFER, RULES, WITH, chooseOf, identifiersOf, landingsOf, pickable } from "./place";
import { MockPill } from "./publish-mock";
import { SAMPLES } from "./samples";

export function PublishSettingsMock() {
  const t = useTranslations("publishReports.identifiers");
  const [offer, setOffer] = useQueryStates(OFFER, { history: "replace" });
  const search = useSearchParams();
  const paired = offer.zenodo === WITH;
  // The settings as the real rows read them: paired, Zenodo is used whenever Crossref is.
  const ids = identifiersOf(offer);
  // What the series' DOIs start with, which the sample of what an author may type is drawn from: read off a report it
  // published, so the row is there from the first paint.
  const under = offer.crossref !== "off" ? SAMPLES.heritage.doi.replace(/\.[^.]+$/, "") : null;
  const used = SERVICE_IDS.filter((id) => ids.services[id].mode !== "off");
  return (
    <div className="space-y-6 pb-20">
      <Zone
        label={t("title")}
        aside={
          <span className="flex flex-wrap items-center justify-end gap-2">
            {used.map((id) => (
              <StatusChip key={id} tone={ids.services[id].mode === "required" ? "success" : "neutral"}>
                {SERVICES[id].name}
              </StatusChip>
            ))}
          </span>
        }
      >
        <ul className={LIST}>
          <ServiceRows
            ids={ids}
            connected={{ crossref: true, zenodo: true, docid: true }}
            // A report costs its licence's price whatever it registers with: no service adds to it.
            priced={false}
            hint={(id) => (id === "zenodo" ? (paired ? "Keeps a permanent copy of the PDF under every Crossref DOI." : "Keeps a permanent copy of the PDF. Without a Crossref DOI it gives the report one of its own.") : t(`hint_${id}`))}
            onService={(id, patch) => {
              if (patch.mode) void setOffer({ [id]: patch.mode });
              return Promise.resolve(true);
            }}
            withCrossref={{ on: paired, onChange: (on) => void (on && setOffer({ zenodo: WITH })), label: "With Crossref" }}
          />
          {/* How many of the services left to them an author picks, as the settings' own row asks it. */}
          <AnimatePresence initial={false}>
            {pickable(offer).length ? (
              <PickRuleRow
                key="pick"
                ids={identifiersOf(offer, true)}
                onChoose={(choose) => void setOffer({ choose: RULES.find((rule) => chooseOf(rule, pickable(offer).length).min === choose.min && chooseOf(rule, pickable(offer).length).max === choose.max) ?? "any" })}
              />
            ) : null}
          </AnimatePresence>
        </ul>
      </Zone>
      {/* What an author may change of the DOI their report is given, as the series' own settings ask it. */}
      {under ? (
        <Zone label="DOI">
          <ul className={LIST}>
            <DoiEditRow under={under} edit={offer.doiEdit} onChange={(doiEdit) => void setOffer({ doiEdit })} />
          </ul>
        </Zone>
      ) : null}
      {/* Where a report's Crossref DOI may lead, as the settings' own rows ask it. */}
      <LandingZone landings={landingsOf(offer)} crossrefOn={offer.crossref !== "off"} onChange={(place, on) => void setOffer({ [place === "page" ? "leadPage" : place === "notice" ? "leadNotice" : "leadOfficial"]: on })} />
      <MockPill raised>
        <span className="shrink-0 text-muted-foreground">Nothing here is saved</span>
        <Button asChild size="sm" className="shrink-0 rounded-full">
          <NextLink href={`/publish/mock?${search}`}>
            <ArrowLeft /> Back to the report
          </NextLink>
        </Button>
      </MockPill>
    </div>
  );
}
