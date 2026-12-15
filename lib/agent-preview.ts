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
  read: "Read papers and cost estimates",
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

// The scope and permission set are independent. A preset is only a shortcut
// for the switches that the connection dialog shows before granting access.
export const permissionPresets: Record<string, string[]> = {
  "Read only": [permissions.read],
  Screening: [permissions.read, permissions.screen, permissions.spend],
  Extraction: [permissions.read, permissions.extract, permissions.spend],
  Research: [permissions.read, permissions.organize, permissions.screen, permissions.extract, permissions.spend],
  Publishing: [permissions.prepare, permissions.publish],
  "All permissions": Object.values(permissions),
};
