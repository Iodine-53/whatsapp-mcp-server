import { getConfig, getRuntimeMode } from "@/lib/config";
import { getStore } from "@/lib/store";
import { businessIdentity } from "@/lib/sandbox/seed";

/**
 * Read model for the playground chat panel.
 *
 * The MCP endpoint stays the product surface for AI clients; this endpoint
 * exists so the chat simulator can render a whole inbox in one round trip
 * instead of replaying every tool call.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const store = getStore();
  const conversations = store.listSummaries({ limit: 50 });
  const detailed = conversations.map((summary) => {
    const found = store.find(summary.phone);
    return { ...summary, messages: found?.messages ?? [] };
  });

  return Response.json(
    {
      mode: getRuntimeMode(),
      authRequired: Boolean(getConfig().mcpAuthToken),
      business: { ...businessIdentity, name: getConfig().displayName },
      stats: store.stats(),
      conversations: detailed,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
