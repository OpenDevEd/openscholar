import { HELPER_VERSION } from "../../../../lib/agent-access";
import { helper } from "../../data/agent-helper.mjs";
import { skill, skills } from "../../data/research-skills.mjs";
import { skillText } from "../../data/skill-text.mjs";

// What the helper reads once a day: the guide it keeps installed, the guides it removes where
// nobody edited them, and the newest helper, which it tells the agent about when it is older.
export function GET({ url }) {
  const { checksum, address } = helper(url);
  return Response.json({
    helper: { version: HELPER_VERSION, checksum, address },
    skills: [{ slug: skill.slug, text: skillText(url) }],
    retired: skills.map(s => s.slug),
  });
}
