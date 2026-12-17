"use client";

// Settings > Admin > Publishing (plans/identifier-services): how each identifier service is used for reports
// (always, the author's pick, off), what it adds to the price, what authors pick, and which identifier the byline
// prints. Communities never register DOCiDs; they show the ones their records come with.

import { EASE } from "@/lib/motion";
import { useMutation } from "convex/react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { AnimatePresence, motion } from "motion/react";
import { api } from "@/convex/_generated/api";
import { DIVIDED_ROW, LIST, LOCKED_LOOK, Locked, Segmented, Shut, Zone, useWithinLocked } from "@/components/settings/parts";
import { StatusChip } from "@/components/evidence-libraries/configuration/status-chip";
import { FadeImage } from "@/components/ui/fade-image";
import { AutoHeight } from "@/components/ui/auto-height";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { ArrowDown, ArrowUp, FileText } from "@/components/icons";
import { PriceInput } from "@/components/reports/saved-input";
import { useFailed } from "@/components/reports/words";
import { useScopeArgs } from "@/components/reports/settings-scope";
import { SERVICES, SERVICE_IDS, clampChoose, optionalOf, printable, settingsProblem, type Identifiers, type ServiceId, type ServiceMode } from "@/lib/reports/identifiers";
import { cn } from "@/lib/utils";

/**
 * On a phone at large text a service's controls are wider than its row: there they shrink and wrap, the choices onto
 * a second line, rather than widening the page. Where they fit, nothing changes.
 */
const CONTROLS = "flex shrink-0 items-center gap-3 max-sm:min-w-0 max-sm:shrink max-sm:flex-wrap";

/** A service's mark, at the height its row's text needs. */
export function ServiceMark({ id, className }: { id: ServiceId; className?: string }) {
  const [width, height] = SERVICES[id].shape;
  return (
    // The frame has the logo's shape from first paint and the picture fades into it, so what follows doesn't slide over when it arrives.
    <span role="img" aria-label={SERVICES[id].name} className={cn("inline-block h-5 shrink-0", className)} style={{ aspectRatio: `${width} / ${height}` }}>
      {/* Crossref's mark is dark letters: on a dark page it gets a white tile. On a light one it needs none, and on a grey row the tile showed as a box. */}
      <FadeImage src={SERVICES[id].logo} className={cn("block size-full", id === "crossref" && "dark:rounded dark:bg-white dark:p-px")} />
    </span>
  );
}

/** What a service adds to a report's price, in a box that works as the Prices boxes above it do. */
function AddOn({ id, price, onSave }: { id: ServiceId; price: number; onSave: (dollars: number) => Promise<boolean> }) {
  const t = useTranslations("publishReports.identifiers");
  return (
    <span className="flex items-center gap-1">
      <span className="text-sm text-muted-foreground">+$</span>
      <PriceInput value={price} onSave={onSave} ariaLabel={t("addOn", { service: SERVICES[id].name })} className="w-16" />
    </span>
  );
}

/** How many of the services left to the author a report has to pick: any, at least one, or exactly one. A row of the list, which opens as the first service is left to them. */
export function PickRuleRow({ ids, onChoose }: { ids: Identifiers; onChoose: (choose: Identifiers["choose"]) => void }) {
  const t = useTranslations("publishReports.identifiers");
  const optional = optionalOf(ids);
  const rules = [
    { id: "any", label: t("anyOf"), min: 0, max: optional.length },
    { id: "one", label: t("atLeastOne"), min: 1, max: optional.length },
    ...(optional.length > 1 ? [{ id: "exactly", label: t("exactlyOne"), min: 1, max: 1 }] : []),
  ];
  const rule = rules.find((r) => r.min === ids.choose.min && Math.min(ids.choose.max, optional.length) === r.max)?.id ?? "any";
  return (
    <motion.li initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.3, ease: EASE }} className={`overflow-hidden ${DIVIDED_ROW}`}>
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-3.5">
        <span className="min-w-0">
          <span className="block text-sm font-medium">{t("pick")}</span>
          <span className="block text-xs text-muted-foreground">{t("pickHint", { services: optional.map((id) => SERVICES[id].name).join(" + ") })}</span>
        </span>
        <Segmented
          wraps
          label={t("pick")}
          value={rule}
          onChange={(picked) => {
            const r = rules.find((x) => x.id === picked)!;
            onChoose({ min: r.min, max: r.max });
          }}
          options={rules.map(({ id, label }) => ({ id, label }))}
        />
      </div>
    </motion.li>
  );
}

export function IdentifierSettings({ identifiers: ids, connected, bylineOff }: { identifiers: Identifiers; /** The services whose accounts are set under Registration. */ connected: Record<ServiceId, boolean>; /** No byline is asked for, so no identifier is printed in one: the order it would go by is kept but not used. */ bylineOff: boolean }) {
  const t = useTranslations("publishReports.identifiers");
  const failed = useFailed();
  const withinLocked = useWithinLocked();
  // A choice moves at once and the server's answer follows; a refusal moves it back.
  const at = useScopeArgs();
  const save = useMutation(api.reports.settings.update).withOptimisticUpdate((store, { identifiers }) => {
    const now = store.getQuery(api.reports.settings.admin, at);
    if (now && identifiers) store.setQuery(api.reports.settings.admin, at, { ...now, identifiers });
  });
  const update = (patch: { identifiers: Identifiers }) => save({ ...at, ...patch });
  // Settings an author couldn't sign under are refused here, with why, before anything is sent: the server refuses them too.
  const set = (next: Identifiers) => {
    const problem = settingsProblem(next);
    if (problem) return (toast.error(t(`problem_${problem}`)), Promise.resolve(false));
    return update({ identifiers: next }).then(
      () => true,
      (error) => (failed(error), false),
    );
  };
  // A mode moved keeps the pick rule possible: never more picks than there are services to pick from.
  const service = (id: ServiceId, patch: Partial<Identifiers["services"][ServiceId]>) => set(clampChoose({ ...ids, services: { ...ids.services, [id]: { ...ids.services[id], ...patch } } }, ids));
  const optional = optionalOf(ids);
  const order = ids.citeFirst;
  const move = (id: ServiceId, by: -1 | 1) => {
    const at = order.indexOf(id);
    const next = [...order];
    [next[at], next[at + by]] = [next[at + by]!, next[at]!];
    void set({ ...ids, citeFirst: next });
  };
  const on = SERVICE_IDS.filter((id) => connected[id] && ids.services[id].mode !== "off");
  // Where no byline is asked for, a Crossref DOI is printed nowhere: its row says only what it is, as its card does to authors.
  const flow = useTranslations("publishReports.flow.identifiers");
  const hint = (id: ServiceId) => (id === "crossref" && bylineOff ? flow("gives_crossrefPlain") : t(`hint_${id}`));

  return (
    <Zone
      label={t("title")}
      aside={
        <span className="flex flex-wrap items-center justify-end gap-2">
          {on.map((id) => (
            <StatusChip key={id} tone={ids.services[id].mode === "required" ? "success" : "neutral"}>
              {SERVICES[id].name}
            </StatusChip>
          ))}
        </span>
      }
    >
      <ul className={LIST}>
        <ServiceRows ids={ids} connected={connected} hint={hint} onService={service} />
        <AnimatePresence initial={false}>
          {optional.length ? <PickRuleRow key="pick" ids={ids} onChoose={(choose) => void set({ ...ids, choose })} /> : null}
        </AnimatePresence>
        {/* With no byline asked for the order prints nothing, and is drawn paler for it, but it stays in use: it
            still picks a report's first identifier, and "Mint at signing" is what lets a DOCiD be that one. Not
            paler twice over where the whole section is locked. */}
        <li className={cn("space-y-2.5 px-4 py-3.5 transition-opacity", bylineOff && !withinLocked && "opacity-60")}>
          <span className="block min-w-0">
            <span className="block text-sm font-medium">{t("byline")}</span>
            <span className="block text-xs text-muted-foreground">{t(bylineOff ? "bylineHintOff" : "bylineHint")}</span>
          </span>
          <ol className="space-y-1.5">
            {order.map((id, at) => (
              <motion.li key={id} layout="position" transition={{ duration: 0.3, ease: EASE }} className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl bg-inset px-3 py-2">
                <span className="w-4 text-center text-xs tabular-nums text-muted-foreground">{at + 1}</span>
                <span className="flex min-w-0 flex-1 items-center">
                  <ServiceMark id={id} />
                </span>
                {id === "docid" ? (
                  <label className="flex items-center gap-2 text-xs text-muted-foreground">
                    {t("mintAtSigning")}
                    <Switch checked={ids.docidAtSigning} onCheckedChange={(docidAtSigning) => void set({ ...ids, docidAtSigning })} aria-label={t("mintAtSigning")} />
                  </label>
                ) : null}
                {printable(ids, id) ? null : (
                  <Locked why={t("notPrintableWhy")} className="max-sm:min-w-0" inner="gap-3 max-sm:min-w-0 max-sm:flex-wrap">
                    <span className="text-xs text-muted-foreground">{t("notPrintable")}</span>
                  </Locked>
                )}
                <span className="flex">
                  <Button variant="ghost" size="icon-xs" aria-label={t("moveUp", { service: SERVICES[id].name })} disabled={at === 0} onClick={() => move(id, -1)}>
                    <ArrowUp />
                  </Button>
                  <Button variant="ghost" size="icon-xs" aria-label={t("moveDown", { service: SERVICES[id].name })} disabled={at === order.length - 1} onClick={() => move(id, 1)}>
                    <ArrowDown />
                  </Button>
                </span>
              </motion.li>
            ))}
          </ol>
          <AutoHeight>
            {ids.docidAtSigning && ids.services.docid.mode !== "off" ? (
              <p className="flex items-start gap-2 pt-0.5 text-xs text-pretty text-muted-foreground">
                <FileText className="mt-px size-3.5 shrink-0" />
                {t("mintAtSigningHint")}
              </p>
            ) : null}
          </AutoHeight>
        </li>
      </ul>
    </Zone>
  );
}

const WITH_CROSSREF = "withCrossref";

/**
 * Each service's row: its mark, what it gives, when it is used and what it adds to the price. Zenodo is locked on
 * while Crossref is used, unless `withCrossref` is given: then going with Crossref is one of four choices its
 * publisher makes, beside always, the author's pick and off, as an organisation registering its own DOIs may want.
 */
export function ServiceRows({ ids, connected, hint, onService, withCrossref, priced = true }: { /** Whether a service can add to the price: where none can, no row has the box for it. */ priced?: boolean; ids: Identifiers; connected: Record<ServiceId, boolean>; /** What a service gives, under its mark. */ hint: (id: ServiceId) => string; onService: (id: ServiceId, patch: Partial<Identifiers["services"][ServiceId]>) => Promise<boolean>; /** Whether Zenodo goes with every Crossref DOI, where that is the publisher's to choose, and how the choice is named. */ withCrossref?: { on: boolean; onChange: (on: boolean) => void; label: string } }) {
  const t = useTranslations("publishReports.identifiers");
  const modes: Array<{ id: ServiceMode; label: string }> = [
    { id: "required", label: t("always") },
    { id: "optional", label: t("authorPicks") },
    { id: "off", label: t("off") },
  ];
  return (
    <>
      {SERVICE_IDS.map((id) => {
        const s = ids.services[id];
        const ready = connected[id];
        // Zenodo keeps the copy every Crossref DOI leads to, so it stays on while Crossref is used: unless the
        // publisher may say otherwise (`withCrossref`), where going with Crossref is one of its choices.
        const tied = !withCrossref && id === "zenodo" && ready && connected.crossref && ids.services.crossref.mode !== "off";
        const follows = !!withCrossref && id === "zenodo";
        // Off, it adds nothing; so does one that goes with a Crossref that is off.
        const off = follows && withCrossref.on ? ids.services.crossref.mode === "off" : s.mode === "off";
        const why = !ready ? t("turnOnFirst", { service: SERVICES[id].name }) : tied ? t("zenodoTied") : null;
        return (
          <li key={id} className="flex flex-wrap items-center gap-x-4 gap-y-2.5 px-4 py-3.5">
            <span className="min-w-0 flex-1 basis-52">
              {/* On a phone at large text the identifier's name goes under the service's mark. */}
              <span className="flex h-6 items-center gap-x-2 max-sm:h-auto max-sm:min-h-6 max-sm:flex-wrap">
                <ServiceMark id={id} />
                <span className="rounded bg-inset px-1.5 text-2xs text-muted-foreground">{SERVICES[id].identifier}</span>
              </span>
              <span className="block text-xs text-muted-foreground">{ready ? hint(id) : t("notConnected")}</span>
            </span>
            {why ? (
              <span className={CONTROLS}>
                <Locked why={why} className="max-sm:min-w-0" inner="gap-3 max-sm:min-w-0 max-sm:flex-wrap">
                  <Segmented label={t("when", { service: SERVICES[id].name })} value={tied ? "required" : "off"} onChange={() => undefined} options={modes} wraps />
                </Locked>
                {/* Only its mode is locked: Zenodo with Crossref still adds what its price says. */}
                {tied ? <AddOn id={id} price={s.price} onSave={(price) => onService(id, { price })} /> : null}
              </span>
            ) : (
              <span className={CONTROLS}>
                {follows ? (
                  <Segmented label={t("when", { service: SERVICES[id].name })} value={withCrossref.on ? WITH_CROSSREF : s.mode} onChange={(mode) => (mode === WITH_CROSSREF ? withCrossref.onChange(true) : (withCrossref.onChange(false), void onService(id, { mode })))} options={[{ id: WITH_CROSSREF, label: withCrossref.label }, ...modes]} wraps />
                ) : (
                  <Segmented label={t("when", { service: SERVICES[id].name })} value={s.mode} onChange={(mode) => void onService(id, { mode })} options={modes} wraps />
                )}
                {/* A service that is off adds nothing: its price takes no input, from a pointer or from the keyboard,
                    and is drawn as anything that can't be changed is. Off, beside it, is why. */}
                {priced ? (
                  <span className={cn("transition-[opacity,filter] duration-200", off && LOCKED_LOOK)}>
                    <Shut shut={off}>
                      <AddOn id={id} price={s.price} onSave={(price) => onService(id, { price })} />
                    </Shut>
                  </span>
                ) : null}
              </span>
            )}
          </li>
        );
      })}
    </>
  );
}
