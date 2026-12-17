import { z } from "zod";

import type { ToolAnnotations } from "@modelcontextprotocol/sdk/types.js";

/**
 * One source of truth for every MCP tool: the Zod schema the server validates
 * with, the description clients show to the model, the behaviour hints, and an
 * example the playground pre-fills.
 */

export const listConversationsSchema = z.object({
  limit: z
    .number()
    .int()
    .min(1)
    .max(50)
    .optional()
    .describe("Maximum number of conversations to return (default 10, max 50)."),
  unread_only: z
    .boolean()
    .optional()
    .describe("When true, only return threads that still have unread inbound messages."),
});

export const getMessagesSchema = z.object({
  phone: z
    .string()
    .min(7)
    .describe("Contact phone number in E.164 form, digits with an optional leading '+', e.g. +2348035550142."),
  limit: z
    .number()
    .int()
    .min(1)
    .max(100)
    .optional()
    .describe("How many of the most recent messages to return (default 20, max 100)."),
});

export const searchMessagesSchema = z.object({
  query: z.string().min(1).max(200).describe("Case-insensitive text to look for in message bodies and contact names."),
  phone: z.string().optional().describe("Restrict the search to a single conversation (E.164 phone number)."),
  limit: z.number().int().min(1).max(50).optional().describe("Maximum matches to return (default 10, max 50)."),
});

export const sendTextMessageSchema = z.object({
  to: z.string().min(7).describe("Recipient phone number in E.164 form, e.g. +2348035550142."),
  text: z.string().min(1).max(4096).describe("Plain-text message body (WhatsApp Cloud API limit: 4096 characters)."),
});

export const sendTemplateMessageSchema = z.object({
  to: z.string().min(7).describe("Recipient phone number in E.164 form."),
  template_name: z
    .string()
    .min(1)
    .describe("Name of an approved WhatsApp Business template, e.g. 'appointment_reminder'."),
  language_code: z.string().optional().describe("Template language code (default 'en_US')."),
  components: z
    .array(
      z.object({
        type: z.enum(["header", "body", "button"]).describe("Template section the parameters fill."),
        parameters: z.array(
          z.object({
            type: z.enum(["text", "currency", "date_time"]).optional().describe("Parameter kind (default 'text')."),
            text: z.string().optional().describe("Value substituted into the template placeholder."),
          }),
        ),
      }),
    )
    .optional()
    .describe("Variable values for templates with {{1}}, {{2}} placeholders."),
});

export const markAsReadSchema = z.object({
  message_id: z
    .string()
    .min(1)
    .describe("The inbound message id to mark as read, as returned by list_conversations, get_messages or search_messages."),
});

export interface ToolCatalogEntry {
  name: string;
  title: string;
  description: string;
  annotations: ToolAnnotations;
  schema: z.ZodType;
  example: Record<string, unknown>;
}

export const TOOL_CATALOG: ToolCatalogEntry[] = [
  {
    name: "list_conversations",
    title: "List WhatsApp conversations",
    description:
      "List recent WhatsApp Business conversations, newest first, with unread counts, tags and a preview of the last message. Use it to find a thread before reading or replying.",
    annotations: { title: "List conversations", readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    schema: listConversationsSchema,
    example: { limit: 5, unread_only: false },
  },
  {
    name: "get_messages",
    title: "Read a conversation",
    description:
      "Read the message history of one WhatsApp conversation identified by the contact's E.164 phone number. Returns inbound and outbound messages with timestamps, delivery status and template metadata.",
    annotations: { title: "Read conversation", readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    schema: getMessagesSchema,
    example: { phone: "+2348035550142", limit: 10 },
  },
  {
    name: "search_messages",
    title: "Search messages",
    description:
      "Search every conversation for text, or look a contact up by name. Returns matches with the conversation they belong to, direction, timestamp and message id.",
    annotations: { title: "Search messages", readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    schema: searchMessagesSchema,
    example: { query: "invoice", limit: 5 },
  },
  {
    name: "send_text_message",
    title: "Send a text message",
    description:
      "Send a plain-text WhatsApp message to a contact. In live mode this calls the Meta WhatsApp Cloud API and the message reaches the real phone; in the demo sandbox it is written to the in-memory inbox so visitors can watch the thread update.",
    annotations: {
      title: "Send text message",
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: true,
    },
    schema: sendTextMessageSchema,
    example: { to: "+2348035550142", text: "Hi Amara — the revised logo with wider spacing is on its way. 🎨" },
  },
  {
    name: "send_template_message",
    title: "Send a template message",
    description:
      "Send an approved WhatsApp Business template (the only message type WhatsApp allows outside a 24-hour customer service window). Optionally fill header/body/button variables.",
    annotations: {
      title: "Send template message",
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: true,
    },
    schema: sendTemplateMessageSchema,
    example: {
      to: "+2347015550121",
      template_name: "payment_received",
      language_code: "en_US",
      components: [{ type: "body", parameters: [{ type: "text", text: "INV-2041" }] }],
    },
  },
  {
    name: "mark_as_read",
    title: "Mark message as read",
    description:
      "Mark an inbound message as read so the unread badge clears and the sender sees blue ticks. Takes the message id returned by the read tools.",
    annotations: {
      title: "Mark as read",
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    schema: markAsReadSchema,
    example: { message_id: "wamid.HBgN2348025550100…" },
  },
];

export type ToolName = (typeof TOOL_CATALOG)[number]["name"];

export interface CatalogForClient extends Omit<ToolCatalogEntry, "schema"> {
  inputSchema: Record<string, unknown>;
}

/** JSON-Schema view of the catalog, shipped to the playground UI. */
export function getCatalogForClient(): CatalogForClient[] {
  return TOOL_CATALOG.map(({ schema, ...entry }) => ({
    ...entry,
    inputSchema: z.toJSONSchema(schema, { io: "input", target: "draft-7" }) as Record<string, unknown>,
  }));
}

export const CONVERSATIONS_RESOURCE = {
  uri: "whatsapp://conversations",
  name: "WhatsApp conversations",
  title: "Active WhatsApp conversations",
  description: "JSON summary of every active WhatsApp Business thread: contact, unread count, tags and last message.",
  mimeType: "application/json",
} as const;
