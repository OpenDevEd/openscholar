import { helper } from "../../data/agent-helper.mjs";

export function GET({ url }) {
  return new Response(helper(url).body, { headers: { "Content-Type": "text/javascript; charset=utf-8" } });
}
