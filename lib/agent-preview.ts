// Local review links between the marketing site and the settings preview.
export const guide = (process.env.NEXT_PUBLIC_PREVIEW_SITE ?? "http://localhost:4387") + "/docs/#agents";
export const connections = (process.env.APP_URL ?? "http://localhost:3748") + "/settings/connections";

// Brand marks in marketing/public/agents are from Lobe Icons (MIT).
export const agents = [
  { name: "Claude Code", mark: "claude-color" },
  { name: "Codex", mark: "codex-color" },
  { name: "Cursor", mark: "cursor" },
  { name: "Gemini CLI", mark: "gemini-color" },
  { name: "OpenCode", mark: "opencode" },
  { name: "OpenClaw", mark: "openclaw-color" },
];

export const prompt = `Read ${guide} and walk me through the Openscholar setup preview. Show me the permissions and research skills. Don't connect an account or change anything.`;
