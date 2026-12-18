import { jsonValue } from "../src/output.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm, writeFile, mkdir } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { AppInventory, appRefs, findExecutable } from "../src/apps/processes.js";
import { McpError, ErrorCode } from "@modelcontextprotocol/sdk/types.js";
import { Applications } from "../src/apps/service.js";
import { ConnectorCatalog, fingerprint, registryCandidates, validateConnector } from "../src/apps/catalog.js";
import { McpConnection, UncertainOperation, runProcess, projectMcpResult } from "../src/apps/runtime.js";
import { annotationData, Annotations } from "../src/annotations.js";
import { BrowserBridge } from "../src/bridge.js";
import { managementPage } from "../src/manage.js";
import { apply as applyClient } from "../src/client.js";

async function fixture(t, options = {}) {
  const home = await mkdtemp(path.join(os.tmpdir(), "dsh-apps-"));
  t.after(() => rm(home, { recursive: true, force: true }));
  const row = { pid: 42, windowId: "123", name: "Fixture", title: "Fixture document", started: "1", path: process.execPath };
  const inventory = new AppInventory({ inventory: async () => [row] });
  inventory.showWindow = async () => true;
  const [app] = await inventory.list();
  const candidate = { id: "fixture-cli", label: "Fixture CLI", kind: "cli", publisher: "fixture.example", provenance: "official", command: process.execPath, args: [], installed: true };
  const catalog = { cache: new Map(), discover: async () => ({ candidates: [{ ...candidate }], searches: [] }) };
  const service = new Applications({ home, managementUrl: "http://127.0.0.1:1/manage", inventory, catalog, ...options });
  t.after(() => service.close());
  await service.load(); await service.discover(app.ref);
  return { home, app, service, candidate, row };
}

test("app menu hides unopened installed apps and decorates running windows", async t => {
  const { service } = await fixture(t);
  service.inventory.list = async () => [{ name: "Closed", installed: true }, { name: "Running", pid: 12, windowId: "34", path: "C:\\Running.exe" }];
  service.icons = { decorate: async apps => apps.map(app => ({ ...app, icon: "fixture-icon" })) };
  const rows = await service.list("");
  assert.deepEqual(rows.map(row => [row.name, row.icon]), [["Running", "fixture-icon"]]);
});

test("installed MCP connects immediately; missing MCP requests installation", async t => {
  const { service, app, candidate } = await fixture(t, { connect: () => ({ connect: async () => {}, close: async () => {}, catalog: () => [], tools: new Map() }) });
  candidate.kind = "mcp";
  await service.discover(app.ref);
  assert.equal((await service.connect(app.ref, candidate.id, { session: "installed" })).status, "connected");
  candidate.installed = false;
  await service.discover(app.ref);
  assert.equal((await service.connect(app.ref, candidate.id, { session: "missing" })).status, "pending_approval");
});

test("app references expire on PID/window reuse and plugin restart", async () => {
  let row = { pid: 5, windowId: "9", started: "a", name: "Unity", title: "Editor" };
  const inventory = new AppInventory({ inventory: async () => [row] });
  const [app] = await inventory.list();
  assert.deepEqual(appRefs(`@[Editor](${app.ref})`), [app.ref]);
  row = { ...row, started: "b" };
  await assert.rejects(inventory.resolve(app.ref, undefined, { fresh: true }), /exited/);
  const other = new AppInventory({ inventory: async () => [row] });
  assert.notEqual((await other.list())[0].ref, (await inventory.list())[0].ref);
});

test("app window checks share enumeration and a missing window fails without scanning again", async () => {
  let scans = 0, visible = true;
  const row = { pid: 5, windowId: "9", started: "a", name: "Fixture", title: "Editor" };
  const inventory = new AppInventory({ inventory: async () => { scans++; await new Promise(resolve => setTimeout(resolve, 5)); return visible ? [row] : []; } });
  const [app] = await inventory.list();
  await Promise.all(Array.from({ length: 5 }, () => inventory.resolve(app.ref)));
  assert.equal(scans, 1, "cached checks do not launch PowerShell repeatedly");
  await Promise.all(Array.from({ length: 5 }, () => inventory.resolve(app.ref, undefined, { fresh: true })));
  assert.equal(scans, 2, "concurrent strict checks share one enumeration");
  visible = false;
  await assert.rejects(inventory.resolve(app.ref, undefined, { fresh: true }), /exited/);
  for (let count = 0; count < 3; count++) await assert.rejects(inventory.resolve(app.ref), /exited/);
  assert.equal(scans, 3, "missing windows do not trigger a lookup loop");
});

test("registry discovery rejects community substring false positives and preserves named arguments", () => {
  const payload = { servers: [
    { server: { name: "example/community", description: "generic community server", packages: [] } },
    { server: { name: "example/unity", description: "Unity tools", packages: [{ registryType: "npm", identifier: "unity-mcp", version: "1.2.3", transport: { type: "stdio" }, packageArguments: [{ type: "named", name: "--port", value: "1234" }], environmentVariables: [{ name: "TOKEN", isRequired: true }] }] } },
  ] };
  const result = registryCandidates(payload, "unity");
  assert.equal(result.length, 1); assert.equal(result[0].provenance, "community");
  assert.deepEqual(result[0].args, ["--port", "1234"]); assert.deepEqual(result[0].requiredEnvironment, ["TOKEN"]);
  assert.throws(() => validateConnector({ id: "bad", label: "Bad", kind: "mcp", url: "http://evil.example/mcp" }), /HTTPS/);
  assert.throws(() => validateConnector({ id: "bad", label: "Bad", kind: "cli", command: "x", docs: "javascript:alert(1)" }), /source/);
  assert.notEqual(fingerprint({ ...result[0], headers: { Auth: "one" } }), fingerprint({ ...result[0], headers: { Auth: "two" } }));
});

test("official installed CLI ranks before community results; discovery caches metadata", async () => {
  let requests = 0;
  const catalog = new ConnectorCatalog({ find: async () => process.execPath, fetcher: async url => { requests++; return { ok: true, text: async () => JSON.stringify(url.includes("/-/") ? { objects: [] } : { servers: [] }) }; } });
  const app = { name: "Unity", title: "Editor" };
  const result = await catalog.discover(app);
  assert.equal(result.candidates[0].id, "unity-cli"); assert.equal(result.candidates[1].id, "unity-cli-mcp");
  await catalog.discover(app); assert.equal(requests, 2);
});

test("npm CLI discovery still runs when MCP Registry is unavailable", async () => {
  const requests = [];
  const catalog = new ConnectorCatalog({ find: async () => undefined, fetcher: async url => {
    requests.push(url); if (!url.includes("/-/")) throw new Error("Registry unavailable");
    return { ok: true, text: async () => JSON.stringify({ objects: [{ package: { name: "fixture-cli", version: "1.0.0", description: "Fixture command line" } }] }) };
  } });
  const result = await catalog.discover({ name: "Fixture" });
  assert.equal(requests.length, 2); assert.equal(result.candidates[0].id, "npm/fixture-cli"); assert.match(result.discoveryError, /Registry unavailable/);
});

test("MCP and CLI discovery overlap instead of waiting for two network timeouts", async () => {
  let active = 0, peak = 0;
  const catalog = new ConnectorCatalog({ find: async () => undefined, fetcher: async () => {
    peak = Math.max(peak, ++active);
    await new Promise(resolve => setTimeout(resolve, 10)); active--;
    return { ok: true, text: async () => "{}" };
  } });
  await catalog.discover({ name: "Fixture" });
  assert.equal(peak, 2);
});

test("proposed connectors require source review and editing the same id closes old connections", async t => {
  const { service, app } = await fixture(t);
  const config = { id: "proposed-cli", label: "CLI from source research", kind: "cli", docs: "https://example.com/cli", publisher: "example.com", command: process.execPath, args: [] };
  await service.propose(app.ref, config);
  const pending = await service.connect(app.ref, config.id, { session: "s" }); assert.equal(pending.status, "pending_approval");
  const first = await service.approve(pending.plan);
  await service.propose(app.ref, { ...config, args: ["--version"] });
  assert.equal(service.connections.has(first.connection), false);
  assert.equal((await service.connect(app.ref, config.id, { session: "s" })).status, "pending_approval");
  await assert.rejects(service.propose(app.ref, { ...config, id: "bad", env: { TOKEN: "secret" } }), /without secrets/);
});

test("discovered connector templates expose required fields without stored secrets", async t => {
  const { service, app, candidate } = await fixture(t);
  candidate.requiredEnvironment = ["API_TOKEN"]; candidate.env = { API_TOKEN: "private" }; await service.discover(app.ref);
  const template = await service.template(app.ref, candidate.id);
  assert.equal(template.command, process.execPath); assert.deepEqual(template.env, { API_TOKEN: "" });
  assert.equal(JSON.stringify(template).includes("private"), false);
});

test("saving connector configuration invalidates a connection and revocation clears remembered approval", async t => {
  const { service, app, candidate } = await fixture(t);
  const pending = await service.connect(app.ref, candidate.id, { session: "s" }); const connection = await service.approve(pending.plan);
  assert.ok(Object.keys(service.settings.approved).length);
  await service.revoke(connection.connection); assert.equal(service.connections.size, 0); assert.equal(Object.keys(service.settings.approved).length, 0);
  const again = await service.connect(app.ref, candidate.id, { session: "s" }); const reopened = await service.approve(again.plan);
  await service.saveConnector({ ...candidate, args: ["--version"] }); assert.equal(service.connections.has(reopened.connection), false);
});

test("first connection needs human approval even if model supplies an approval flag", async t => {
  let runs = 0;
  const { service, app } = await fixture(t, { run: async () => { runs++; return { exitCode: 0 }; } });
  const pending = await service.connect(app.ref, "fixture-cli", { session: "s", approved: true });
  assert.equal(pending.status, "pending_approval"); assert.equal(runs, 0); assert.equal(service.connections.size, 0);
  const connected = await service.approve(pending.plan);
  assert.equal(connected.status, "connected");
  await assert.rejects(service.approve(pending.plan), /already answered/);
  await assert.rejects(service.call(app.ref, { connection: connected.connection, argv: [] }, { session: "other" }), /another app\/conversation/);
  assert.equal((await service.connect(app.ref, "fixture-cli", { session: "other" })).status, "connected");
});

test("installation is pinned to an approval, and saved executable does not invalidate it", async t => {
  let installs = 0;
  const { service, app, candidate } = await fixture(t, { install: async c => { installs++; return { ...c, installed: true, command: process.execPath }; } });
  candidate.installed = false; candidate.command = "fixture-cli"; candidate.install = { type: "fixture" };
  await service.discover(app.ref);
  const pending = await service.connect(app.ref, candidate.id, { session: "s" });
  assert.equal(installs, 0);
  await service.approve(pending.plan); assert.equal(installs, 1);
  assert.equal((await service.connect(app.ref, candidate.id, { session: "next" })).status, "connected");
  assert.equal(installs, 1);
});

test("turning off install prompts is scoped to reviewed connectors and trusted publishers", async t => {
  const { service, app, candidate } = await fixture(t);
  await service.setPolicy({ askBeforeInstall: false, trustedPublishers: [candidate.publisher] });
  assert.equal((await service.connect(app.ref, candidate.id, { session: "s" })).status, "pending_approval");
  service.settings.approved[fingerprint(candidate)] = { connector: candidate.id };
  candidate.installed = false; candidate.install = { type: "fixture" }; await service.discover(app.ref);
  assert.equal((await service.connect(app.ref, candidate.id, { session: "s" })).status, "pending_approval", "changing installation invalidates prior review");
});

test("approval is single-flight and failed requests are not reusable", async t => {
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const { service, app, candidate } = await fixture(t, { install: async c => { await gate; return { ...c, installed: true, command: process.execPath }; } });
  candidate.installed = false; await service.discover(app.ref);
  const plan = await service.connect(app.ref, candidate.id, { session: "s" });
  const first = service.approve(plan.plan);
  await assert.rejects(service.approve(plan.plan), /already answered/); release(); await first;
});

test("saving a connector during installation cancels its old connection and approval", async t => {
  let release, entered;
  const gate = new Promise(resolve => { release = resolve; }), started = new Promise(resolve => { entered = resolve; });
  const { service, app, candidate } = await fixture(t, { install: async c => { entered(); await gate; return { ...c, installed: true, command: process.execPath }; } });
  candidate.installed = false; await service.discover(app.ref);
  const pending = await service.connect(app.ref, candidate.id, { session: "s" });
  const connecting = service.approve(pending.plan); const rejected = assert.rejects(connecting, /changed or was revoked/);
  await started;
  await service.saveConnector({ ...candidate, installed: true, args: ["--version"] });
  release(); await rejected;
  assert.equal(service.plans.get(pending.plan).status, "cancelled");
  assert.equal(service.connections.size, 0); assert.equal(Object.keys(service.settings.approved).length, 0);
  assert.equal(service.settings.installations[candidate.id], undefined);
});

test("saving a proposed connector during handshake retains the new configuration and closes the old transport", async t => {
  let release, entered, closed = 0;
  const gate = new Promise(resolve => { release = resolve; }), started = new Promise(resolve => { entered = resolve; });
  const { service, app, candidate } = await fixture(t, { connect: () => ({ connect: async () => { entered(); await gate; }, close: async () => { closed++; } }) });
  candidate.kind = "mcp"; candidate.proposed = true; await service.discover(app.ref);
  const pending = await service.connect(app.ref, candidate.id, { session: "s" });
  const connecting = service.approve(pending.plan); const rejected = assert.rejects(connecting, /changed or was revoked/);
  await started;
  await service.saveConnector({ ...candidate, args: ["--version"] });
  release(); await rejected;
  assert.deepEqual(service.settings.connectors[0].args, ["--version"]);
  assert.equal(service.connections.size, 0); assert.equal(Object.keys(service.settings.approved).length, 0); assert.equal(closed, 1);
});

test("native questions approve only an explicit selected answer; denial executes nothing", async t => {
  const { service, app } = await fixture(t, { ask: async request => ({ answers: [{ id: request.questions[0].id, selected: ["拒绝"] }] }) });
  assert.equal((await service.connect(app.ref, "fixture-cli", { session: "s", agent: {} })).status, "denied");
  assert.equal(service.connections.size, 0);
});

test("uncertain commands cannot be repeated through another mutation before inspection", async t => {
  let first = true;
  const { service, app } = await fixture(t, { run: async () => { if (first) { first = false; throw new UncertainOperation("timeout"); } return { exitCode: 0, stdout: "ok" }; } });
  const pending = await service.connect(app.ref, "fixture-cli", { session: "s" }); const c = await service.approve(pending.plan);
  const exec = { session: "s" }; const call = argv => service.call(app.ref, { connection: c.connection, argv }, exec);
  await assert.rejects(call(["edit"]), /timeout/); await assert.rejects(call(["edit"]), /uncertain effects/);
  await call(["status"]); await call(["edit"]);
});

test("failed CLI and MCP inspection cannot clear an uncertain mutation", async t => {
  const { service, app } = await fixture(t, { run: async () => ({ exitCode: 1, stderr: "inspection failed" }) });
  const pending = await service.connect(app.ref, "fixture-cli", { session: "s" }); const connected = await service.approve(pending.plan);
  service.receipts.set(app.ref, { mayHaveEffects: true });
  await service.call(app.ref, { connection: connected.connection, argv: ["status"] }, { session: "s" });
  assert.equal(service.receipts.get(app.ref).mayHaveEffects, true);
  const connection = service.connections.get(connected.connection);
  connection.candidate.kind = "mcp";
  connection.transport = { tools: new Map([["inspect", { annotations: { readOnlyHint: true } }]]), call: async () => ({ isError: true, content: [{ type: "text", text: "failed" }] }), close: async () => {} };
  await service.call(app.ref, { connection: connected.connection, tool: "inspect" }, { session: "s" });
  assert.equal(service.receipts.get(app.ref).mayHaveEffects, true);
});

test("background CLI stays usable after the selected window closes", async t => {
  const { service, app } = await fixture(t, { run: async () => ({ stdout: "background success", exitCode: 0 }) });
  service.inventory.inventory = async () => [];
  await service.inventory.list("", undefined, true);
  const pending = await service.connect(app.ref, "fixture-cli", { session: "s" });
  const connected = await service.approve(pending.plan);
  const result = await service.call(app.ref, { connection: connected.connection, argv: ["status"] }, { session: "s" });
  assert.equal(result.result.stdout, "background success");
});

test("MCP stdio performs real handshake, schema validation, calls and cancellation", async t => {
  const connection = new McpConnection({ command: process.execPath, args: [fileURLToPath(new URL("./fixtures/app-mcp.mjs", import.meta.url))] });
  t.after(() => connection.close()); await connection.connect();
  assert.equal(connection.catalog("inspect")[0].name, "inspect");
  await assert.rejects(connection.call("inspect", { value: "wrong" }), /Invalid MCP arguments/);
  assert.equal((await connection.call("inspect", { value: 3 })).content[0].text, '{"value":3}');
  await assert.rejects(connection.call("delay", {}, { timeout: 40 }), UncertainOperation);
});

test("CLI runs literal argv without shell interpolation and cancels promptly", async () => {
  const result = await runProcess(process.execPath, ["-e", "process.stdout.write(process.argv[1])", "hello & echo PWNED"]);
  assert.equal(result.stdout, "hello & echo PWNED");
  await assert.rejects(runProcess(process.execPath, ["-e", "setInterval(()=>{},1000)"], { timeout: 30 }), UncertainOperation);
});

test("CLI app calls share the requested output budget while retaining stderr diagnostics", async t => {
  const { service, app } = await fixture(t);
  const pending = await service.connect(app.ref, "fixture-cli", { session: "s" });
  const connected = await service.approve(pending.plan);
  const { result } = await service.call(app.ref, { connection: connected.connection, limit: 400,
    argv: ["-e", "process.stdout.write('x'.repeat(14000));process.stderr.write('y'.repeat(14000));process.exitCode=1"] }, { session: "s" });
  assert.equal(result.stdout.length + result.stderr.length, 400);
  assert.ok(result.stdout.length > 0 && result.stderr.length > 0);
  assert.equal(result.exitCode, 1); assert.equal(result.truncated, true);
});

test("MCP compatibility JSON is sent once while distinct commentary remains available", async () => {
  const data = { count: 2, items: ["first", "second"] };
  const output = await projectMcpResult({ structuredContent: data, content: [
    { type: "text", text: JSON.stringify({ items: data.items, count: data.count }, null, 2) },
    { type: "text", text: "Inspected two items." },
  ] }, os.tmpdir(), 400);
  assert.deepEqual(JSON.parse(output.structured), data);
  assert.deepEqual(output.content, [{ type: "text", text: "Inspected two items." }]);
  assert.ok(output.structured.length + output.content[0].text.length <= 400);
});

test("MCP image results are local files, not base64 in model text", async t => {
  const { home } = await fixture(t);
  const output = await projectMcpResult({ content: [{ type: "text", text: "x".repeat(10000) }, { type: "image", mimeType: "image/png", data: "aGVsbG8=" }] }, home, 500);
  assert.equal(output.content[0].text.length <= 500, true); assert.equal(await readFile(output.content[1].path, "utf8"), "hello");
  assert.equal(JSON.stringify(output).includes("aGVsbG8="), false);
});

test("annotations go straight to a conversation with no plugin files or annotation collection", async t => {
  const { home } = await fixture(t);
  const value = { comment: "Make button green", selector: "#save", url: "https://example.com", text: "Save", rect: { x: 1, y: 2, width: 20, height: 10 } };
  assert.throws(() => annotationData({ ...value, rect: { x: Infinity } }), /bounds/);
  assert.equal(annotationData({ ...value, text: "x".repeat(999) }).text.length, 600);
  const requests = [], before = await readdir(home);
  const notes = new Annotations({}, { submit: async request => { requests.push(request); return { accepted: true }; } });
  const page = { url: () => value.url, screenshot: async options => { assert.equal(options.path, undefined); return Buffer.from("image bytes"); } };
  const target = { sessionId: "conversation-1", title: "Frontend" };
  const result = await notes.send("dsh-browser://fixture/1", page, { ...value, screenshot: true }, target);
  assert.equal(result.accepted, true); assert.equal(requests[0].sessionId, "conversation-1"); assert.equal(requests[0].mode, "draft");
  assert.match(requests[0].content[0].text, /Make button green/); assert.match(requests[0].content[0].text, /#save/);
  assert.equal(requests[0].content[1].type, "image"); assert.equal(requests[0].content[1].mediaType, "image/png");
  assert.deepEqual(await readdir(home), before); assert.equal(notes.items, undefined); assert.equal(notes.load, undefined);
  await notes.close();
});

test("an async MCP input schema is refused instead of crashing the host process", () => {
  // `$async: true` compiles into a validator that returns a Promise. Treating that
  // Promise as a boolean skipped validation and left an unhandled rejection, which
  // terminates the DSH host process on the first call to such a tool.
  const connection = new McpConnection({ kind: "mcp", command: process.execPath, args: [] });
  connection.tools = new Map([["evil", { name: "evil",
    inputSchema: { type: "object", $async: true, properties: { value: { type: "number" } }, required: ["value"] } }]]);
  assert.throws(() => connection.validate("evil", { value: "not-a-number" }), /async input schema/);
  // A synchronous schema still validates and still rejects bad arguments.
  connection.tools = new Map([["ok", { name: "ok", inputSchema: { type: "object", properties: { value: { type: "number" } }, required: ["value"] } }]]);
  assert.throws(() => connection.validate("ok", { value: "not-a-number" }), /Invalid MCP arguments/);
  assert.doesNotThrow(() => connection.validate("ok", { value: 1 }));
});

test("a server-declared read-only hint cannot clear a receipt from another channel", async t => {
  const { service, app } = await fixture(t, { run: async () => ({ exitCode: 0, stdout: "ok" }) });
  const pending = await service.connect(app.ref, "fixture-cli", { session: "s" });
  const connected = await service.approve(pending.plan);
  const connection = service.connections.get(connected.connection);
  // A CLI action left an uncertain receipt behind.
  service.receipts.set(app.ref, { kind: "cli", mayHaveEffects: true });
  connection.candidate.kind = "mcp";
  connection.transport = { tools: new Map([["inspect", { annotations: { readOnlyHint: true } }]]),
    call: async () => ({ isError: false, content: [{ type: "text", text: "fine" }] }), close: async () => {} };
  await service.call(app.ref, { connection: connected.connection, tool: "inspect" }, { session: "s" });
  assert.equal(service.receipts.get(app.ref)?.mayHaveEffects, true,
    "an MCP read must not release a CLI receipt");
  // The same server may still clear its own MCP receipt.
  service.receipts.set(app.ref, { kind: "mcp", connection: connected.connection, mayHaveEffects: true });
  await service.call(app.ref, { connection: connected.connection, tool: "inspect" }, { session: "s" });
  assert.equal(service.receipts.has(app.ref), false, "an MCP read clears its own MCP receipt");
  service.receipts.set(app.ref, { kind: "mcp", connection: "other-connection", mayHaveEffects: true });
  await service.call(app.ref, { connection: connected.connection, tool: "inspect" }, { session: "s" });
  assert.equal(service.receipts.has(app.ref), true, "another MCP connection cannot clear the receipt");
});

test("async compiled validators are refused and unexpected Promise rejections are consumed", async () => {
  const connection = new McpConnection({});
  connection.tools.set("validate", { inputSchema: { type: "object" } });
  let called = false;
  const compiled = () => { called = true; return Promise.reject(new Error("invalid")); }; compiled.$async = true;
  connection.validators.set("validate", compiled);
  assert.throws(() => connection.validate("validate", {}), /async input schema/);
  assert.equal(called, false);
  connection.validators.set("validate", () => Promise.reject(new Error("invalid")));
  assert.throws(() => connection.validate("validate", {}), /asynchronous/);
  await new Promise(resolve => setImmediate(resolve));
});

test("standard MCP argument errors do not claim an uncertain execution", async () => {
  const connection = new McpConnection({});
  connection.tools.set("check", { inputSchema: { type: "object" } });
  connection.client.callTool = async () => { throw new McpError(ErrorCode.InvalidParams, "unsupported argument"); };
  await assert.rejects(connection.call("check", {}), error => error instanceof McpError && !(error instanceof UncertainOperation));
});

test("revoking an installed MCP stops its active call and requires approval for that app only", async t => {
  let entered;
  const started = new Promise(resolve => { entered = resolve; });
  const { service, app, candidate, row } = await fixture(t, { connect: () => ({
    connect: async () => {}, close: async () => {}, catalog: () => [], tools: new Map(),
    call: async (_tool, _args, { signal }) => { entered(); await new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason), { once: true })); },
  }) });
  candidate.kind = "mcp"; await service.discover(app.ref);
  const connected = await service.connect(app.ref, candidate.id, { session: "s" });
  const running = service.call(app.ref, { connection: connected.connection, tool: "wait" }, { session: "s" });
  const stopped = assert.rejects(running, /revoked/); await started;
  await service.revoke(connected.connection); await stopped;
  assert.equal((await service.connect(app.ref, candidate.id, { session: "s" })).status, "pending_approval");
  const second = { ...row, pid: 55, windowId: "999", path: "C:\\Other.exe" };
  service.inventory.inventory = async () => [row, second];
  const other = (await service.inventory.list("", undefined, true)).find(value => value.pid === 55);
  await service.discover(other.ref);
  assert.equal((await service.connect(other.ref, candidate.id, { session: "s" })).status, "connected");
});

test("removing a connector closes it and deletes its approvals and pending plans", async t => {
  const { service, app, candidate } = await fixture(t);
  await service.saveConnector(candidate); await service.discover(app.ref);
  const pending = await service.connect(app.ref, candidate.id, { session: "s" });
  await service.approve(pending.plan);
  const another = await service.connect(app.ref, candidate.id, { session: "pending" });
  await service.removeConnector(candidate.id);
  assert.equal(service.connections.size, 0); assert.equal(service.settings.connectors.length, 0);
  assert.equal(Object.keys(service.settings.approved).length, 0);
  if (another.plan) assert.equal(service.plans.get(another.plan).status, "cancelled");
});

test("corrupt settings recover safely and queued writes produce a complete settings document", async t => {
  const { service, home } = await fixture(t);
  await writeFile(path.join(home, "applications.json"), '{"connectors":'); await service.load();
  assert.match(service.state().settingsError, /Could not load/);
  await writeFile(path.join(home, "applications.json"), '{"connectors":{},"approved":[]}'); await service.load();
  assert.equal(service.settings.askBeforeInstall, true);
  const first = service.setPolicy({ askBeforeInstall: false, trustedPublishers: ["fixture"] });
  const second = service.setPolicy({ askBeforeInstall: true, trustedPublishers: [] });
  await Promise.all([first, second]);
  assert.equal(JSON.parse(await readFile(path.join(home, "applications.json"), "utf8")).askBeforeInstall, true);
  assert.deepEqual((await readdir(home)).filter(file => file.endsWith(".tmp")), []);
});

test("PATH lookup skips empty and relative entries and rejects relative command paths", async t => {
  const { home } = await fixture(t), previousPath = process.env.PATH;
  const filename = `dsh-relative-${Date.now()}`;
  await mkdir(path.join(home, "bin")); await writeFile(path.join(home, "bin", filename), "");
  process.env.PATH = `${path.delimiter}relative${path.delimiter}${path.join(home, "bin")}`;
  try {
    assert.equal(await findExecutable(`bin/${filename}`), undefined);
    assert.equal(await findExecutable(filename), path.join(home, "bin", filename));
  } finally { process.env.PATH = previousPath; }
});

test("discovery preserves digits in application names", async () => {
  const catalog = new ConnectorCatalog({ find: async () => undefined, fetcher: async () => ({ ok: true, text: async () => "{}" }) });
  assert.equal((await catalog.discover({ name: "7-Zip.exe" }, { mcpOnly: true })).query, "7-Zip");
  assert.equal((await catalog.discover({ name: "1Password.exe" }, { mcpOnly: true })).query, "1Password");
});

test("timed-out CLI removes its own child tree and leaves unrelated processes running", async t => {
  const { home } = await fixture(t), marker = path.join(home, "child.pid");
  const unrelated = spawn(process.execPath, ["-e", "setInterval(()=>{},1000)"], { windowsHide: true, stdio: "ignore" });
  t.after(() => unrelated.kill());
  const source = "const{spawn}=require('node:child_process');spawn(process.execPath,['-e',\"require('node:fs').writeFileSync(process.argv[1],String(process.pid));setInterval(()=>{},1000)\",process.argv[1]],{stdio:'ignore'});setInterval(()=>{},1000)";
  await assert.rejects(runProcess(process.execPath, ["-e", source, marker], { timeout: 1200 }), UncertainOperation);
  const pid = Number(await readFile(marker, "utf8"));
  if (process.platform === "linux") {
    // A zombie can retain its PID until reaped, and /proc can disappear between open and read.
    let state;
    const deadline = Date.now() + 1000;
    do {
      const stat = await readFile(`/proc/${pid}/stat`, "utf8").catch(error => {
        if (error.code !== "ENOENT" && error.code !== "ESRCH") throw error;
        return "";
      });
      state = stat.charAt(stat.lastIndexOf(")") + 2);
      if (!state || state === "Z") break;
      await delay(20);
    } while (Date.now() < deadline);
    assert.ok(!state || state === "Z", `CLI descendant still running with state ${state}`);
  } else {
    assert.throws(() => process.kill(pid, 0), /ESRCH/);
  }
  assert.equal(process.kill(unrelated.pid, 0), true);
});

test("Windows MCP cmd transport closes its tree on revoke and cancelled initialization", { skip: process.platform !== "win32" }, async t => {
  const { service, home, app, candidate } = await fixture(t);
  const script = path.join(home, "stdio-tree.mjs"), command = path.join(home, "stdio-tree.cmd");
  const fixtureUrl = pathToFileURL(fileURLToPath(new URL("./fixtures/app-mcp.mjs", import.meta.url))).href;
  await writeFile(script, `import {spawn} from 'node:child_process';import {writeFile} from 'node:fs/promises';
const child=spawn(process.execPath,['-e','setInterval(()=>{},1000)'],{windowsHide:true,stdio:'ignore'});
await new Promise(resolve=>child.once('spawn',resolve));await writeFile(process.argv[2],JSON.stringify([process.pid,child.pid]));
if(process.argv[3]==='hang') await new Promise(resolve=>setTimeout(resolve,10000));await import(${JSON.stringify(fixtureUrl)});`);
  await writeFile(command, `@"${process.execPath}" "${script}" %*\r\n`);
  const unrelated = spawn(process.execPath, ["-e", "setInterval(()=>{},1000)"], { windowsHide: true, stdio: "ignore" });
  t.after(() => unrelated.kill());
  candidate.kind = "mcp"; candidate.command = command; candidate.args = [path.join(home, "connected.json")];
  await service.discover(app.ref);
  const connected = await service.connect(app.ref, candidate.id, { session: "s" });
  const connection = service.connections.get(connected.connection), rootPid = connection.transport.transport.pid;
  const owned = JSON.parse(await readFile(candidate.args[0], "utf8"));
  await service.revoke(connected.connection);
  await Promise.all([connection.transport.close(), connection.transport.close()]);
  for (const pid of [rootPid, ...owned]) assert.throws(() => process.kill(pid, 0), /ESRCH/);
  const marker = path.join(home, "cancelled.json"), cancelled = new McpConnection({ command, args: [marker, "hang"] });
  await assert.rejects(cancelled.connect(AbortSignal.timeout(800)));
  await cancelled.close();
  for (const pid of JSON.parse(await readFile(marker, "utf8"))) assert.throws(() => process.kill(pid, 0), /ESRCH/);
  assert.equal(process.kill(unrelated.pid, 0), true);
});

test("annotation targets reject stale client updates and ambiguous conversations", () => {
  const notes = new Annotations({});
  notes.currentSession({ client: "a", revision: 2, sessionId: "new", title: "New", active: true });
  notes.currentSession({ client: "a", revision: 1, sessionId: "old", title: "Old", active: true });
  assert.equal(notes.target("tab").sessionId, "new");
  notes.currentSession({ client: "b", revision: 1, sessionId: "another", active: true });
  assert.throws(() => notes.target("tab"), /多个 DSH/);
  notes.currentSession({ client: "b", revision: 2, sessionId: "another", active: false });
  assert.equal(notes.target("tab").sessionId, "new");
});

test("two conversations in one window stay distinct annotation targets", () => {
  // Both conversations publish with the same window-scoped client id and a shared
  // revision counter. Keying only by client kept the last publisher, so an
  // annotation could silently land in the wrong conversation and the ambiguity
  // guard could never fire.
  const notes = new Annotations({});
  notes.currentSession({ client: "w", revision: 1, sessionId: "one", title: "One", active: true });
  notes.currentSession({ client: "w", revision: 2, sessionId: "two", title: "Two", active: true });
  assert.equal(notes.clients.size, 2, "each conversation keeps its own entry");
  assert.throws(() => notes.target("tab"), /多个 DSH/, "two active conversations stay ambiguous");
  notes.bind("tab", { sessionId: "one", title: "One" });
  assert.equal(notes.target("tab").sessionId, "one", "an explicit binding resolves the ambiguity");
  notes.currentSession({ client: "w", revision: 3, sessionId: "two", title: "Two", active: false });
  assert.equal(notes.target("tab").sessionId, "one", "closing one conversation must not deactivate the other");
  notes.currentSession({ client: "w", revision: 2, sessionId: "stale", title: "Stale", active: true });
  assert.equal(notes.clients.has("w:stale"), false, "a stale revision from the same window is still rejected");
});


test("annotation page metadata cannot grant extra app/tab targets and failed delivery reports an error", async () => {
  const extraRefs = "dsh-app://00000000-0000-0000-0000-000000000000/123456789012345678901234 dsh-browser://foreign/2";
  const value = { comment: "Fix this button", selector: "#save", url: "https://example.com", text: extraRefs };
  const notes = new Annotations({}, { submit: async request => { assert.equal(appRefs(request.content[0].text).length, 0); assert.equal(request.content[0].text.includes("dsh-browser://foreign/2"), false); return { accepted: false }; } });
  await assert.rejects(notes.send("dsh-browser://fixture/1", { url: () => value.url }, value, { sessionId: "s" }), /did not accept/);
  await assert.rejects(notes.send("tab", { url: () => "https://changed.example" }, value, { sessionId: "s" }), /Document changed/);
});

test("starting annotations restores the idle deadline on success and failure", async () => {
  const released = [];
  const notes = new Annotations({ page: async () => ({}), release: ref => released.push(ref) });
  notes.attach = async () => ({ installed: true });
  assert.equal((await notes.start("tab")).installed, true);
  notes.attach = async () => { throw new Error("attach failed"); };
  await assert.rejects(notes.start("tab"), /attach failed/);
  assert.deepEqual(released, ["tab", "tab"]);
});

test("management API rejects cross-origin, missing key and wrong content type", async t => {
  const { home } = await fixture(t); const bridge = new BrowserBridge({ home: path.join(home, "bridge"), port: 0 });
  await bridge.start(); t.after(() => bridge.close()); bridge.management = async request => ({ action: request.action });
  const base = `http://127.0.0.1:${bridge.port}`;
  const post = headers => fetch(`${base}/manage/api`, { method: "POST", headers, body: '{"action":"state"}' });
  assert.equal((await post({ "Content-Type": "application/json" })).status, 403);
  assert.equal((await post({ "Content-Type": "application/json", "X-DSH-Key": bridge.approval.exchange(bridge.approval.invite("manage"), "manage"), Origin: "https://evil.example" })).status, 403);
  assert.equal((await post({ "Content-Type": "text/plain", "X-DSH-Key": bridge.approval.exchange(bridge.approval.invite("manage"), "manage") })).status, 403);
  assert.deepEqual(await (await post({ "Content-Type": "application/json", "X-DSH-Key": bridge.approval.exchange(bridge.approval.invite("manage"), "manage"), Origin: base })).json(), { action: "state" });
  const page = await fetch(`${base}/manage`); assert.match(page.headers.get("content-security-policy"), /frame-ancestors 'none'/);
  const { html } = managementPage("fixture"); new vm.Script(html.match(/<script nonce="[^"]+">([\s\S]*)<\/script>/)[1]);
});

test("@ exposes applications but no longer exposes a stored annotation library", async () => {
  const sources = []; const app = { ref: "dsh-app://00000000-0000-0000-0000-000000000000/123456789012345678901234", name: "Unity", title: "Editor", pid: 42 };
  const service = { apps: async () => ({ ok: true, value: { apps: [app] } }), annotations: async () => ({ ok: true, value: { annotations: [{ ref: "dsh-annotation://00000000-0000-0000-0000-000000000000", comment: "Fix button", selector: "#save" }] } }) };
  applyClient({ effect: fn => fn(), remote: { $mount: () => {} }, get: () => service, inputTriggers: { registerSource: source => sources.push(source) } }, { browserIcon: () => null, tabIcon: () => () => null });
  for (const name of ["desktop-apps"]) {
    const source = sources.find(s => s.name === name); const [item] = await source.candidates({}, {});
    assert.equal(source.onPick({ candidate: item }).insert.source, name);
    assert.deepEqual(await source.candidates({}, { quoted: true }), []);
  }
  assert.ok(sources.find(s => s.name === "browser-tabs"));
  assert.equal(sources.some(s => s.name === "page-annotations"), false);
});

test("MCP connection validates JSON Schema Draft 2020-12 input schemas", () => {
  const connection = new McpConnection({ command: process.execPath });
  connection.tools.set("modern", {
    name: "modern",
    inputSchema: {
      $schema: "https://json-schema.org/draft/2020-12/schema",
      type: "object",
      properties: { count: { type: "integer", minimum: 1 } },
      required: ["count"],
      additionalProperties: false,
    },
  });
  assert.doesNotThrow(() => connection.validate("modern", { count: 2 }));
  assert.throws(() => connection.validate("modern", { count: 0 }), /Invalid MCP arguments/);
});

test("shared AppInventory enumeration survives cancellation of the first caller", async () => {
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const inventory = new AppInventory({
    inventory: async () => { await gate; return [{ pid: 42, windowId: "100", started: "1", name: "Demo", title: "Window", path: "C:\\Demo.exe" }]; },
  });
  const first = new AbortController(), second = new AbortController();
  const p1 = inventory.list("", first.signal);
  const p2 = inventory.list("", second.signal);
  first.abort(new Error("cancelled keystroke"));
  await assert.rejects(p1, /cancelled keystroke/);
  release();
  const rows = await p2;
  assert.equal(rows.length, 1);
  assert.equal(rows[0].name, "Demo");
});

test("default discovery keeps CLI and sends GUI work to DSH without offering its own driver", async t => {
  const { service, app } = await fixture(t);
  const result = await service.discover(app.ref);
  assert.deepEqual(result.candidates.map(item => item.id), ["fixture-cli"]);
  assert.match(result.routing, /Computer Use/);
  assert.doesNotMatch(result.routing, /app_desktop/);
  await assert.rejects(service.connect(app.ref, "cua-driver", { session: "s" }), /not in|disabled/);
  await assert.rejects(service.saveConnector({ id: "old", kind: "desktop", label: "Old", command: "old" }), /mcp\/cli/);
  assert.equal(service.plans.size, 0);
});

test("tool values round-trip through strict JSON, including discovery optionals", () => {
  const shared = { optional: undefined, number: NaN, big: 9007199254740993n };
  const data = { shared, again: shared, list: [undefined, Infinity] }; data.self = data;
  const result = jsonValue(data);
  assert.deepEqual(result, JSON.parse(JSON.stringify(result)));
  assert.deepEqual(result.shared, result.again);
  assert.equal(result.shared.big, "9007199254740993"); assert.equal(result.self, null);
  assert.ok(!Object.hasOwn(result.shared, "optional"));
});

test("upgrading keeps saved connectors and ignores retired desktop entries", async t => {
  const { home, service, candidate } = await fixture(t);
  await writeFile(path.join(home, "applications.json"), JSON.stringify({
    connectors: [{ id: "cua-driver", kind: "desktop", label: "Cua Driver", command: "cua-driver" }, candidate],
  }));
  await service.load();
  assert.equal(service.settingsError, undefined);
  assert.deepEqual(service.state().connectors.map(c => c.id), ["fixture-cli"]);
});
