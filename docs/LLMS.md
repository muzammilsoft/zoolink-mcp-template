# LLMS.md — Guidance for AI agents working on this template

This file tells an LLM/agent how to safely extend the ZooLink MCP Template.
See also `../llms.txt` (short index) and `../README.md` (Arabic/English).

## Architecture in one paragraph
One file, `src/server.mjs`, zero dependencies. `handleRpc(msg)` is the pure
JSON-RPC 2.0 dispatcher (initialize, ping, tools/list, tools/call,
resources/list, resources/read, prompts/list, prompts/get). Two transports
call it: stdio (newline-delimited JSON) and HTTP (`POST /mcp`, plus
`GET /health` and `GET /.well-known/zoolink.json`). Auth and permissions are
environment-driven: `ZOOLINK_TOKEN` (Bearer, HTTP only, constant-time
compare) and `ZOOLINK_SCOPES` (comma-separated grants, default `read`).

## Adding a tool (the only change most connectors need)
Append an object to the `TOOLS` array:

```js
{
  name: "my_tool",                       // snake_case, unique
  description: "English. / عربي. (scope: read)",
  scope: "read",                          // "read" or "write"
  inputSchema: { type: "object", properties: { /* JSON Schema */ }, required: [] },
  run: async ({ /* args */ }) => { /* validate, then return a JSON-able object */ },
}
```

Rules:
- Mutating tools MUST use `scope: "write"`; read tools stay `"read"`.
- Validate every argument; throw `new Error("clear message")` on bad input —
  the dispatcher turns it into an `isError` tool result.
- Return plain JSON-able data; it is sent as both text and `structuredContent`.
- No `eval`, no shelling out with user input, cap sizes/lengths.
- Secrets come from `process.env` only. Never write a real token/key into
  code, docs, tests, or commits. `.env.example` holds placeholders only.
- Update `zoolink.json`, the README tool tables, and `llms.txt` to match.
- Extend `test/smoke.mjs` with a call to the new tool and run `npm test`.

## Testing
`npm test` spawns the real server over stdio, sends JSON-RPC requests
(initialize, tools/list, tools/call incl. scope denial), then starts the HTTP
transport on an ephemeral port and checks `/health`, the manifest, 401
without a token, and a successful authorized call. All localhost, no network.

## Registering with Zool-AI / ZooLink
Deploy the HTTP transport behind HTTPS, set `ZOOLINK_TOKEN` and the minimal
`ZOOLINK_SCOPES`, then register `https://your-host/mcp` with the same Bearer
token in Zool-AI. The manifest at `/.well-known/zoolink.json` describes the
connector (bilingual name/description, auth type, scopes, tool list).

## Do not
- Do not add heavy dependencies; the template's value is zero-install Node.
- Do not widen default scopes beyond `read`.
- Do not log tokens or full request bodies in production.
