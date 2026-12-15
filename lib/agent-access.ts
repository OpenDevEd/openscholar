// Astro knows its own origin. Settings defaults to Astro's dev port unless
// the preview specifies a different marketing origin at build time.
export function agentLinks(url?: URL) {
  const site = process.env.NEXT_PUBLIC_PREVIEW_SITE ||
    (process.env.NODE_ENV === "development" ? url ?? "http://localhost:4321" : "https://openscholar.ai");
  return {
    guide: new URL("/docs/#agents", site).href,
    prompt: `Set up Openscholar using ${new URL("/install.md", site).href}`,
  };
}

export const usedThisMonth = (grant: { month: string; used: number }, now: Date) =>
  grant.month === now.toISOString().slice(0, 7) ? grant.used : 0;

export const permissions = {
  read: "Read papers and cost estimates",
  organize: "Organize saved papers",
  screen: "Run screenings",
  extract: "Extract data",
  prepare: "Prepare reports",
  sign: "Sign publication agreements",
  publish: "Publish reports and use publication balance",
  card: "Charge a payment card",
  spend: "Spend credits",
};

// Brand marks in marketing/public/agents are from Lobe Icons (MIT).
export const agents = [
  { id: "claude", name: "Claude Code", mark: "claude-color" },
  { id: "codex", name: "Codex", mark: "codex-color" },
  { id: "cursor", name: "Cursor", mark: "cursor" },
  { id: "gemini", name: "Gemini CLI", mark: "gemini-color" },
  { id: "opencode", name: "OpenCode", mark: "opencode" },
  { id: "openclaw", name: "OpenClaw", mark: "openclaw-color" },
] as const;

// The scope and permission set are independent. A preset is only a shortcut
// for the switches that the connection dialog shows before granting access.
export const permissionPresets: Record<string, string[]> = {
  "Read only": [permissions.read],
  Screening: [permissions.read, permissions.screen, permissions.spend],
  Extraction: [permissions.read, permissions.extract, permissions.spend],
  Research: [permissions.read, permissions.organize, permissions.screen, permissions.extract, permissions.spend],
  Publishing: [permissions.read, permissions.prepare, permissions.sign, permissions.publish],
  "All permissions": Object.values(permissions),
};

export function presetFor(allowed: string[]) {
  return Object.keys(permissionPresets).find((key) => {
    const set = permissionPresets[key];
    return set.length === allowed.length && set.every((p) => allowed.includes(p));
  }) ?? "Custom";
}

export type Permission = keyof typeof permissions;
export const permissionIds = Object.keys(permissions) as Permission[];
export const expiryDays = [30, 90, 365] as const;
export const maxConnections = 100;
export const maxWorkspaces = 1000;
