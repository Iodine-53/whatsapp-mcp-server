import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";

import { getConfig } from "@/lib/config";
import { createWhatsAppMcpServer } from "@/lib/mcp/server";

/**
 * Remote MCP endpoint — Streamable HTTP, stateless.
 *
 * `POST /api/mcp` (also published as `POST /mcp` via next.config.ts rewrites)
 * speaks JSON-RPC 2.0 with the official MCP TypeScript SDK. A fresh server and
 * transport are created per request, which keeps the route compatible with
 * serverless platforms while the inbox itself lives in a shared store.
 *
 * Auth: when `MCP_AUTH_TOKEN` is set, every request needs
 * `Authorization: Bearer <token>`. Unset means the public demo is open.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, Mcp-Session-Id, Accept, MCP-Protocol-Version",
  "Access-Control-Expose-Headers": "Mcp-Session-Id",
} as const;

function unauthorizedResponse() {
  return Response.json(
    { jsonrpc: "2.0", id: null, error: { code: -32001, message: "Unauthorized: missing or invalid bearer token" } },
    {
      status: 401,
      headers: {
        ...CORS_HEADERS,
        "WWW-Authenticate": 'Bearer realm="whatsapp-mcp-server", error="invalid_token"',
      },
    },
  );
}

async function handle(request: Request): Promise<Response> {
  const { mcpAuthToken } = getConfig();

  if (mcpAuthToken) {
    const header = request.headers.get("authorization") ?? "";
    if (header !== `Bearer ${mcpAuthToken}`) {
      return unauthorizedResponse();
    }
  }

  const server = createWhatsAppMcpServer();
  const transport = new WebStandardStreamableHTTPServerTransport({
    // Stateless: no session id, so any serverless instance can serve any call.
    sessionIdGenerator: undefined,
    // Plain JSON-RPC responses instead of SSE — simpler for REST-style clients.
    enableJsonResponse: true,
  });

  await server.connect(transport);

  try {
    const response = await transport.handleRequest(request);
    const headers = new Headers(response.headers);
    for (const [key, value] of Object.entries(CORS_HEADERS)) headers.set(key, value);
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Internal MCP transport error";
    return Response.json(
      { jsonrpc: "2.0", id: null, error: { code: -32603, message } },
      { status: 500, headers: CORS_HEADERS },
    );
  }
}

export async function POST(request: Request) {
  return handle(request);
}

export async function GET(request: Request) {
  return handle(request);
}

export async function DELETE(request: Request) {
  return handle(request);
}

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}
