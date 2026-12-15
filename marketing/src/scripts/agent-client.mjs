// Standalone Node client. Astro appends this site's public configuration at build time.
import { spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { chmodSync, existsSync, lstatSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { parseArgs } from "node:util";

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
  const headers = { "User-Agent": "Openscholar-Agent/1.0", Accept: "application/json" };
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
  const { status, data } = await request(site + "/skills/index.json");
  if (status !== 200 || !Array.isArray(data)) fail("Could not download skills.");
  for (const { slug, text, previous } of data) {
    if (!/^openscholar-[a-z-]+$/.test(slug) || typeof text !== "string") fail("Invalid skill.");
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
  state.synced = Date.now();
  persist();
}

async function run(app, site) {
  const { values, positionals: [command] } = parseArgs({ allowPositionals: true, options: {
    agent: { type: "string" }, name: { type: "string" }, device: { type: "string" },
    "skills-dir": { type: "string" }, "no-browser": { type: "boolean" },
  } });
  const agent = values.agent;
  if (!agent || !/^[a-z0-9-]{1,32}$/.test(agent) || !["connect", "wait", "call"].includes(command))
    fail("Use connect, wait or call with --agent <stable-agent-id>.");
  const root = join(homedir(), ".openscholar", digest(app).slice(0, 16), agent);
  mkdirSync(root, { recursive: true, mode: 0o700 });
  if (lstatSync(root).isSymbolicLink()) fail("Choose a private installation directory.");
  if (process.platform !== "win32") chmodSync(root, 0o700);
  const file = join(root, "connection.json");
  const load = () => JSON.parse(read(file) || "{}");
  // API calls share the atomic credential snapshot. Only setup and guide updates write state.
  if (command === "call") {
    const state = load();
    if (!state.token) fail("Finish setup before calling the API.");
    const body = JSON.parse(readFileSync(0, "utf8"));
    const { status, data } = await request(state.endpoint, body, state.token, { retry: false, timeout: 660000 });
    console.log(JSON.stringify({ status, ...data }));
    if (status !== 200) { process.exitCode = 1; return; }
    if (Date.now() - (state.synced || 0) < 86400000) return;
  }
  const lock = join(root, "connecting");
  if (existsSync(lock)) {
    const pid = Number(read(lock));
    try { process.kill(pid, 0); }
    catch (err) { if (err.code === "ESRCH") rmSync(lock, { force: true }); }
  }
  try { writeFileSync(lock, String(process.pid), { flag: "wx", mode: 0o600 }); }
  catch (err) {
    if (command === "call" && err.code === "EEXIST") return;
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
    if (command !== "call") {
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
            code: pending.user_code, expires: new Date(pending.until).toISOString() }));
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
    if (command !== "call" || !state.synced || Date.now() - state.synced >= 86400000) {
      try {
        await syncSkills(site, state, persist);
        if (command !== "call") console.log(JSON.stringify({ skills: state.skills }));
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
