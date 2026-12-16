import { skill, skills } from "../../../data/research-skills.mjs";
import { legacyText, skillText } from "../../../data/skill-text.mjs";

// The guide, and each older guide's address, which installations and links made before it still open.
export function getStaticPaths() {
  return [{ params: { skill: skill.slug }, props: {} }, ...skills.map(s => ({ params: { skill: s.slug }, props: { task: s } }))];
}

export function GET({ url, props }) {
  return new Response(props.task ? legacyText(url, props.task) : skillText(url), { headers: { "Content-Type": "text/markdown; charset=utf-8" } });
}
