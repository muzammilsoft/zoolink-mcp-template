#!/usr/bin/env node
/** Smoke test: stdio JSON-RPC + HTTP mock. No network beyond localhost. */
import { spawn } from "node:child_process";
import assert from "node:assert";

const serverPath = new URL("../src/server.mjs", import.meta.url).pathname;

function rpcClient(child) {
  let buf = "", id = 0;
  const pending = new Map();
  child.stdout.on("data", (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i); buf = buf.slice(i + 1);
      if (!line.trim()) continue;
      const msg = JSON.parse(line);
      if (pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
    }
  });
  return (method, params = {}) =>
    new Promise((resolve) => {
      const myId = ++id;
      pending.set(myId, resolve);
      child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id: myId, method, params }) + "\n");
    });
}

async function stdioTests() {
  const child = spawn("node", [serverPath], { env: { ...process.env, ZOOLINK_SCOPES: "read" } });
  const rpc = rpcClient(child);
  try {
    const init = await rpc("initialize", { protocolVersion: "2024-11-05" });
    assert.equal(init.result.serverInfo.name, "zoolink-mcp-template");
    assert.equal((await rpc("ping")).result !== undefined, true);
    const tools = (await rpc("tools/list")).result.tools.map((t) => t.name);
    assert.deepEqual(tools, ["echo", "get_time", "calculator", "search_notes", "create_note"]);
    const echo = await rpc("tools/call", { name: "echo", arguments: { message: "سلام ZooLink" } });
    assert.equal(echo.result.structuredContent.echo, "سلام ZooLink");
    const calc = await rpc("tools/call", { name: "calculator", arguments: { operation: "multiply", a: 6, b: 7 } });
    assert.equal(calc.result.structuredContent.result, 42);
    const div0 = await rpc("tools/call", { name: "calculator", arguments: { operation: "divide", a: 1, b: 0 } });
    assert.equal(div0.result.isError, true);
    const time = await rpc("tools/call", { name: "get_time", arguments: {} });
    assert.equal(time.result.structuredContent.timezone, "Africa/Khartoum");
    const search = await rpc("tools/call", { name: "search_notes", arguments: { query: "zoolink" } });
    assert.ok(search.result.structuredContent.results.length >= 1);
    // write tool must be refused under read-only scopes
    const denied = await rpc("tools/call", { name: "create_note", arguments: { title: "x", body: "y" } });
    assert.equal(denied.result.isError, true);
    assert.match(denied.result.content[0].text, /requires scope "write"/);
    const unknown = await rpc("tools/call", { name: "nope", arguments: {} });
    assert.equal(unknown.error.code, -32602);
    const res = await rpc("resources/read", { uri: "zoolink://about" });
    assert.match(res.result.contents[0].text, /ZooLink/);
    const prompt = await rpc("prompts/get", { name: "summarize_notes", arguments: { language: "ar" } });
    assert.match(prompt.result.messages[0].content.text, /search_notes/);
    console.log("stdio: OK (initialize, ping, tools/list, echo, calculator, get_time, search_notes, scope denial, resources, prompts)");
  } finally {
    child.kill();
  }
}

async function httpTests() {
  process.env.ZOOLINK_SCOPES = "read,write";
  process.env.ZOOLINK_TOKEN = "test-token-not-a-secret";
  const { startHttp } = await import("../src/server.mjs");
  const server = await startHttp(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const health = await (await fetch(`${base}/health`)).json();
    assert.equal(health.ok, true);
    const manifest = await (await fetch(`${base}/.well-known/zoolink.json`)).json();
    assert.equal(manifest.auth.type, "bearer");
    assert.ok(manifest.tools.length >= 5);
    const unauth = await fetch(`${base}/mcp`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) });
    assert.equal(unauth.status, 401);
    const ok = await fetch(`${base}/mcp`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer test-token-not-a-secret" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "create_note", arguments: { title: "HTTP", body: "mock" } } }),
    });
    const okJson = await ok.json();
    assert.equal(okJson.result.structuredContent.created.title, "HTTP");
    console.log("http: OK (/health, /.well-known/zoolink.json, 401 without token, tools/call with token + write scope)");
  } finally {
    server.close();
  }
}

await stdioTests();
await httpTests();
console.log("ALL SMOKE TESTS PASSED");
