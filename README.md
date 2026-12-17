# WhatsApp MCP Server

A remote **Model Context Protocol** server for WhatsApp, built on Next.js (App Router) and the official MCP TypeScript SDK. It speaks **Streamable HTTP**, exposes six real tools and one resource over a single endpoint, verifies Meta's webhook signatures, and ships a playground where you can watch a JSON-RPC `tools/call` leave the browser and update a WhatsApp inbox.

No SDK on the client, no local process, no paid infrastructure: `npm install && npm run dev`.

![The playground: a live WhatsApp thread next to the MCP inspector](docs/desktop.webp)

```
POST /mcp              MCP endpoint (Streamable HTTP, JSON-RPC 2.0)  →  alias of /api/mcp
GET  /api/webhook      Meta subscription handshake (hub.challenge)
POST /api/webhook      Signed inbound messages + delivery receipts
GET  /api/status       Deployment mode, tool inventory, live stats
GET  /api/conversations  Read model for the playground chat panel
POST /api/demo/reset   Re-seed the sandbox inbox
```

## Screens

| Inspector | Phone |
| --- | --- |
| ![MCP inspector after a tools/call](docs/inspector.webp) | ![Playground on a 390px phone](docs/mobile.webp) |

| Docs tab | Connect a client |
| --- | --- |
| ![Docs tab: architecture, tool reference, quickstart](docs/docs.webp) | ![mcp.json for Claude/Cursor, CLI for Claude Code and Codex](docs/connect.webp) |

## Why this exists

Most "MCP server" repos are a `stdio` script a model can reach only on your own laptop. This one is the shape a team actually deploys: an HTTP endpoint with auth, a webhook that keeps state in sync with Meta, and a UI that proves the protocol works without asking a reviewer to install anything.

Every number, timestamp and unread badge you see in the playground is served by the same store the MCP tools read. The chat panel's composer is an MCP client: pressing send issues a real `tools/call` to `/mcp`.

## Tools

| Tool | Annotations | What it does |
| --- | --- | --- |
| `list_conversations` | read-only | Recent threads, newest first, with unread counts, tags and last-message preview. `limit`, `unread_only`. |
| `get_messages` | read-only | Message history for one E.164 number, with direction, timestamps, delivery status and template metadata. |
| `search_messages` | read-only | Full-text search across message bodies, plus contact-name lookup. Optional conversation scope. |
| `send_text_message` | writes, open-world | Sends a text message. Live mode → Meta Graph API v21.0; sandbox → the in-memory inbox. |
| `send_template_message` | writes, open-world | Sends an approved WhatsApp Business template with header/body/button variables. |
| `mark_as_read` | writes, idempotent | Marks an inbound message read (clears the unread badge, flips the sender's ticks to the read state). |

Plus the resource **`whatsapp://conversations`** — a JSON summary of every active thread.

Schemas are Zod objects; each tool declares MCP `annotations` (`readOnlyHint`, `destructiveHint`, `idempotentHint`, `openWorldHint`) and a description written for a model to read. The playground's tool picker is generated from the same catalog, so the UI cannot drift from the server.

## Architecture

```
   MCP client (Claude · Cursor · Codex)
                  │  JSON-RPC 2.0 over HTTPS
                  ▼
        POST /mcp  ──►  McpServer + WebStandardStreamableHTTPServerTransport
                  │        │
                  │        ▼
                  │   ConversationStore  ◄──────────┐
                  │        ▲                        │
                  │        │ ingest                 │ status receipts
                  ▼        │                        │
   WhatsApp user ──► Meta Cloud API ──► POST /api/webhook (HMAC-SHA256)
                  │
                  └── live sends ──► Graph API v21.0 /messages
```

- **Stateless transport.** `sessionIdGenerator: undefined` with `enableJsonResponse: true`. A fresh `McpServer` + transport per request, so any serverless instance can answer any call. No sticky sessions to configure on Vercel.
- **One store, two writers.** The MCP tools and the webhook handler mutate the same `ConversationStore`, which lives on `globalThis` so every route handler in the process shares it. Swapping it for Postgres/Redis is a three-method change (`listSummaries`, `getMessages`, `addOutbound`/`ingestInbound`); the tools never touch the map directly.
- **Honest demo mode.** Without credentials, sends never leave the server and the response says `"mode": "sandbox"`, `"delivered": false`. The reset endpoint refuses to run in live mode so a real inbox cannot be wiped from a browser.
- **Webhook correctness.** Raw body is read before parsing, `X-Hub-Signature-256` is compared with `timingSafeEqual`, and `statuses[]` events update outbound delivery ticks, not just inbound messages.

## Quickstart

```bash
npm install
npm run dev          # http://localhost:3000
```

Nothing is required to explore: the server starts in **demo sandbox mode** with six seeded threads.

```bash
# 1. does it speak MCP?
curl -s localhost:3000/mcp \
  -H 'Content-Type: application/json' \
  -H 'Accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'

# 2. read the inbox
curl -s localhost:3000/mcp \
  -H 'Content-Type: application/json' \
  -H 'Accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":2,"method":"tools/call",
       "params":{"name":"list_conversations","arguments":{"unread_only":true}}}'

# 3. simulate an inbound WhatsApp message
curl -s "localhost:3000/api/webhook?hub.mode=subscribe&hub.verify_token=whatsapp-mcp-demo&hub.challenge=42"
```

## Connect your assistant

The endpoint is `${origin}/mcp`. Any Streamable HTTP MCP client works.

**Claude Desktop / Cursor** (`mcp.json`):

```json
{
  "mcpServers": {
    "whatsapp": {
      "type": "http",
      "url": "https://your-app.vercel.app/mcp"
    }
  }
}
```

**Claude Code**

```bash
claude mcp add --transport http whatsapp https://your-app.vercel.app/mcp
```

**Codex**

```bash
codex mcp add whatsapp --url https://your-app.vercel.app/mcp
```

If `MCP_AUTH_TOKEN` is set, add `"headers": { "Authorization": "Bearer <token>" }` (or the `--header` / `--bearer-token-env-var` flag).

Then ask: *"What WhatsApp messages came in today?"*, *"Reply to Amara that the revised logo is on its way."*, *"Search my WhatsApp for the invoice thread."*

## Going live with the WhatsApp Cloud API

1. **Create a Meta app** at [developers.facebook.com](https://developers.facebook.com) → *Business* type → add the **WhatsApp** product.
2. **API Setup** gives you a test number, a **Phone number ID** and a temporary access token. For production, create a system user with `whatsapp_business_messaging` and generate a permanent token.
3. **Set the env vars** (see below) and restart. The header badge turns from *Demo sandbox* to *Live · Meta Cloud API*, and `send_text_message` now reaches real phones.
4. **Configure the webhook**: App Dashboard → WhatsApp → Configuration → Callback URL `https://your-app.vercel.app/api/webhook`, Verify token = your `WHATSAPP_VERIFY_TOKEN`, then subscribe to the **messages** field.
5. **Templates** used by `send_template_message` must be approved in WhatsApp Manager first; pass the template name exactly as approved.

```bash
cp .env.example .env.local
```

| Variable | Needed | Purpose |
| --- | --- | --- |
| `WHATSAPP_ACCESS_TOKEN` | live mode | System-user token with `whatsapp_business_messaging`. |
| `WHATSAPP_PHONE_NUMBER_ID` | live mode | Used in `/v21.0/{id}/messages`. |
| `WHATSAPP_APP_SECRET` | strongly recommended | Verifies `X-Hub-Signature-256` on inbound webhooks. |
| `WHATSAPP_VERIFY_TOKEN` | optional | Echoed during the `hub.challenge` handshake (default `whatsapp-mcp-demo`). |
| `MCP_AUTH_TOKEN` | optional | When set, `/mcp` requires `Authorization: Bearer <token>`. |
| `WHATSAPP_DISPLAY_NAME` | optional | Business name shown in the playground. |
| `WHATSAPP_GRAPH_BASE_URL` | optional | Point at a mock Graph server in tests. |

## Deploy to Vercel

```bash
npx vercel deploy --prod
npx vercel env add WHATSAPP_ACCESS_TOKEN
npx vercel env add WHATSAPP_PHONE_NUMBER_ID
npx vercel env add WHATSAPP_APP_SECRET
```

Runs on the free Hobby plan: the MCP route is stateless, there is no build-time secret, and the whole app is one Next.js project. The in-memory store resets on cold start — that is fine for a portfolio demo and a one-file swap when you need durable history.

## Tests

```bash
npm run typecheck      # tsc --noEmit
npm run build          # production build
npm run start          # serves on :3000
npm run test:mcp       # 53 API assertions over real HTTP
```

`scripts/test-mcp.mjs` covers the MCP handshake, `tools/list`, all six tools (including validation and error paths), the resource, the webhook handshake, signed/unsigned ingestion, delivery receipts and malformed payloads. Run it against a server started with `MCP_AUTH_TOKEN`/`WHATSAPP_APP_SECRET` and `EXPECT_AUTH=1` / `EXPECT_SIGNATURE=<secret>` to assert the auth and signature paths.

`scripts/verify-ui.py` drives headless Chromium at 1280×800 and 390×844: it executes a tool call, flips Wire/Payload, sends a simulated webhook, sends a message through the composer, asserts zero console/page errors and zero horizontal overflow, and writes screenshots to `downloads/`.

## Project layout

```
src/
  app/
    page.tsx                     playground (server component shell)
    api/mcp/route.ts             MCP Streamable HTTP endpoint
    api/webhook/route.ts         Meta webhook: handshake, signature, ingestion
    api/status/route.ts          mode + inventory + stats
    api/conversations/route.ts   read model for the chat panel
    api/demo/reset/route.ts      sandbox re-seed (blocked in live mode)
  lib/
    mcp/catalog.ts               single source of truth: schemas, descriptions, examples
    mcp/server.ts                tool + resource registration
    store.ts                     ConversationStore (in-memory, swappable)
    whatsapp/graph.ts            Cloud API client (text + template)
    whatsapp/webhook.ts          payload parsing + HMAC verification
    sandbox/seed.ts              seeded demo inbox
  components/                    Playground, ChatSimulator, McpInspector, ConnectPanel, DocsPanel
scripts/                         test-mcp.mjs, verify-ui.py
```

## Production notes

- **24-hour window.** WhatsApp only allows free-form text within 24h of the customer's last message; outside it, use `send_template_message`.
- **Idempotency.** Meta retries webhooks for up to seven days. Inbound messages are de-duplicated by `wamid`, and the endpoint always returns `200` for a valid payload.
- **Rate limits.** The Cloud API tiers by business portfolio; a `429` from Graph surfaces as a tool error with Meta's message intact.
- **Secrets.** All Graph calls are server-side; nothing sensitive reaches the browser. Bearer auth on `/mcp` is a constant-time comparison.
- **HTTP, not `stdio`.** Remote MCP is the deployable shape: one URL, many clients, no per-machine install.

## License

MIT.
