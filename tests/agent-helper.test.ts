import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, it } from "vitest";
import { HELPER_VERSION } from "../lib/agent-access";
import { renderHelper } from "../marketing/src/data/agent-helper.mjs";

it("resumes one device, saves the exchange before verification, updates only its own guides and says when it is behind", async () => {
  const home = await mkdtemp(join(tmpdir(), "os-connect-"));
  const file = join(home, "agent.mjs");
  const skills = join(home, "skills");
  const guide = join(skills, "openscholar", "SKILL.md");
  const older = (slug: string) => join(skills, slug, "SKILL.md");
  const digest = (text: string) => createHash("sha256").update(text).digest("hex");
  let base = "", version = "1", latest = HELPER_VERSION, retired = false, devices = 0, verify = false;
  const exchanges: string[] = [];
  const calls: string[] = [];
  const server = createServer(async (req, res) => {
    const reply = (body: unknown, status = 200) => {
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(body));
    };
    if (!req.headers["user-agent"]?.includes("Openscholar")) return reply({}, 403);
    if (req.url === "/.well-known/openscholar.json") return reply({ endpoint: base + "/access" });
    // The guide, and two guides an earlier helper installed, which Openscholar later stops shipping.
    if (req.url === "/skills/current.json") return reply({
      helper: { version: latest },
      skills: [{ slug: "openscholar", text: version, previous: digest("original") }, ...(retired ? [] : [{ slug: "openscholar-search", text: "search" }, { slug: "openscholar-screen", text: "screen" }])],
      retired: retired ? ["openscholar-search", "openscholar-screen"] : [],
    });
    let data = "";
    for await (const chunk of req) data += chunk;
    if (req.url === "/access/device") {
      devices++;
      return reply({ verification_uri_complete: base + "/settings/connections?setup=DEADBEEF1234", user_code: "DEADBEEF1234", device_code: "secret-device", expires_in: 600, interval: 0 });
    }
    if (req.url === "/access/token") {
      exchanges.push(data);
      if (exchanges.length === 1) return req.socket.destroy();
      return reply({ access_token: "os_agent_private" });
    }
    if (req.url !== "/access" || req.headers.authorization !== "Bearer os_agent_private") return reply({}, 401);
    if (!verify) return reply({ error: "forbidden" }, 403);
    const { args } = JSON.parse(data);
    calls.push(args?.cursor ?? "first");
    const last = args?.cursor === "next";
    reply({ result: { page: last ? [{ workspaceId: "personal" }] : [], isDone: last, continueCursor: "next", permissions: ["read"] } });
  });
  try {
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw Error("No address");
    base = "http://127.0.0.1:" + address.port;
    await writeFile(file, renderHelper(base, base));
    await mkdir(join(skills, "openscholar"), { recursive: true });
    await writeFile(guide, "original");
    const run = (...args: string[]) => promisify(execFile)(process.execPath, [file, ...args, "--agent", "codex", "--no-browser"], { env: { ...process.env, HOME: home, USERPROFILE: home } });
    const start = await run("connect", "--skills-dir", skills);
    expect(start.stdout).toContain("DEADBEEF1234");
    expect(start.stdout).not.toContain("secret-device");
    const lock = join(home, ".openscholar", digest(base).slice(0, 16), "codex", "connecting");
    await writeFile(lock, "2147483647");
    await expect(run("wait")).rejects.toThrow(/403/);
    verify = true;
    const resumed = await run("connect");
    expect(resumed.stdout).toContain("personal");
    expect(resumed.stdout).not.toContain("os_agent_private");
    expect(calls).toEqual(["first", "next"]);
    expect(await readFile(guide, "utf8")).toBe("1");
    // Another process is still syncing guides. API calls must continue independently.
    await writeFile(lock, String(process.pid));
    const call = async () => {
      const result = run("call");
      result.child.stdin!.end('{"operation":"workspaces"}');
      return JSON.parse((await result).stdout).status;
    };
    expect(await Promise.all([call(), call()])).toEqual([200, 200]);
    await rm(lock);
    // The guide's commands are written with this connection's own agent ID.
    version = "2 --agent YOUR_ID";
    await run("connect", "--skills-dir", skills + "/");
    expect(await readFile(guide, "utf8")).toBe("2 --agent codex");
    await writeFile(guide, "local edit");
    version = "3";
    await run("connect");
    expect(await readFile(guide, "utf8")).toBe("local edit");
    // A guide Openscholar stopped shipping goes, unless the person edited it. A newer helper on the site is said on stderr.
    await writeFile(older("openscholar-screen"), "their own notes");
    retired = true;
    latest = "9.0";
    const behind = await run("connect");
    await expect(readFile(older("openscholar-search"), "utf8")).rejects.toThrow(/ENOENT/);
    expect(await readFile(older("openscholar-screen"), "utf8")).toBe("their own notes");
    expect(behind.stderr).toContain("9.0");
    expect(behind.stderr).toContain("/install.md");
    // A helper installed ahead of what the site last named isn't told it is behind.
    latest = "1.0";
    expect((await run("connect")).stderr).not.toContain("newer");
    // A command that doesn't say which agent it is learns the IDs set up on this machine.
    await expect(promisify(execFile)(process.execPath, [file, "brief"], { env: { ...process.env, HOME: home, USERPROFILE: home } })).rejects.toThrow(/Set up on this machine: codex/);
    expect(devices).toBe(1);
    expect(exchanges).toHaveLength(2);
    expect(JSON.parse(exchanges[0]).nonce).toMatch(/^[a-f0-9]{64}$/);
    expect(exchanges[1]).toEqual(exchanges[0]);
  } finally {
    server.close();
    await rm(home, { recursive: true, force: true });
  }
});
