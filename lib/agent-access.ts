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

/**
 * The setup helper's version (marketing/src/scripts/agent-client.mjs). An installed helper says
 * it with every call and checks once a day for a newer one, so raise it with every change to
 * that file: `npm run check:user-actions` fails when the file changed and this didn't.
 */
export const HELPER_VERSION = "2.4";
/** Whether a connection's helper is older than the one this release serves. */
export const helperBehind = (version?: string) => !!version && version.localeCompare(HELPER_VERSION, undefined, { numeric: true }) < 0;

export const usedThisMonth = (grant: { month: string; used: number }, now: Date) =>
  grant.month === now.toISOString().slice(0, 7) ? grant.used : 0;

export const permissions = {
  read: "Read papers, research and usage",
  organize: "Organize the library, searches and chats",
  screen: "Run screenings",
  extract: "Extract data",
  prepare: "Prepare reports",
  sign: "Sign publication agreements",
  publish: "Publish reports and use publication balance",
  card: "Charge a payment card",
  spend: "Spend credits",
  people: "Manage people and sharing",
  communities: "Set up communities",
  admin: "Administer Openscholar",
};

// Switched on one at a time, never by a preset: each reaches other people or the public
// site, and a connection acts on it without asking again.
export const standing: Partial<Record<keyof typeof permissions, string>> = {
  people: "Invites, removes and changes roles of members and guests, and moves items between workspaces, without asking you each time.",
  communities: "Edits, launches and changes the public site of your communities, and manages their teams, without asking you each time.",
  admin: "Reviews reports and changes publishing rules, prices, models, releases and admins for all of Openscholar, not only the workspaces above, without asking you each time.",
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
  "Research and publishing": (["read", "organize", "screen", "extract", "prepare", "sign", "publish", "card", "spend"] as const).map((key) => permissions[key]),
};

export function presetFor(allowed: string[]) {
  return Object.keys(permissionPresets).find((key) => {
    const set = permissionPresets[key];
    return set.length === allowed.length && set.every((p) => allowed.includes(p));
  }) ?? "Custom";
}

export type Permission = keyof typeof permissions;
export const permissionIds = Object.keys(permissions) as Permission[];
/**
 * Site administration, which only Openscholar's admins have: the permission is offered to an admin alone, and what
 * needs it is checked against the admin list on every call (convex/access/calls.ts). To anyone else neither it nor
 * its actions exist.
 */
export const ADMIN: Permission = "admin";
/** The permissions a person is offered, and a connection of theirs holds. */
export const offered = <Key extends string>(keys: readonly Key[], admin: boolean) => (admin ? [...keys] : keys.filter((key) => key !== ADMIN));
export const expiryDays = [30, 90, 365] as const;
export const maxConnections = 100;
export const maxWorkspaces = 1000;
