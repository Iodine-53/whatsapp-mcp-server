import { getConfig, isLiveMode } from "@/lib/config";
import { getCatalogForClient, CONVERSATIONS_RESOURCE } from "@/lib/mcp/catalog";
import { getStore } from "@/lib/store";

/** Health / discovery endpoint: what mode the deployment is in, and what it serves. */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const tools = getCatalogForClient();
  return Response.json(
    {
      ok: true,
      server: { name: "whatsapp-mcp-server", version: "1.0.0", transport: "streamable-http", endpoint: "/api/mcp" },
      mode: isLiveMode() ? "live" : "sandbox",
      authRequired: Boolean(getConfig().mcpAuthToken),
      business: { name: getConfig().displayName },
      stats: getStore().stats(),
      tools: tools.map((tool) => ({ name: tool.name, title: tool.title, annotations: tool.annotations })),
      resources: [CONVERSATIONS_RESOURCE],
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
