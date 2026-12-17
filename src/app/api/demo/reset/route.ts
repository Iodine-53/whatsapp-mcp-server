import { isLiveMode } from "@/lib/config";
import { getStore } from "@/lib/store";

/**
 * Re-seeds the sandbox inbox with the demo threads.
 *
 * Refused in live mode: there the store mirrors real webhook traffic and
 * wiping it would hide a real customer's history.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST() {
  if (isLiveMode()) {
    return Response.json(
      { ok: false, error: "Reset is only available in demo sandbox mode." },
      { status: 409, headers: { "Cache-Control": "no-store" } },
    );
  }

  const store = getStore();
  store.reset();
  return Response.json(
    { ok: true, mode: "sandbox", stats: store.stats() },
    { headers: { "Cache-Control": "no-store" } },
  );
}
