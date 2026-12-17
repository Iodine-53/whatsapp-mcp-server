import { timingSafeEqual } from "node:crypto";

import { getConfig, getRuntimeMode } from "@/lib/config";
import { getStore } from "@/lib/store";
import { parseWebhook, verifySignature, type MetaWebhookPayload } from "@/lib/whatsapp/webhook";

/**
 * Meta WhatsApp Cloud API webhook.
 *
 * GET  — subscription handshake (`hub.mode`, `hub.verify_token`, `hub.challenge`).
 * POST — inbound messages and delivery receipts, signature-checked when
 *        `WHATSAPP_APP_SECRET` is configured.
 *
 * The playground's "Simulate incoming message" button posts a real payload
 * here, so the UI path exercises this exact handler.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a, "utf8");
  const right = Buffer.from(b, "utf8");
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const mode = searchParams.get("hub.mode");
  const token = searchParams.get("hub.verify_token");
  const challenge = searchParams.get("hub.challenge");

  if (mode === "subscribe" && token && challenge && safeEqual(token, getConfig().verifyToken)) {
    return new Response(challenge, { status: 200, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }

  return new Response("Forbidden: verification failed", { status: 403 });
}

export async function POST(request: Request) {
  const rawBody = await request.text();
  const { appSecret } = getConfig();

  if (appSecret) {
    const signature = request.headers.get("x-hub-signature-256");
    if (!verifySignature(rawBody, signature, appSecret)) {
      return new Response("Invalid X-Hub-Signature-256", { status: 401 });
    }
  }

  let payload: MetaWebhookPayload;
  try {
    payload = JSON.parse(rawBody) as MetaWebhookPayload;
  } catch {
    return new Response("Invalid JSON body", { status: 400 });
  }

  if (payload.object !== "whatsapp_business_account") {
    // Acknowledge other webhook objects without touching the inbox.
    return new Response("EVENT_RECEIVED", { status: 200 });
  }

  const { messages, statuses } = parseWebhook(payload);
  const store = getStore();

  const ingested = messages.map((message) => store.ingestInbound(message));
  const updated = statuses.map((status) => store.applyStatus(status)).filter(Boolean);

  console.log(
    `[webhook] mode=${getRuntimeMode()} inbound=${ingested.length} statuses=${updated.length} ` +
      `from=${messages.map((message) => message.from).join(",") || "none"}`,
  );

  // Meta retries any non-200 for up to 7 days: always acknowledge a valid payload.
  return new Response("EVENT_RECEIVED", { status: 200 });
}
