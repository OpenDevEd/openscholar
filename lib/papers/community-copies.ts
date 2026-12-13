import type { FunctionReturnType } from "convex/server";
import type { api } from "@/convex/_generated/api";
import { recordHref } from "../evidence-libraries/record-address";
import { MAX_LOCATIONS } from "../topics/identity";

type CopyPage = FunctionReturnType<typeof api.topics.locations.paperLocations>;
type Location = CopyPage["page"][number];

/** A community's record of the paper, with its PDF and the picture of the PDF's first page when the community has them. */
export type CommunityCopy = { id: string; name: string; url: string; pdf: string | null; cover: string | null };

const paginationOpts = { cursor: null, numItems: MAX_LOCATIONS };

/** The server and the live subscription ask for the same page. Only a large second group needs a separate read. */
export function copyRequest([groupKey, also]: readonly string[], first?: CopyPage) {
  if (first) return first.separate && also ? { groupKey: also, paginationOpts } : "skip";
  return groupKey ? { groupKey, ...(also && { also }), paginationOpts } : "skip";
}

/** When a regroup moves a record between separate reads, show it once. */
export function locationsOf(first: CopyPage, second?: CopyPage) {
  if (!second) return first.page;
  return [...new Map([...first.page, ...second.page].map((location) => [location.id, location])).values()];
}

/** An older runtime may say nothing about the PDF. An explicit null removes it along with its cover. */
export function copyOf({ id, itemKey, library, pdf }: Location, previous?: CommunityCopy): CommunityCopy {
  return {
    id, name: library.name, url: recordHref(library.url, itemKey),
    pdf: pdf === undefined ? previous?.pdf ?? null : pdf?.url ?? null,
    cover: pdf === undefined ? previous?.cover ?? null : pdf?.cover ?? null,
  };
}
