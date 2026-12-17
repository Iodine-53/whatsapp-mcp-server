#!/usr/bin/env node
/**
 * End-to-end API tests for the WhatsApp MCP server.
 *
 * Runs against a real production server (`npm run start`) over HTTP:
 *   - MCP Streamable HTTP: initialize → tools/list → tools/call (all six tools)
 *   - MCP resource: resources/list → resources/read whatsapp://conversations
 *   - Meta webhook: GET handshake, POST ingestion, delivery-status updates
 *   - Auth and signature rejection (only when the server is started with
 *     MCP_AUTH_TOKEN / WHATSAPP_APP_SECRET set)
 *
 * Usage: node scripts/test-mcp.mjs [baseUrl]
 */

import { createHmac } from "node:crypto";

const BASE = process.argv[2] ?? process.env.TEST_BASE_URL ?? "http://127.0.0.1:3000";

const AUTH_TOKEN = process.env.EXPECT_AUTH === "1" ? process.env.EXPECT_AUTH_TOKEN : undefined;
const APP_SECRET = process.env.EXPECT_SIGNATURE;

let passed = 0;
const failures = [];

function check(name, condition, detail) {
  if (condition) {
    passed += 1;
    console.log(`  \x1b[32m✓\x1b[0m ${name}`);
  } else {
    failures.push({ name, detail });
    console.log(`  \x1b[31m✗\x1b[0m ${name}${detail ? `\n      ${JSON.stringify(detail).slice(0, 500)}` : ""}`);
  }
}

function section(title) {
  console.log(`\n\x1b[1m${title}\x1b[0m`);
}

async function rpc(body, { url = "/mcp", headers = {}, auth = true } = {}) {
  const response = await fetch(`${BASE}${url}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      ...(auth && AUTH_TOKEN ? { Authorization: `Bearer ${AUTH_TOKEN}` } : {}),
      ...headers,
    },
    body: JSON.stringify(body),
  });
  const text = await response.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* keep raw text for assertion detail */
  }
  return { status: response.status, json, text, headers: response.headers };
}

/** POST a webhook payload, signed with the app secret when the server expects it. */
async function postWebhook(body, { sign = true } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (sign && APP_SECRET) {
    headers["X-Hub-Signature-256"] = `sha256=${createHmac("sha256", APP_SECRET).update(body).digest("hex")}`;
  }
  return fetch(`${BASE}/api/webhook`, { method: "POST", headers, body });
}

let nextId = 1;
const rpcId = () => nextId++;

function textOf(result) {
  return result?.content?.[0]?.text ?? "";
}

async function main() {
  console.log(`WhatsApp MCP server test suite → ${BASE}`);

  // ---------------------------------------------------------------- status
  section("Service discovery");
  {
    const response = await fetch(`${BASE}/api/status`);
    const status = await response.json();
    check("GET /api/status returns 200", response.status === 200, response.status);
    check("status reports a mode", ["sandbox", "live"].includes(status.mode), status.mode);
    check("status lists 6 tools", status.tools?.length === 6, status.tools?.map((tool) => tool.name));
    check(
      "status lists the conversations resource",
      status.resources?.[0]?.uri === "whatsapp://conversations",
      status.resources,
    );
    check("authRequired is a boolean", typeof status.authRequired === "boolean", status.authRequired);
  }

  // ------------------------------------------------------------------- MCP
  section("MCP Streamable HTTP — /mcp (rewrite alias)");
  {
    const init = await rpc({
      jsonrpc: "2.0",
      id: rpcId(),
      method: "initialize",
      params: {
        protocolVersion: "2025-06-18",
        capabilities: {},
        clientInfo: { name: "whatsapp-mcp-test", version: "1.0.0" },
      },
    });
    check("initialize returns 200", init.status === 200, init.status);
    check("initialize negotiates a protocol version", Boolean(init.json?.result?.protocolVersion), init.json);
    check("server identifies itself", init.json?.result?.serverInfo?.name === "whatsapp-mcp-server", init.json?.result?.serverInfo);
    check("server advertises the tools capability", Boolean(init.json?.result?.capabilities?.tools), init.json?.result?.capabilities);
    check("server advertises the resources capability", Boolean(init.json?.result?.capabilities?.resources), init.json?.result?.capabilities);
  }

  {
    const list = await rpc({ jsonrpc: "2.0", id: rpcId(), method: "tools/list" });
    const tools = list.json?.result?.tools ?? [];
    const names = tools.map((tool) => tool.name).sort();
    check("tools/list returns 200", list.status === 200, list.status);
    check(
      "tools/list exposes all six tools",
      ["get_messages", "list_conversations", "mark_as_read", "search_messages", "send_template_message", "send_text_message"].every(
        (name) => names.includes(name),
      ),
      names,
    );
    const listTool = tools.find((tool) => tool.name === "list_conversations");
    check("tools carry descriptions", Boolean(listTool?.description), listTool?.description);
    check("tools carry inputSchema", listTool?.inputSchema?.type === "object", listTool?.inputSchema);
    check("tools carry annotations", listTool?.annotations?.readOnlyHint === true, listTool?.annotations);
  }

  let firstConversation;
  let unreadBefore = 0;
  {
    const call = await rpc({
      jsonrpc: "2.0",
      id: rpcId(),
      method: "tools/call",
      params: { name: "list_conversations", arguments: { limit: 10 } },
    });
    const payload = JSON.parse(textOf(call.json?.result) || "{}");
    check("list_conversations returns 200", call.status === 200, call.status);
    check("list_conversations is not an error", call.json?.result?.isError !== true, call.json?.result);
    check("list_conversations returns conversations", Array.isArray(payload.conversations) && payload.conversations.length >= 5, payload.count);
    check("conversations include unread counts", payload.conversations?.every((item) => typeof item.unread === "number"), payload.conversations?.[0]);
    check("conversations include a last-message preview", Boolean(payload.conversations?.[0]?.lastMessage?.preview), payload.conversations?.[0]?.lastMessage);
    firstConversation = payload.conversations?.[0];
    unreadBefore = payload.unread_total ?? 0;
  }

  {
    const call = await rpc({
      jsonrpc: "2.0",
      id: rpcId(),
      method: "tools/call",
      params: { name: "list_conversations", arguments: { unread_only: true } },
    });
    const payload = JSON.parse(textOf(call.json?.result) || "{}");
    check("unread_only filter works", payload.conversations?.every((item) => item.unread > 0), payload.conversations?.map((item) => item.unread));
  }

  {
    const call = await rpc({
      jsonrpc: "2.0",
      id: rpcId(),
      method: "tools/call",
      params: { name: "get_messages", arguments: { phone: firstConversation.phone, limit: 5 } },
    });
    const payload = JSON.parse(textOf(call.json?.result) || "{}");
    check("get_messages returns 200", call.status === 200, call.status);
    check("get_messages returns messages for the thread", payload.messages?.length > 0, payload.count);
    check("messages expose direction and status", Boolean(payload.messages?.[0]?.direction && payload.messages?.[0]?.status), payload.messages?.[0]);
  }

  {
    const call = await rpc({
      jsonrpc: "2.0",
      id: rpcId(),
      method: "tools/call",
      params: { name: "get_messages", arguments: { phone: "+15550000000" } },
    });
    check("get_messages reports unknown conversations as a tool error", call.json?.result?.isError === true, call.json?.result);
  }

  const sentText = `Test message ${new Date().toISOString()}`;
  let sentId = null;
  {
    const call = await rpc({
      jsonrpc: "2.0",
      id: rpcId(),
      method: "tools/call",
      params: { name: "send_text_message", arguments: { to: firstConversation.phone, text: sentText } },
    });
    const payload = JSON.parse(textOf(call.json?.result) || "{}");
    check("send_text_message returns 200", call.status === 200, call.status);
    check("send_text_message is not an error", call.json?.result?.isError !== true, call.json?.result);
    check("sandbox send reports mode=sandbox", payload.mode === "sandbox", payload.mode);
    check("send returns a message id", Boolean(payload.message_id), payload.message_id);
    sentId = payload.message_id;
  }

  {
    const call = await rpc({
      jsonrpc: "2.0",
      id: rpcId(),
      method: "tools/call",
      params: { name: "get_messages", arguments: { phone: firstConversation.phone, limit: 3 } },
    });
    const payload = JSON.parse(textOf(call.json?.result) || "{}");
    const last = payload.messages?.[payload.messages.length - 1];
    check("sent message is appended to the thread", last?.text === sentText, last?.text);
    check("outbound message starts as 'sent'", last?.status === "sent", last?.status);
  }

  {
    const call = await rpc({
      jsonrpc: "2.0",
      id: rpcId(),
      method: "tools/call",
      params: { name: "search_messages", arguments: { query: "invoice", limit: 5 } },
    });
    const payload = JSON.parse(textOf(call.json?.result) || "{}");
    check("search_messages finds matches", payload.count > 0, payload);
    check("search results carry message ids", Boolean(payload.results?.[0]?.message_id), payload.results?.[0]);
  }

  {
    const call = await rpc({
      jsonrpc: "2.0",
      id: rpcId(),
      method: "tools/call",
      params: { name: "send_template_message", arguments: { to: "+2347015550121", template_name: "payment_received", language_code: "en_US" } },
    });
    const payload = JSON.parse(textOf(call.json?.result) || "{}");
    check("send_template_message returns 200", call.status === 200, call.status);
    check("template send is recorded", payload.template === "payment_received", payload);
  }

  {
    const call = await rpc({
      jsonrpc: "2.0",
      id: rpcId(),
      method: "tools/call",
      params: { name: "mark_as_read", arguments: { message_id: "wamid.does-not-exist" } },
    });
    check("mark_as_read rejects unknown ids", call.json?.result?.isError === true, call.json?.result);
  }

  {
    const call = await rpc({
      jsonrpc: "2.0",
      id: rpcId(),
      method: "tools/call",
      params: { name: "send_text_message", arguments: { to: "+2348035550142" } },
    });
    check("tool argument validation rejects missing text", Boolean(call.json?.error) || call.json?.result?.isError === true, call.json);
  }

  {
    const call = await rpc({ jsonrpc: "2.0", id: rpcId(), method: "tools/call", params: { name: "no_such_tool", arguments: {} } });
    // The SDK surfaces an unknown tool as a JSON-RPC -32602 tool error result.
    check("unknown tool is rejected", call.json?.result?.isError === true || Boolean(call.json?.error), call.json);
    check("unknown tool names the failure", /not found/i.test(call.json?.result?.content?.[0]?.text ?? ""), call.json?.result?.content?.[0]?.text);
  }

  // ------------------------------------------------------------- resources
  section("MCP resources");
  {
    const list = await rpc({ jsonrpc: "2.0", id: rpcId(), method: "resources/list" });
    check("resources/list returns the conversations resource", list.json?.result?.resources?.[0]?.uri === "whatsapp://conversations", list.json?.result);

    const read = await rpc({
      jsonrpc: "2.0",
      id: rpcId(),
      method: "resources/read",
      params: { uri: "whatsapp://conversations" },
    });
    const content = read.json?.result?.contents?.[0];
    let parsed = null;
    try {
      parsed = JSON.parse(content?.text ?? "{}");
    } catch {
      /* asserted below */
    }
    check("resources/read returns JSON contents", content?.mimeType === "application/json" && Boolean(parsed), content?.mimeType);
    check("resource payload lists conversations", Array.isArray(parsed?.conversations) && parsed.conversations.length > 0, parsed?.count);
  }

  // --------------------------------------------------------------- webhook
  section("Meta webhook");
  {
    const ok = await fetch(`${BASE}/api/webhook?hub.mode=subscribe&hub.verify_token=whatsapp-mcp-demo&hub.challenge=challenge-123`);
    const body = await ok.text();
    check("GET verification echoes hub.challenge", ok.status === 200 && body === "challenge-123", { status: ok.status, body });

    const denied = await fetch(`${BASE}/api/webhook?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=challenge-123`);
    check("GET verification rejects a wrong token", denied.status === 403, denied.status);
  }

  const inboundId = `wamid.test.${Date.now()}`;
  const inboundText = `Inbound webhook test ${Date.now()}`;
  {
    const response = await postWebhook(
      JSON.stringify({
        object: "whatsapp_business_account",
        entry: [
          {
            id: "waba-test",
            changes: [
              {
                field: "messages",
                value: {
                  messaging_product: "whatsapp",
                  metadata: { display_phone_number: "2348025550100", phone_number_id: "phone-test" },
                  contacts: [{ profile: { name: "Webhook Tester" }, wa_id: "2348035550142" }],
                  messages: [
                    {
                      from: "2348035550142",
                      id: inboundId,
                      timestamp: String(Math.floor(Date.now() / 1000)),
                      type: "text",
                      text: { body: inboundText },
                    },
                  ],
                },
              },
            ],
          },
        ],
      }),
    );
    check("POST /api/webhook acknowledges with 200", response.status === 200, response.status);
    check("webhook body is EVENT_RECEIVED", (await response.text()) === "EVENT_RECEIVED");
  }

  {
    const call = await rpc({
      jsonrpc: "2.0",
      id: rpcId(),
      method: "tools/call",
      params: { name: "get_messages", arguments: { phone: "+2348035550142", limit: 3 } },
    });
    const payload = JSON.parse(textOf(call.json?.result) || "{}");
    const ingested = payload.messages?.find((message) => message.id === inboundId);
    check("webhook message lands in the MCP inbox", ingested?.text === inboundText, ingested);
    check("webhook message is inbound and unread", ingested?.direction === "inbound" && ingested?.status === "received", ingested);
  }

  {
    const call = await rpc({
      jsonrpc: "2.0",
      id: rpcId(),
      method: "tools/call",
      params: { name: "mark_as_read", arguments: { message_id: inboundId } },
    });
    const payload = JSON.parse(textOf(call.json?.result) || "{}");
    check("mark_as_read clears the unread message", payload.status === "read", payload);
    check("mark_as_read reports remaining unread", typeof payload.unread_remaining === "number", payload);
  }

  {
    // Meta delivers status callbacks for our outbound messages.
    const response = await postWebhook(
      JSON.stringify({
        object: "whatsapp_business_account",
        entry: [
          {
            id: "waba-test",
            changes: [
              {
                field: "messages",
                value: {
                  messaging_product: "whatsapp",
                  metadata: { display_phone_number: "2348025550100", phone_number_id: "phone-test" },
                  statuses: [{ id: sentId, status: "delivered", timestamp: String(Math.floor(Date.now() / 1000)), recipient_id: "2348035550142" }],
                },
              },
            ],
          },
        ],
      }),
    );
    check("status webhook accepted", response.status === 200, response.status);

    const call = await rpc({
      jsonrpc: "2.0",
      id: rpcId(),
      method: "tools/call",
      params: { name: "get_messages", arguments: { phone: "+2348035550142", limit: 5 } },
    });
    const payload = JSON.parse(textOf(call.json?.result) || "{}");
    const updated = payload.messages?.find((message) => message.id === sentId);
    check("delivery receipt updates the message status", updated?.status === "delivered", updated);
  }

  {
    const bad = await postWebhook("{not json");
    check(
      "malformed webhook body rejected",
      bad.status === 400 || (APP_SECRET ? bad.status === 401 : false),
      bad.status,
    );
  }

  // ----------------------------------------------------------- auth mode
  if (process.env.EXPECT_AUTH === "1") {
    section("Bearer auth (MCP_AUTH_TOKEN set)");
    const denied = await rpc({ jsonrpc: "2.0", id: rpcId(), method: "tools/list" }, { auth: false });
    check("unauthenticated tools/list returns 401", denied.status === 401, denied.status);
    check("401 advertises WWW-Authenticate", Boolean(denied.headers.get("www-authenticate")), denied.headers.get("www-authenticate"));

    const allowed = await rpc({ jsonrpc: "2.0", id: rpcId(), method: "tools/list" });
    check("authenticated tools/list returns 200", allowed.status === 200, allowed.status);
    check("authenticated tools/list returns tools", (allowed.json?.result?.tools ?? []).length === 6, allowed.json?.result?.tools?.length);
  }

  if (process.env.EXPECT_SIGNATURE === "1") {
    section("Webhook signature (WHATSAPP_APP_SECRET set)");
    const body = JSON.stringify({ object: "whatsapp_business_account", entry: [] });
    const signature = `sha256=${createHmac("sha256", process.env.EXPECT_SIGNATURE).update(body).digest("hex")}`;

    const unsigned = await postWebhook(body, { sign: false });
    check("unsigned webhook rejected with 401", unsigned.status === 401, unsigned.status);

    const signed = await postWebhook(body);
    check("correctly signed webhook accepted", signed.status === 200, signed.status);

    const tampered = await fetch(`${BASE}/api/webhook`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Hub-Signature-256": signature },
      body: body.replace("whatsapp_business_account", "whatsapp_business_acct"),
    });
    check("tampered body rejected with 401", tampered.status === 401, tampered.status);
  }

  // --------------------------------------------------------------- summary
  console.log(`\n\x1b[1mResult:\x1b[0m ${passed} passed, ${failures.length} failed`);
  if (failures.length > 0) {
    for (const failure of failures) console.log(`  ✗ ${failure.name}`);
    process.exit(1);
  }
}

main().catch((error) => {
  console.error("\nTest suite crashed:", error);
  process.exit(1);
});
