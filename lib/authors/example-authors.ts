import "server-only";
import { readAuthorRecord, readPairedPage, readPairedRecords } from "@/lib/openalex/author-record";
import { pairedRecords, wholePerson } from "@/lib/openalex/whole-person";
import { activeSearchSource } from "@/lib/search/active-source";
import type { SearchSource } from "@/lib/search/source";
import { indexRow, type IndexAuthor } from "./index-row";

/** Researchers under the empty search box. Their names are written here because a source's largest record can spell one oddly. */
const EXAMPLES = [
  { id: "A5015565298", name: "Esther Duflo" },
  { id: "A5035981377", name: "John Hattie" },
  { id: "A5075388625", name: "Linda Darling-Hammond" },
  { id: "A5067184382", name: "Jennifer Doudna" },
  { id: "A5108093963", name: "Geoffrey Hinton" },
];

/** The same few requests for everyone, so they're kept a day and count against no one's limit. */
const KEPT = { next: { revalidate: 86_400 } } as RequestInit;

async function exampleReader(source: SearchSource) {
  if (source === "openalex") return (id: string) => readAuthorRecord(id, source, "summary", KEPT);
  // A missing page or a partial one leaves each example its own request, so
  // one failed lookup or an unusually large split can't hide the others.
  const page = await readPairedPage(EXAMPLES.map(({ id }) => id), "summary", KEPT).catch((error) => {
    console.warn("[authors] reading the example authors separately after their combined lookup failed", error);
    return null;
  });
  const all = page && page.meta?.count === page.results.length ? page.results : null;
  return async (id: string) => {
    const records = all ? pairedRecords(id, all) : await readPairedRecords(id, "summary", KEPT);
    return records.length ? wholePerson(records) : null;
  };
}

/** How long the page waits for them. The reads go on, so a later visit finds them kept. */
const WAIT_MS = 1_500;

/** The examples as the active source has them. One it can't read is left out, and the page stands without any: the search is what it's for. */
export async function readExampleAuthors(): Promise<IndexAuthor[]> {
  const late = new Promise<IndexAuthor[]>((resolve) => setTimeout(resolve, WAIT_MS, []));
  return await Promise.race([readAll(), late]);
}

async function readAll(): Promise<IndexAuthor[]> {
  const readRecord = await exampleReader(await activeSearchSource());
  const authors = await Promise.all(EXAMPLES.map(async ({ id, name }) => {
    const record = await readRecord(id).catch((error) => {
      console.error("[authors] couldn't read an example author", id, error);
      return null;
    });
    if (!record) return null;
    return { ...indexRow(id, record), name };
  }));
  return authors.filter((author) => author !== null);
}
