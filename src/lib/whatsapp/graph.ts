import { getConfig } from "@/lib/config";
import { isValidPhone, normalizePhone } from "@/lib/phone";

/**
 * Thin, typed client for the Meta WhatsApp Cloud API (Graph v21.0).
 *
 * Only the two send endpoints the MCP tools need are wrapped: text and
 * template messages. Everything else in the app reads from the store, which the
 * webhook keeps in sync with Meta.
 */

export interface TemplateComponent {
  type: "header" | "body" | "button";
  parameters: Array<{ type: "text" | "currency" | "date_time"; text?: string }>;
}

export interface GraphSendResult {
  messageId: string;
}

export class WhatsAppApiError extends Error {
  readonly status: number;
  readonly code?: number;
  readonly details?: unknown;

  constructor(message: string, status: number, code?: number, details?: unknown) {
    super(message);
    this.name = "WhatsAppApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

function endpoint(path: string): string {
  const { phoneNumberId, graphVersion } = getConfig();
  if (!phoneNumberId) throw new WhatsAppApiError("WHATSAPP_PHONE_NUMBER_ID is not configured", 500);
  const base = process.env.WHATSAPP_GRAPH_BASE_URL?.trim() || "https://graph.facebook.com";
  return `${base}/${graphVersion}/${phoneNumberId}/${path}`;
}

async function post(path: string, body: unknown): Promise<GraphSendResult> {
  const { accessToken } = getConfig();
  if (!accessToken) throw new WhatsAppApiError("WHATSAPP_ACCESS_TOKEN is not configured", 500);

  const response = await fetch(endpoint(path), {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
    cache: "no-store",
  });

  const payload = (await response.json().catch(() => null)) as
    | { messages?: Array<{ id: string }>; error?: { message?: string; code?: number; error_data?: unknown } }
    | null;

  if (!response.ok || !payload?.messages?.[0]?.id) {
    const message = payload?.error?.message ?? `WhatsApp Cloud API returned HTTP ${response.status}`;
    throw new WhatsAppApiError(message, response.status, payload?.error?.code, payload?.error ?? payload);
  }

  return { messageId: payload.messages[0].id };
}

export async function sendText(to: string, text: string): Promise<GraphSendResult> {
  if (!isValidPhone(to)) throw new WhatsAppApiError("Recipient must be a valid E.164 phone number", 400);
  return post("messages", {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: normalizePhone(to),
    type: "text",
    text: { preview_url: false, body: text },
  });
}

export async function sendTemplate(
  to: string,
  templateName: string,
  languageCode: string,
  components?: TemplateComponent[],
): Promise<GraphSendResult> {
  if (!isValidPhone(to)) throw new WhatsAppApiError("Recipient must be a valid E.164 phone number", 400);
  return post("messages", {
    messaging_product: "whatsapp",
    to: normalizePhone(to),
    type: "template",
    template: {
      name: templateName,
      language: { code: languageCode },
      ...(components && components.length > 0 ? { components } : {}),
    },
  });
}
