import { skills } from "../../../data/research-skills.mjs";
import { skillText } from "../../../data/skill-text.mjs";

export function getStaticPaths() {
  return skills.map(s => ({ params: { skill: s.slug }, props: s }));
}

export function GET({ url, props }) {
  return new Response(skillText(url, props), { headers: { "Content-Type": "text/markdown; charset=utf-8" } });
}
