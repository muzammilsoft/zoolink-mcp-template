#!/usr/bin/env node
/**
 * ZooLink MCP Template — zero-dependency MCP server for Zool-AI.
 * Transports: stdio (default) and HTTP (--http [port], POST /mcp).
 * Protocol: JSON-RPC 2.0, MCP initialize / tools/list / tools/call /
 *           resources/list / resources/read / prompts/list / prompts/get / ping.
 * Auth (HTTP): optional Bearer token via env ZOOLINK_TOKEN.
 * Permissions: env ZOOLINK_SCOPES="read,write" (default "read").
 *              Each tool declares a required scope; calls without it are refused.
 * No secrets are stored in this repo. Never commit a real token.
 */
import http from "node:http";
import readline from "node:readline";
import { timingSafeEqual } from "node:crypto";

export const SERVER_INFO = { name: "zoolink-mcp-template", version: "1.0.0" };
const PROTOCOL_VERSION = "2024-11-05";

const scopes = new Set(
  (process.env.ZOOLINK_SCOPES || "read").split(",").map((s) => s.trim()).filter(Boolean)
);

// ---- Example in-memory data (replace with your real backend) ----
const notes = [
  { id: "note-1", title: "Welcome to ZooLink", body: "Replace these mock notes with your service data." },
  { id: "note-2", title: "مرحباً بك في ZooLink", body: "استبدل هذه الملاحظات التجريبية ببيانات خدمتك الحقيقية." },
];

export const TOOLS = [
  {
    name: "echo",
    description: "Echo back a message. / يعيد الرسالة كما هي. (scope: read)",
    scope: "read",
    inputSchema: {
      type: "object",
      properties: { message: { type: "string", description: "Text to echo" } },
      required: ["message"],
    },
    run: ({ message }) => ({ echo: String(message) }),
  },
  {
    name: "get_time",
    description: "Current time in a timezone (default Africa/Khartoum). / الوقت الحالي. (scope: read)",
    scope: "read",
    inputSchema: {
      type: "object",
      properties: { timezone: { type: "string", default: "Africa/Khartoum" } },
    },
    run: ({ timezone = "Africa/Khartoum" } = {}) => {
      const now = new Date();
      let local;
      try {
        local = new Intl.DateTimeFormat("en-GB", { timeZone: timezone, dateStyle: "full", timeStyle: "long" }).format(now);
      } catch {
        throw new Error(`Unknown timezone: ${timezone}`);
      }
      return { timezone, iso: now.toISOString(), local };
    },
  },
  {
    name: "calculator",
    description: "Safe arithmetic: add/subtract/multiply/divide two numbers. / حاسبة آمنة. (scope: read)",
    scope: "read",
    inputSchema: {
      type: "object",
      properties: {
        operation: { type: "string", enum: ["add", "subtract", "multiply", "divide"] },
        a: { type: "number" },
        b: { type: "number" },
      },
      required: ["operation", "a", "b"],
    },
    run: ({ operation, a, b }) => {
      if (typeof a !== "number" || typeof b !== "number" || !Number.isFinite(a) || !Number.isFinite(b)) {
        throw new Error("a and b must be finite numbers");
      }
      const ops = { add: a + b, subtract: a - b, multiply: a * b, divide: b === 0 ? null : a / b };
      if (!(operation in ops)) throw new Error(`Unknown operation: ${operation}`);
      if (ops[operation] === null) throw new Error("Division by zero");
      return { operation, a, b, result: ops[operation] };
    },
  },
  {
    name: "search_notes",
    description: "Search example notes by keyword. / بحث في ملاحظات مثال. (scope: read)",
    scope: "read",
    inputSchema: {
      type: "object",
      properties: { query: { type: "string" } },
      required: ["query"],
    },
    run: ({ query }) => {
      const q = String(query).toLowerCase();
      return { results: notes.filter((n) => (n.title + " " + n.body).toLowerCase().includes(q)) };
    },
  },
  {
    name: "create_note",
    description: "Create an example note (in-memory only). Requires scope: write. / إنشاء ملاحظة مثال. (scope: write)",
    scope: "write",
    inputSchema: {
      type: "object",
      properties: { title: { type: "string" }, body: { type: "string" } },
      required: ["title", "body"],
    },
    run: ({ title, body }) => {
      const note = { id: `note-${notes.length + 1}`, title: String(title).slice(0, 200), body: String(body).slice(0, 5000) };
      notes.push(note);
      return { created: note, note: "In-memory mock only; wire this to your real storage." };
    },
  },
];

const RESOURCES = [
  {
    uri: "zoolink://about",
    name: "About this connector",
    description: "Connector description, auth and permissions summary.",
    mimeType: "text/plain",
    read: () =>
      "ZooLink MCP Template for Zool-AI. Auth: Bearer token (env ZOOLINK_TOKEN) on HTTP. " +
      `Permissions/scopes granted to this process: ${[...scopes].join(", ") || "(none)"}. ` +
      "Tools: " + TOOLS.map((t) => `${t.name} [${t.scope}]`).join(", "),
  },
];

const PROMPTS = [
  {
    name: "summarize_notes",
    description: "Prompt template: summarize the example notes. / تلخيص الملاحظات.",
    arguments: [{ name: "language", description: "ar or en", required: false }],
    get: ({ language = "ar" } = {}) => ({
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text: language === "en"
              ? "Use search_notes, then summarize the notes briefly."
              : "استخدم أداة search_notes ثم لخّص الملاحظات باختصار بالعربية.",
          },
        },
      ],
    }),
  },
];

function toolView(t) {
  return { name: t.name, description: t.description, inputSchema: t.inputSchema };
}

export async function handleRpc(msg) {
  const { id, method, params = {} } = msg || {};
  const reply = (result) => ({ jsonrpc: "2.0", id, result });
  const fail = (code, message) => ({ jsonrpc: "2.0", id, error: { code, message } });
  if (!method) return fail(-32600, "Invalid Request: missing method");
  try {
    switch (method) {
      case "initialize":
        return reply({
          protocolVersion: params.protocolVersion || PROTOCOL_VERSION,
          capabilities: { tools: {}, resources: {}, prompts: {} },
          serverInfo: SERVER_INFO,
        });
      case "notifications/initialized":
      case "notifications/cancelled":
        return null; // notification: no reply
      case "ping":
        return reply({});
      case "tools/list":
        return reply({ tools: TOOLS.map(toolView) });
      case "tools/call": {
        const tool = TOOLS.find((t) => t.name === params.name);
        if (!tool) return fail(-32602, `Unknown tool: ${params.name}`);
        if (!scopes.has(tool.scope)) {
          return reply({
            content: [{ type: "text", text: `Permission denied: tool "${tool.name}" requires scope "${tool.scope}". Granted: ${[...scopes].join(", ") || "(none)"}. Set ZOOLINK_SCOPES to grant it.` }],
            isError: true,
          });
        }
        try {
          const out = await tool.run(params.arguments || {});
          return reply({ content: [{ type: "text", text: JSON.stringify(out, null, 2) }], structuredContent: out });
        } catch (e) {
          return reply({ content: [{ type: "text", text: `Error: ${e.message}` }], isError: true });
        }
      }
      case "resources/list":
        return reply({ resources: RESOURCES.map(({ read, ...r }) => r) });
      case "resources/read": {
        const r = RESOURCES.find((x) => x.uri === params.uri);
        if (!r) return fail(-32602, `Unknown resource: ${params.uri}`);
        return reply({ contents: [{ uri: r.uri, mimeType: r.mimeType, text: r.read() }] });
      }
      case "prompts/list":
        return reply({ prompts: PROMPTS.map(({ get, ...p }) => p) });
      case "prompts/get": {
        const p = PROMPTS.find((x) => x.name === params.name);
        if (!p) return fail(-32602, `Unknown prompt: ${params.name}`);
        return reply(p.get(params.arguments || {}));
      }
      default:
        return fail(-32601, `Method not found: ${method}`);
    }
  } catch (e) {
    return fail(-32603, `Internal error: ${e.message}`);
  }
}

function authorized(req) {
  const token = process.env.ZOOLINK_TOKEN;
  if (!token) return true; // no token configured: local/dev only (see README)
  const header = req.headers.authorization || "";
  const given = header.startsWith("Bearer ") ? header.slice(7) : "";
  const a = Buffer.from(given), b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function startHttp(port = 8787) {
  const server = http.createServer(async (req, res) => {
    const send = (code, obj) => {
      res.writeHead(code, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify(obj));
    };
    const url = new URL(req.url, "http://localhost");
    if (req.method === "GET" && url.pathname === "/health") {
      return send(200, { ok: true, ...SERVER_INFO, scopes: [...scopes] });
    }
    if (req.method === "GET" && url.pathname === "/.well-known/zoolink.json") {
      return send(200, manifest());
    }
    if (req.method === "POST" && url.pathname === "/mcp") {
      if (!authorized(req)) return send(401, { jsonrpc: "2.0", id: null, error: { code: -32001, message: "Unauthorized: Bearer token required" } });
      let body = "";
      req.on("data", (c) => { body += c; if (body.length > 1_000_000) req.destroy(); });
      req.on("end", async () => {
        let msg;
        try { msg = JSON.parse(body); } catch { return send(400, { jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }); }
        const out = await handleRpc(msg);
        if (out === null) { res.writeHead(204); return res.end(); }
        send(200, out);
      });
      return;
    }
    send(404, { error: "Not found. Use GET /health, GET /.well-known/zoolink.json, POST /mcp" });
  });
  return new Promise((resolve) => server.listen(port, () => resolve(server)));
}

export function manifest() {
  return {
    name: SERVER_INFO.name,
    displayName: { en: "ZooLink MCP Template", ar: "قالب موصل ZooLink" },
    description: {
      en: "Zero-dependency MCP connector template compatible with Zool-AI. Example tools, Bearer auth, scope permissions.",
      ar: "قالب موصل MCP بلا تبعيات متوافق مع Zool-AI. أدوات مثال، مصادقة Bearer، أذونات بنطاقات.",
    },
    version: SERVER_INFO.version,
    protocol: "mcp",
    protocolVersion: PROTOCOL_VERSION,
    transports: ["stdio", "http"],
    http: { endpoint: "/mcp", health: "/health", manifest: "/.well-known/zoolink.json" },
    auth: { type: "bearer", env: "ZOOLINK_TOKEN", requiredInProduction: true },
    permissions: {
      scopes: ["read", "write"],
      env: "ZOOLINK_SCOPES",
      default: "read",
      note: "Grant write only if the connector must create/modify data.",
    },
    tools: TOOLS.map((t) => ({ name: t.name, scope: t.scope, description: t.description })),
  };
}

function startStdio() {
  const rl = readline.createInterface({ input: process.stdin });
  rl.on("line", async (line) => {
    if (!line.trim()) return;
    let msg;
    try { msg = JSON.parse(line); } catch {
      process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }) + "\n");
      return;
    }
    const out = await handleRpc(msg);
    if (out !== null) process.stdout.write(JSON.stringify(out) + "\n");
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  if (args.includes("--manifest")) {
    console.log(JSON.stringify(manifest(), null, 2));
  } else if (args.includes("--http")) {
    const idx = args.indexOf("--http");
    const port = Number(args[idx + 1]) || Number(process.env.PORT) || 8787;
    if (!process.env.ZOOLINK_TOKEN) console.error("WARNING: ZOOLINK_TOKEN not set — HTTP endpoint is unauthenticated (local dev only).");
    startHttp(port).then(() => console.error(`zoolink-mcp-template HTTP on http://localhost:${port}/mcp (scopes: ${[...scopes].join(",")})`));
  } else {
    startStdio();
  }
}
