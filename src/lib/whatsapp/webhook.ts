import { createHmac, timingSafeEqual } from "node:crypto";

import type { InboundEvent, MessageStatus, StatusEvent } from "@/lib/types";

/**
 * Meta WhatsApp Cloud API webhook parsing and signature verification.
 *
 * Reference: https://developers.facebook.com/docs/whatsapp/cloud-api/webhooks
 */

interface WebhookText {
  body?: string;
}

interface WebhookMessage {
  id?: string;
  from?: string;
  timestamp?: string;
  type?: string;
  text?: WebhookText;
  button?: { text?: string };
  interactive?: { button_reply?: { title?: string }; list_reply?: { title?: string } };
  image?: { caption?: string };
  document?: { filename?: string };
  audio?: Record<string, never>;
  video?: { caption?: string };
  sticker?: Record<string, never>;
  location?: { latitude?: number; longitude?: number; name?: string };
}

interface WebhookStatus {
  id?: string;
  status?: string;
  timestamp?: string;
  recipient_id?: string;
}

interface WebhookChangeValue {
  metadata?: { display_phone_number?: string; phone_number_id?: string };
  contacts?: Array<{ profile?: { name?: string }; wa_id?: string }>;
  messages?: WebhookMessage[];
  statuses?: WebhookStatus[];
}

export interface MetaWebhookPayload {
  object?: string;
  entry?: Array<{ id?: string; changes?: Array<{ field?: string; value?: WebhookChangeValue }> }>;
}

const STATUS_MAP: Record<string, MessageStatus> = {
  sent: "sent",
  delivered: "delivered",
  read: "read",
  failed: "failed",
};

function messageText(message: WebhookMessage): string {
  switch (message.type) {
    case "text":
      return message.text?.body ?? "";
    case "button":
      return message.button?.text ?? "[button reply]";
    case "interactive":
      return message.interactive?.button_reply?.title ?? message.interactive?.list_reply?.title ?? "[interactive reply]";
    case "image":
      return message.image?.caption ? `[image] ${message.image.caption}` : "[image]";
    case "video":
      return message.video?.caption ? `[video] ${message.video.caption}` : "[video]";
    case "document":
      return message.document?.filename ? `[document] ${message.document.filename}` : "[document]";
    case "audio":
      return "[voice message]";
    case "sticker":
      return "[sticker]";
    case "location":
      return message.location ? `[location] ${message.location.latitude}, ${message.location.longitude}` : "[location]";
    default:
      return message.type ? `[${message.type}]` : "";
  }
}

/** Pulls the messages and delivery statuses out of a Cloud API payload. */
export function parseWebhook(payload: MetaWebhookPayload): { messages: InboundEvent[]; statuses: StatusEvent[] } {
  const messages: InboundEvent[] = [];
  const statuses: StatusEvent[] = [];

  for (const entry of payload.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const value = change.value;
      if (!value) continue;

      const profileName = value.contacts?.[0]?.profile?.name;

      for (const message of value.messages ?? []) {
        if (!message.id || !message.from) continue;
        messages.push({
          from: message.from,
          messageId: message.id,
          timestamp: message.timestamp
            ? new Date(Number(message.timestamp) * 1000).toISOString()
            : new Date().toISOString(),
          text: messageText(message),
          kind: "text",
          profileName: profileName ?? value.contacts?.[0]?.wa_id,
        });
      }

      for (const status of value.statuses ?? []) {
        if (!status.id || !status.status) continue;
        const mapped = STATUS_MAP[status.status];
        if (!mapped) continue;
        statuses.push({
          messageId: status.id,
          status: mapped,
          timestamp: status.timestamp ? new Date(Number(status.timestamp) * 1000).toISOString() : new Date().toISOString(),
        });
      }
    }
  }

  return { messages, statuses };
}

/**
 * Verifies `X-Hub-Signature-256` (HMAC-SHA256 of the raw request body keyed by
 * the app secret). Timing-safe comparison, per Meta's guidance.
 */
export function verifySignature(rawBody: string, signatureHeader: string | null, appSecret: string): boolean {
  if (!signatureHeader?.startsWith("sha256=")) return false;
  const provided = Buffer.from(signatureHeader.slice("sha256=".length), "hex");
  const expected = Buffer.from(createHmac("sha256", appSecret).update(rawBody, "utf8").digest("hex"), "hex");
  if (provided.length !== expected.length) return false;
  return timingSafeEqual(provided, expected);
}
