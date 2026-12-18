// What a snapshot of DOIs says, as a few letters: the same counts asked for on another day are the same digest.
// /publithons/ carries its snapshot's, and the nightly job rebuilds the site only when Crossref and Openscholar say
// something else (scripts/marketing-refresh.mjs).
import { createHash } from "node:crypto";

export const digestOf = ({ asOf, waiting, ...said }) => createHash("sha256").update(JSON.stringify({ ...said, waiting: waiting.organizations })).digest("hex").slice(0, 16);
