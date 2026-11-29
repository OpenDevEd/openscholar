"use client";

// A new job's papers arrive a step at a time after its page opens (lib/extraction/arriving.ts). Until then its page
// says they are on their way, in the words and look a screening has while it gathers its own.

import { useTranslations } from "next-intl";
import { Hourglass } from "@/components/icons";
import { ListEmpty } from "@/components/evidence-libraries/list-controls";
import { AnimatedNumber } from "@/components/screening/parts";

type Arriving = { done: number; of: number };

/** The progress bar's caption while the papers arrive: what is happening, and how far it has got. A phone keeps the figures. */
export function GettingPapersCaption({ arriving }: { arriving: Arriving }) {
  const pieces = useTranslations("screening.pieces");
  const frame = useTranslations("screening.frame");
  return (
    <span>
      <span className="font-medium text-foreground max-sm:sr-only">{pieces("modelsSay.gathering.says")} </span>
      <span className="tabular-nums">{frame.rich("banner.counting", { of: arriving.of, done: () => <AnimatedNumber value={arriving.done} /> })}</span>
    </span>
  );
}

/** The results' place while no paper has arrived yet. */
export function PapersOnTheirWay({ arriving }: { arriving: Arriving }) {
  const t = useTranslations("screening.screen");
  return (
    <ListEmpty icon={Hourglass} description={t("empty.arrived", { done: arriving.done, count: arriving.of })}>
      {t("empty.onTheirWay")}
    </ListEmpty>
  );
}
