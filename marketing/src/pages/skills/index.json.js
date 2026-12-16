import { skills } from "../../data/research-skills.mjs";
import { legacyText } from "../../data/skill-text.mjs";

// What a helper older than 2.0 reads once a day: the guides it installed, by their old names.
// It overwrites the ones nobody edited, so it learns here that it is behind. Newer helpers read ./current.json.
export function GET({ url }) {
  return Response.json(skills.map(s => ({ slug: s.slug, text: legacyText(url, s) })));
}
