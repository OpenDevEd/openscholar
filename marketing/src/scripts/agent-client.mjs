// Standalone Node client. Astro appends this site's public configuration at build time.
import { spawn } from "node:child_process";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { chmodSync, closeSync, existsSync, lstatSync, mkdirSync, openSync, readFileSync, readSync, readdirSync, realpathSync, renameSync, rmSync, rmdirSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, extname, isAbsolute, join } from "node:path";
import { createInterface } from "node:readline";
import { setTimeout as sleep } from "node:timers/promises";
import { parseArgs } from "node:util";

// This file's version, which Astro passes in. Every request says it, so a connection shows which helper it runs on.
let version = "0";
const DAY = 86400000;

const digest = text => createHash("sha256").update(text).digest("hex");
const secret = () => randomBytes(32).toString("hex");
const read = file => existsSync(file) ? readFileSync(file, "utf8") : "";
const fail = message => { throw new Error(message); };

function save(file, text) {
  const temp = file + "." + secret();
  try {
    writeFileSync(temp, text, { flag: "wx", mode: 0o600, flush: true });
    renameSync(temp, file);
  } finally {
    rmSync(temp, { force: true });
  }
}

function safeUrl(value) {
  const url = new URL(value);
  if (url.username || url.password || (url.protocol !== "https:" &&
      !(url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))))
    fail("Openscholar requires HTTPS outside localhost.");
  return url;
}

async function request(url, body, token, { retry = true, timeout = 15000 } = {}) {
  const headers = { "User-Agent": "Openscholar-Agent/" + version, Accept: "application/json" };
  if (token) headers.Authorization = "Bearer " + token;
  if (body) headers["Content-Type"] = "application/json";
  for (let attempt = 0; ; attempt++) {
    let response, data;
    try {
      response = await fetch(safeUrl(url), {
        method: body ? "POST" : "GET", headers, body: JSON.stringify(body),
        redirect: "error", signal: AbortSignal.timeout(timeout),
      });
      data = await response.json().catch(() => null);
    } catch {
      if (!retry || attempt >= 2) fail("Network error. Check the outcome before retrying a write with its original requestId.");
    }
    if (response && (!retry || attempt >= 2 || (response.status < 500 && response.status !== 429 && (data || !response.ok)))) {
      if (!data) fail("Openscholar returned HTTP " + response.status + " without JSON.");
      return { status: response.status, data };
    }
    await sleep(response?.status === 429 ? 5000 : 500 * (2 ** attempt));
  }
}

function openBrowser(link) {
  const { DISPLAY, WAYLAND_DISPLAY, SSH_CONNECTION, SSH_TTY } = process.env;
  if (SSH_CONNECTION || SSH_TTY || (process.platform === "linux" && !DISPLAY && !WAYLAND_DISPLAY)) return;
  const [program, ...args] = process.platform === "darwin" ? ["open", link]
    : process.platform === "win32" ? ["rundll32.exe", "url.dll,FileProtocolHandler", link] : ["xdg-open", link];
  const child = spawn(program, args, { detached: true, stdio: "ignore" });
  child.on("error", () => console.error("Open the approval link in your browser."));
  child.unref();
}

// Never overwrite an unrelated guide or edits made since our last installation.
async function syncSkills(site, state, persist) {
  const { status, data } = await request(site + "/skills/current.json");
  if (status !== 200 || !Array.isArray(data?.skills)) fail("Could not download skills.");
  for (const { slug, text, previous } of data.skills) {
    if (!/^openscholar(-[a-z-]+)?$/.test(slug) || typeof text !== "string") fail("Invalid skill.");
    const dir = join(state.skills, slug);
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    const file = join(dir, "SKILL.md");
    if (lstatSync(dir).isSymbolicLink() || (existsSync(file) && lstatSync(file).isSymbolicLink())) {
      console.error("Skipped linked guide", slug);
      continue;
    }
    const original = read(file);
    if (existsSync(file) && original !== text && (state.installed[slug] ?? previous) !== digest(original)) {
      console.error("Kept local guide", slug);
      continue;
    }
    if (original !== text) save(file, text);
    state.installed[slug] = digest(text);
  }
  // A guide Openscholar no longer ships goes, unless someone edited it since it was installed.
  for (const slug of Array.isArray(data.retired) ? data.retired : []) {
    if (!/^openscholar-[a-z-]+$/.test(slug) || !state.installed[slug]) continue;
    const dir = join(state.skills, slug);
    const file = join(dir, "SKILL.md");
    if (existsSync(file) && !lstatSync(dir).isSymbolicLink() && !lstatSync(file).isSymbolicLink() && digest(read(file)) === state.installed[slug]) {
      rmSync(file);
      if (!readdirSync(dir).length) rmdirSync(dir);
    } else if (existsSync(file)) console.error("Kept local guide", slug);
    delete state.installed[slug];
  }
  if (typeof data.helper?.version === "string") state.latest = data.helper.version;
  state.synced = Date.now();
  state.release = version;
  persist();
}

/** Whether the guide is due a refresh: once a day, and at once after this file was replaced, since a new helper's guide differs. */
const due = (state) => !state.synced || state.release !== version || Date.now() - state.synced >= DAY;

/** Says when a newer helper than this file is out. The agent decides when to update: the install step verifies the new file. */
const behind = (state, site) => state.latest && state.latest.localeCompare(version, undefined, { numeric: true }) > 0
  ? "A newer Openscholar helper is out (" + state.latest + ", this is " + version + "). Update it with step 1 of " + site + "/install.md."
  : "";

const call = async (state, body, options = { retry: false, timeout: 660000 }) => {
  const { status, data } = await request(state.endpoint, body, state.token, options);
  return { status, ...data };
};

function showBrief({ brief, workspaces, moreWorkspaces }) {
  const lines = [brief, "", "Workspaces this connection reaches"];
  for (const w of workspaces) lines.push("- " + w.name + ": " + (w.kind === "personal" ? "the person's own" : "an organization's, where they are " + w.role) + (w.plan ? ", on the plan " + w.plan : "") + ". workspaceId " + w.workspaceId);
  if (moreWorkspaces) lines.push("There are more: run workspaces with --args '" + JSON.stringify(moreWorkspaces.args) + "'.");
  return lines.join("\n");
}

/** How this file sends what the brief names: said after it on the command line, where its flags aren't the request's own fields. */
const withHelper = (agent) => "With this helper\n" +
  "Every command ends with --agent " + agent + ". run <action> --workspace <workspaceId> --args '<json>' runs an action, and change_papers, run_many and undo by their names. " +
  "--max-credits <n> sends its maxCredits. --request-id <id> sends its requestId: left out, the helper makes one up for each run.\n" +
  "find <a few words> describes actions, --names <a,b> those by name, and --missing adds the ones this connection lacks a permission for. upload <file> --for <purpose> --workspace <workspaceId> sends a file and prints its ID. " +
  "watch <action> --workspace <workspaceId> --args '<json>' reads again until the answer changes.";

function showFound({ actions = [], more = [], unknown = [], index = [] }) {
  const lines = [];
  for (const a of actions) {
    const marks = [a.changes && "changes something", a.spendsCredits && "spends credits", a.othersSee && "other people see it", a.undoable && "its answer says how to undo it"].filter(Boolean);
    const facts = [a.needs.length && "Needs: " + a.needs.join(", ") + ".", marks.length && "It " + marks.join(", ") + "."].filter(Boolean);
    lines.push(a.name, "  " + a.does, "  Arguments: " + a.arguments);
    if (facts.length) lines.push("  " + facts.join(" "));
    if (a.condition) lines.push("  " + a.condition);
    if (a.missing) lines.push("  This connection lacks: " + a.missing.join(", ") + ".");
    lines.push("");
  }
  for (const a of index) lines.push(a.name + ": " + a.does + (a.missing ? " (lacks " + a.missing.join(", ") + ")" : ""));
  if (more.length) lines.push("Also matching, by name: " + more.join(", "));
  if (unknown.length) lines.push("No action is named: " + unknown.join(", "));
  if (!lines.length) lines.push("Nothing matches. Try other words, or find with no words for every action.");
  return lines.join("\n").trimEnd();
}

/** One action as a request. A change is retried under one ID, so it is never made twice. */
const actionBody = ({ action, workspaceId, args, maxCredits, requestId }) => ({
  operation: action, ...(workspaceId && { workspaceId }), args: args ?? {},
  requestId: requestId || randomUUID(), ...(maxCredits !== undefined && { maxCredits }),
});
const runAction = (state, asked) => call(state, actionBody(asked), { retry: true, timeout: 660000 });

const TYPES = {
  ".pdf": "application/pdf", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif", ".svg": "image/svg+xml", ".ico": "image/x-icon",
  ".csv": "text/csv", ".tsv": "text/tab-separated-values", ".txt": "text/plain", ".json": "application/json", ".xml": "application/xml", ".ris": "application/x-research-info-systems", ".bib": "application/x-bibtex", ".nbib": "text/plain",
};

/** Sends a local file to Openscholar's storage, whole or in the parts it asks for, and gives the ID an action takes. */
async function upload(state, { file, purpose, workspaceId, type }) {
  if (!file || !purpose || !workspaceId) fail("upload takes a file, --for <purpose> and --workspace <id>.");
  const bytes = statSync(file).size;
  const contentType = type || TYPES[extname(file).toLowerCase()] || "application/octet-stream";
  // A file that isn't a report's is said by its checksum before it is sent: the action that takes it takes only those bytes.
  const whole = String(purpose).startsWith("report-") ? null : readFileSync(file);
  const started = await runAction(state, { action: "files/uploads:start", workspaceId, args: { purpose, name: basename(file), contentType, bytes, ...(whole && { sha256: createHash("sha256").update(whole).digest("hex") }) } });
  if (started.status !== 200) return started;
  const { fileId, url, parts, partBytes, post } = started.result;
  // It goes up in one POST, and the answer names it.
  if (post) {
    const response = await fetch(safeUrl(post), { method: "POST", headers: { "Content-Type": contentType }, body: whole ?? readFileSync(file), redirect: "error", signal: AbortSignal.timeout(900000) });
    const sent = await response.json().catch(() => null);
    if (!response.ok || typeof sent?.storageId !== "string") fail("The file's bytes were refused (HTTP " + response.status + "). Nothing was sent.");
    return { status: 200, result: { fileId: sent.storageId } };
  }
  const put = async (address, body, headers) => {
    const response = await fetch(safeUrl(address), { method: "PUT", headers, body, redirect: "error", signal: AbortSignal.timeout(900000) });
    if (!response.ok) fail("The file's bytes were refused (HTTP " + response.status + "). Nothing was attached.");
    return response.headers.get("etag") ?? "";
  };
  let etags;
  if (parts) {
    etags = [];
    const from = openSync(file, "r");
    try {
      for (const [at, address] of parts.entries()) {
        const part = Buffer.alloc(Math.min(partBytes, bytes - at * partBytes));
        readSync(from, part, 0, part.length, at * partBytes);
        etags.push(await put(address, part, {}));
      }
    } finally { closeSync(from); }
  } else await put(url, readFileSync(file), { "Content-Type": contentType });
  const finished = await runAction(state, { action: "files/uploads:finish", workspaceId, args: { fileId, ...(etags && { etags }) } });
  return finished.status === 200 ? { status: 200, result: { fileId } } : finished;
}

/** Reads again until the answer differs from the first, or the time is up. Only a read: a change is refused for want of its ID. */
async function watch(state, { action, workspaceId, args, every = 5, seconds = 120 }) {
  const wait = Math.max(2, Number(every) || 5) * 1000;
  const until = Date.now() + Math.min(600, Math.max(1, Number(seconds) || 120)) * 1000;
  let first;
  for (;;) {
    const answer = await call(state, { operation: action, ...(workspaceId && { workspaceId }), args: args ?? {} }, { retry: true, timeout: 60000 });
    if (answer.status !== 200) return answer;
    const now = JSON.stringify(answer.result);
    if (first === undefined) first = now;
    else if (now !== first) return { ...answer, changed: true };
    if (Date.now() + wait > until) return { ...answer, changed: false };
    await sleep(wait);
  }
}

const briefed = async (state) => {
  const answer = await call(state, { operation: "brief" }, { retry: true, timeout: 60000 });
  return answer.status === 200 ? { ok: true, text: showBrief(answer.result) } : { ok: false, text: JSON.stringify(answer) };
};
const found = async (state, { keywords, names, missing }) => {
  const answer = await call(state, { operation: "find", args: { ...(keywords && { keywords }), ...(names?.length && { names }), ...(missing && { missing: true }) } }, { retry: true, timeout: 60000 });
  return answer.status === 200 ? { ok: true, text: showFound(answer.result) } : { ok: false, text: JSON.stringify(answer) };
};
const shown = (answer) => ({ ok: answer.status === 200, text: JSON.stringify(answer) });

// The same calls as an MCP server on stdin and stdout, for a host that takes one: newline-delimited JSON-RPC.
const MCP_VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const text = { type: "string" };
const MCP_TOOLS = [
  { name: "brief", description: "Who you act for in Openscholar, the workspaces this connection reaches, what it may do, how Openscholar is laid out and how to find an action. Read it first.", inputSchema: { type: "object", properties: {} } },
  { name: "find", description: "Finds what you can do in the person's Openscholar account, by a few words from what you want, such as \"rename collection\", \"byline\" or \"invite member\". Returns each match's name, what it does, what its arguments and choices mean, the permission it needs, and whether it spends credits, is seen by other people or can be undone. With no words it lists every action in a line. `names` returns those actions whole. `missing` adds the ones this connection can't run, each with what it would need.",
    inputSchema: { type: "object", properties: { keywords: text, names: { type: "array", items: text }, missing: { type: "boolean" } } } },
  { name: "run", description: "Runs one Openscholar action by the name find gave, in a workspace, with the arguments its description names. A change is sent under a retry ID, so sending it again changes nothing twice. An action that spends credits takes maxCredits, the most it may hold. The answer is the action's own. run_many, change_papers and undo are run the same way, as brief describes.",
    inputSchema: { type: "object", properties: { action: text, workspaceId: text, args: { type: "object" }, maxCredits: { type: "integer" }, requestId: text }, required: ["action"] } },
  { name: "upload", description: "Sends a file on this machine to Openscholar and returns its fileId, for the action that takes it. `purpose` is what the file is for, such as report-pdf, screening-pdf or community-file: files/uploads:start names them all, each with the action that takes the file.",
    inputSchema: { type: "object", properties: { file: text, purpose: text, workspaceId: text, type: text }, required: ["file", "purpose", "workspaceId"] } },
  { name: "watch", description: "Reads an action's answer again every few seconds until it differs from the first or the time is up, to wait for something that takes a while, such as a PDF being read. Only for actions that read.",
    inputSchema: { type: "object", properties: { action: text, workspaceId: text, args: { type: "object" }, every: { type: "number" }, seconds: { type: "number" } }, required: ["action"] } },
];
async function serveMcp(state, notice) {
  const write = (message) => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", ...message }) + "\n");
  const tool = (name, given) => name === "brief" ? briefed(state) : name === "find" ? found(state, given)
    : name === "run" ? runAction(state, given).then(shown) : name === "upload" ? upload(state, given).then(shown)
    : name === "watch" ? watch(state, given).then(shown) : null;
  const answer = async ({ id, method, params = {} }) => {
    if (method === "initialize") {
      const about = await briefed(state).catch((error) => ({ ok: false, text: error.message }));
      return write({ id, result: {
        protocolVersion: MCP_VERSIONS.includes(params.protocolVersion) ? params.protocolVersion : MCP_VERSIONS[0],
        capabilities: { tools: {} }, serverInfo: { name: "openscholar", version },
        instructions: (about.ok ? about.text : "Openscholar couldn't be reached just now. Call brief to try again.") + (notice ? "\n\n" + notice : ""),
      } });
    }
    if (method === "ping") return write({ id, result: {} });
    if (method === "tools/list") return write({ id, result: { tools: MCP_TOOLS } });
    if (method !== "tools/call") return write({ id, error: { code: -32601, message: "Method not found" } });
    const running = tool(params.name, params.arguments ?? {});
    if (!running) return write({ id, error: { code: -32602, message: "Unknown tool" } });
    // A tool that fails answers with what went wrong, as text the model reads.
    const done = await running.catch((error) => ({ ok: false, text: error.message }));
    write({ id, result: { content: [{ type: "text", text: done.text }], ...(!done.ok && { isError: true }) } });
  };
  const pending = new Set();
  for await (const line of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
    if (!line.trim()) continue;
    let message;
    try { message = JSON.parse(line); }
    catch { write({ id: null, error: { code: -32700, message: "Parse error" } }); continue; }
    // Notifications and the client's own answers need no reply.
    if (message.id === undefined || typeof message.method !== "string") continue;
    const one = answer(message).catch((error) => write({ id: message.id, error: { code: -32603, message: error.message } })).finally(() => pending.delete(one));
    pending.add(one);
  }
  await Promise.all(pending);
}

const COMMANDS = ["connect", "wait", "brief", "find", "run", "upload", "watch", "call", "mcp"];
const AGENT_ID = /^[a-z0-9-]{1,32}$/;

async function run(app, site, release) {
  version = release;
  const { values, positionals: [command, ...rest] } = parseArgs({ allowPositionals: true, options: {
    agent: { type: "string" }, name: { type: "string" }, device: { type: "string" },
    "skills-dir": { type: "string" }, "no-browser": { type: "boolean" },
    workspace: { type: "string" }, args: { type: "string" }, "max-credits": { type: "string" }, "request-id": { type: "string" },
    for: { type: "string" }, type: { type: "string" }, names: { type: "string" }, missing: { type: "boolean" },
    every: { type: "string" }, seconds: { type: "string" }, json: { type: "boolean" },
  } });
  const agent = values.agent;
  const home = join(homedir(), ".openscholar", digest(app).slice(0, 16));
  if (!agent || !AGENT_ID.test(agent) || !COMMANDS.includes(command)) {
    // The agent IDs set up here, for an agent that no longer knows its own. Only folder names are read.
    const ids = existsSync(home) ? readdirSync(home).filter((id) => AGENT_ID.test(id) && existsSync(join(home, id, "connection.json"))) : [];
    // A command that only lacks its ID is told the one to add, where this machine has one connection.
    if (!agent && COMMANDS.includes(command) && ids.length === 1) fail("Add --agent " + ids[0] + " to the command: that is the connection set up on this machine.");
    fail("Use one of " + COMMANDS.join(", ") + " with --agent <stable-agent-id>." + (ids.length ? " Set up on this machine: " + ids.join(", ") + "." : ""));
  }
  const root = join(home, agent);
  mkdirSync(root, { recursive: true, mode: 0o700 });
  if (lstatSync(root).isSymbolicLink()) fail("Choose a private installation directory.");
  if (process.platform !== "win32") chmodSync(root, 0o700);
  const file = join(root, "connection.json");
  const load = () => JSON.parse(read(file) || "{}");
  // Everything past setup reads the atomic credential snapshot. Only setup and guide updates write state.
  const uses = command !== "connect" && command !== "wait";
  if (uses) {
    const state = load();
    if (!state.token) fail("Finish setup first: connect, then wait.");
    // Arguments come as JSON: after --args, or on stdin when --args is "-".
    const given = () => values.args === undefined ? undefined : JSON.parse(values.args === "-" ? readFileSync(0, "utf8") : values.args);
    const asked = () => ({ action: rest[0], workspaceId: values.workspace, args: given(), requestId: values["request-id"],
      ...(values["max-credits"] !== undefined && { maxCredits: Number(values["max-credits"]) }) });
    const print = ({ ok, text }) => { console.log(text); if (!ok) process.exitCode = 1; };
    if (command === "mcp") {
      await serveMcp(state, behind(state, site));
    } else if (command === "brief" || command === "find") {
      const names = values.names?.split(",").map((name) => name.trim()).filter(Boolean);
      const body = command === "brief" ? { operation: "brief" } : { operation: "find", args: { ...(rest.length && { keywords: rest.join(" ") }), ...(names?.length && { names }), ...(values.missing && { missing: true }) } };
      if (values.json) print(shown(await call(state, body, { retry: true, timeout: 60000 })));
      else if (command === "brief") print(await briefed(state).then((brief) => brief.ok ? { ...brief, text: brief.text + "\n\n" + withHelper(agent) } : brief));
      else print(await found(state, { keywords: rest.join(" "), names, missing: values.missing }));
    } else if (command === "run") {
      if (!rest[0]) fail("run takes an action's name: run <action> --workspace <id> --args '<json>'.");
      print(shown(await runAction(state, asked())));
    } else if (command === "upload") {
      print(shown(await upload(state, { file: rest[0], purpose: values.for, workspaceId: values.workspace, type: values.type })));
    } else if (command === "watch") {
      if (!rest[0]) fail("watch takes an action's name: watch <action> --workspace <id> --args '<json>'.");
      print(shown(await watch(state, { ...asked(), every: values.every, seconds: values.seconds })));
    } else {
      print(shown(await call(state, JSON.parse(readFileSync(0, "utf8")))));
    }
    const notice = behind(state, site);
    if (notice) console.error(notice);
    if (process.exitCode || !due(state)) return;
  }
  const lock = join(root, "connecting");
  if (existsSync(lock)) {
    const pid = Number(read(lock));
    try { process.kill(pid, 0); }
    catch (err) { if (err.code === "ESRCH") rmSync(lock, { force: true }); }
  }
  try { writeFileSync(lock, String(process.pid), { flag: "wx", mode: 0o600 }); }
  catch (err) {
    if (uses && err.code === "EEXIST") return;
    fail("Another command is using this connection. Retry when it finishes.");
  }
  try {
    const state = load();
    const persist = () => save(file, JSON.stringify(state));
    if (!state.endpoint) {
      if (command !== "connect") fail("Run connect first.");
      const { status, data } = await request(app + "/.well-known/openscholar.json");
      if (status !== 200 || !data.endpoint) fail("Discovery failed (HTTP " + status + ").");
      state.endpoint = safeUrl(data.endpoint).href;
    }
    const endpoint = state.endpoint;
    if (!uses) {
      const skills = values["skills-dir"] || state.skills || join(root, "skills");
      if (!isAbsolute(skills)) fail("Pass an absolute user skills directory.");
      mkdirSync(skills, { recursive: true, mode: 0o700 });
      const resolved = realpathSync(skills);
      if (resolved !== state.skills) {
        state.skills = resolved;
        state.installed = {};
        state.synced = 0;
      }
      if (state.token) {
        const result = await verify(endpoint, state.token);
        if (!result) {
          delete state.token;
          persist();
        }
      }
      if (!state.token) {
        if (!state.pending || (state.pending.until <= Date.now() && !state.pending.attempted)) {
          if (command !== "connect") fail("Setup expired. Run connect to get a new link.");
          const { status, data } = await request(endpoint + "/device", {
            name: values.name || agent, device: values.device, icon: agent,
          }, undefined, { retry: false });
          if (status !== 200) fail("Could not start setup (HTTP " + status + ").");
          const link = safeUrl(data.verification_uri_complete);
          if (link.origin !== app || link.pathname !== "/settings/connections" ||
              link.searchParams.get("setup") !== data.user_code || !/^[A-F0-9]{12}$/.test(data.user_code))
            fail("Unexpected approval link.");
          state.pending = { ...data, nonce: secret(), until: Date.now() + data.expires_in * 1000 };
          persist();
        }
        const pending = state.pending;
        if (command === "connect" && pending.until > Date.now()) {
          console.log(JSON.stringify({ approval: pending.verification_uri_complete,
            code: pending.user_code, expires: new Date(pending.until).toISOString(),
            next: "Show the person the approval link and the code. Once they approve: node " + process.argv[1] + " wait --agent " + agent }));
          if (!values["no-browser"]) openBrowser(pending.verification_uri_complete);
          return;
        }
        if (!pending.attempted) { pending.attempted = true; persist(); }
        while (true) {
          const { status, data } = await request(endpoint + "/token", {
            device_code: pending.device_code, nonce: pending.nonce,
          });
          if (status === 200 && /^os_agent_[A-Za-z0-9_-]+$/.test(data.access_token)) {
            state.token = data.access_token;
            delete state.pending;
            persist();
            if (!await verify(endpoint, state.token)) fail("Connection revoked. Run connect again.");
            break;
          }
          if (["access_denied", "expired_token"].includes(data.error)) {
            delete state.pending;
            persist();
            fail(data.error === "access_denied" ? "Access declined." : "Setup expired. Run connect for a new link.");
          }
          if (data.error === "slow_down") { pending.interval += 5; persist(); }
          else if (data.error !== "authorization_pending") fail("Could not finish setup (HTTP " + status + "). Resume with wait.");
          if (Date.now() >= pending.until) fail("Setup expired. Run connect for a new link.");
          await sleep(pending.interval * 1000);
        }
      }
    }
    if (!uses || due(state)) {
      try {
        const known = state.latest;
        if (state.skills) await syncSkills(site, state, persist);
        if (!uses) console.log(JSON.stringify({ skills: state.skills, next: "node " + process.argv[1] + " brief --agent " + agent }));
        const notice = behind(state, site);
        if (notice && (!uses || state.latest !== known)) console.error(notice);
      }
      catch (err) { console.error("Skills could not be refreshed.", err.message); }
    }
  } finally {
    rmSync(lock, { force: true });
  }
}

async function verify(endpoint, token) {
  let cursor;
  do {
    const { status, data } = await request(endpoint, { operation: "workspaces", args: { cursor } }, token);
    if (status === 401 && !cursor) return false;
    if (status !== 200 || !Array.isArray(data.result?.page)) fail("Verification failed (HTTP " + status + "). Resume with connect.");
    const { name, permissions, monthlyCredits, used, page, isDone, continueCursor } = data.result;
    console.log(JSON.stringify({ name, permissions, monthlyCredits, used, workspaces: page.map(({ workspaceId, name }) => ({ workspaceId, name })) }));
    cursor = isDone ? null : continueCursor;
  } while (cursor);
  return true;
}
