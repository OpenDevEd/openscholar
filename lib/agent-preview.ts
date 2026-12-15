// Static previews set NEXT_PUBLIC_PREVIEW_SITE at build time. In development
// Astro knows its own port, while the separate Settings app needs a default.
export function agentLinks(url?: URL) {
  const site = process.env.NEXT_PUBLIC_PREVIEW_SITE ||
    (process.env.NODE_ENV === "development" ? url ?? "http://localhost:4387" : "https://openscholar.ai");
  return {
    guide: new URL("/docs/#agents", site).href,
    install: new URL("/install.md", site).href,
  };
}

export const permissions = {
  read: "Search and read papers",
  organize: "Organize saved papers",
  screen: "Run screenings",
  extract: "Extract data",
  prepare: "Prepare reports",
  publish: "Publish reports",
  spend: "Spend credits",
};

// Brand marks in marketing/public/agents are from Lobe Icons (MIT).
export const agents = [
  { name: "Claude Code", mark: "claude-color" },
  { name: "Codex", mark: "codex-color" },
  { name: "Cursor", mark: "cursor" },
  { name: "Gemini CLI", mark: "gemini-color" },
  { name: "OpenCode", mark: "opencode" },
  { name: "OpenClaw", mark: "openclaw-color" },
];
