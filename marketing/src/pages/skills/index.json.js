import { createHash } from "node:crypto";
import { skills } from "../../data/research-skills.mjs";
import { skillText } from "../../data/skill-text.mjs";

export function GET({ url }) {
  return Response.json(skills.map(s => ({
    slug: s.slug,
    text: skillText(url, s),
    previous: createHash("sha256").update(skillText(url, s, { manual: true })).digest("hex"),
  })));
}
