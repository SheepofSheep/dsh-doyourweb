import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { NetworkCapture } from "../src/network.js";
import { BrowserEngine } from "../src/engine.js";
import { Diagnostics } from "../src/diagnostics.js";

test("network capture is opt-in, bounded, paginated and stores metadata only", async () => {
  const page = new EventEmitter(), bridge = new EventEmitter();
  bridge.page = async () => page;
  const engine = new BrowserEngine(bridge);
  assert.equal((await engine.network("tab")).capturing, false);
  assert.equal(page.listenerCount("request"), 0);
  const started = await engine.network("tab", { action: "start" });
  assert.ok(started.capturingSince);
  for (let i = 0; i < 205; i++) {
    const request = { url: () => `https://user:secret@example.com/api/${i}?token=secret#secret`, method: () => "POST", resourceType: () => "fetch" };
    page.emit("request", request);
    page.emit("response", { request: () => request, status: () => i === 204 ? 500 : 200,
      headers: () => ({ "content-type": "application/json; charset=utf-8", "set-cookie": "secret", authorization: "secret" }) });
    page.emit("requestfinished", request);
  }
  const listed = await engine.network("tab", { limit: 2 });
  assert.equal(listed.dropped, 5); assert.equal(listed.requests[0].id, 6); assert.equal(listed.nextAfterId, 7);
  const second = await engine.network("tab", { afterId: listed.nextAfterId, limit: 2 });
  assert.equal(second.requests[0].id, 8);
  const errors = await engine.network("tab", { errorsOnly: true });
  assert.equal(errors.requests.length, 1); assert.equal(errors.requests[0].status, 500);
  const detail = await engine.network("tab", { action: "details", requestId: 205 });
  assert.equal(detail.request.mimeType, "application/json"); assert.ok(detail.request.durationMs >= 0);
  assert.equal(JSON.stringify(detail).includes("secret"), false);
  assert.equal("headers" in detail.request, false);
  assert.equal(engine.networks.get("tab").rows.length, 200);
  await engine.network("tab", { action: "stop" });
  assert.equal(page.listenerCount("request"), 0);
  assert.equal((await engine.network("tab")).capturing, false);
  await engine.network("tab", { action: "start" });
  assert.equal((await engine.network("tab")).requests.length, 0);
  bridge.emit("release", "tab");
  assert.equal(page.listenerCount("request"), 0); assert.equal(engine.networks.size, 0);
  const reconnected = await engine.network("tab");
  assert.equal(reconnected.capturing, false, "reconnection does not restart a discarded capture");
  assert.equal(reconnected.capturingSince, null);
  assert.deepEqual(reconnected.requests, []);
  assert.match(reconnected.note, /Not recording/);
  engine.close();
});

test("network filters successful static assets but retains failures; clear removes prior records", () => {
  const page = new EventEmitter(), capture = new NetworkCapture(page);
  for (const state of ["requestfinished", "requestfailed"]) {
    const request = { url: () => "https://example.com/image.png", method: () => "GET", resourceType: () => "image" };
    page.emit("request", request); page.emit(state, request);
  }
  assert.equal(capture.result({}).requests.length, 1);
  assert.equal(capture.result({ includeStatic: true }).requests.length, 2);
  assert.equal(capture.result({ query: "absent" }).requests.length, 0);
  capture.clear(); assert.equal(capture.result({}).requests.length, 0);
  assert.throws(() => capture.result({ action: "details", requestId: 1 }), /unavailable/);
  capture.close();
});

test("diagnostic metadata redacts raw command failures, tiers error/warn/info, and gates info behind recordInfo", () => {
  const diagnostics = new Diagnostics({ capacity: 4, version: "0.3.0" });
  assert.equal(diagnostics.state().recordInfo, false, "normal info logs are off by default");

  // Normal info events are skipped by default and counted in droppedInfo.
  diagnostics.record({ id: 1, method: "Page.navigate", phase: "host_send" });
  diagnostics.record({ id: 1, method: "Page.navigate", phase: "host_response", elapsedMs: 120 });
  assert.equal(diagnostics.state().events.length, 0);
  assert.equal(diagnostics.state().summary.droppedInfo, 2);

  // Warnings (decorate_failed / slow command) and errors are always captured when enabled.
  diagnostics.record({ id: 2, method: "annotations.attach", phase: "decorate_failed", error: "xml doc" });
  diagnostics.record({ id: 3, method: "Runtime.callFunctionOn", phase: "host_response", elapsedMs: 3600 });
  diagnostics.record({ id: 4, method: "Runtime.callFunctionOn", phase: "host_result",
    error: new Error("timeout https://example.com/?token=secret cookie=secret input=secret"), extensionVersion: "0.3.0" });

  const state = diagnostics.state();
  assert.equal(state.events.length, 3);
  assert.equal(state.events[0].level, "warn");
  assert.equal(state.events[1].level, "warn");
  assert.equal(state.events[1].code, "SLOW_COMMAND");
  assert.equal(state.events[2].level, "error");
  assert.equal(state.events[2].code, "TIMEOUT");
  assert.equal(state.summary.error, 1);
  assert.equal(state.summary.warn, 2);
  assert.equal(state.summary.info, 0);
  assert.equal(state.summary.byCode.TIMEOUT, 1);
  assert.equal(state.summary.byCode.SLOW_COMMAND, 1);
  assert.equal(JSON.stringify(state).includes("secret"), false);

  // Turning recordInfo on allows normal info events through.
  diagnostics.state({ recordInfo: true });
  diagnostics.record({ id: 5, method: "Network.enable", phase: "host_send" });
  assert.equal(diagnostics.state().events.length, 4);
  assert.equal(diagnostics.state().events.at(-1).level, "info");
  assert.equal(diagnostics.state().summary.info, 1);

  // Capacity cap still bounds storage; disabling stops all recording.
  diagnostics.record({ id: 6, method: "Runtime.evaluate", phase: "host_send" });
  assert.equal(diagnostics.state().events.length, 4);
  diagnostics.state({ enabled: false });
  diagnostics.record({ id: 7, method: "Network.enable", phase: "timeout", error: "timeout" });
  assert.equal(diagnostics.state().events.length, 4);
  assert.equal(diagnostics.state({ clear: true }).events.length, 0);
  assert.equal(diagnostics.state().summary.droppedInfo, 0);
});
