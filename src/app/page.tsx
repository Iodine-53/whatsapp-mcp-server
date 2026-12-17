import { getConfig, getRuntimeMode } from "@/lib/config";
import { getCatalogForClient } from "@/lib/mcp/catalog";
import { Playground } from "@/components/Playground";

export const dynamic = "force-dynamic";

export default function Home() {
  const tools = getCatalogForClient();
  const mode = getRuntimeMode();
  const authRequired = Boolean(getConfig().mcpAuthToken);

  return <Playground tools={tools} mode={mode} authRequired={authRequired} businessName={getConfig().displayName} />;
}
