import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

import { getRuntimeMode, isLiveMode } from "@/lib/config";
import {
  CONVERSATIONS_RESOURCE,
  getMessagesSchema,
  listConversationsSchema,
  markAsReadSchema,
  searchMessagesSchema,
  sendTemplateMessageSchema,
  sendTextMessageSchema,
} from "@/lib/mcp/catalog";
import { normalizePhone } from "@/lib/phone";
import { getStore } from "@/lib/store";
import { sendTemplate, sendText, WhatsAppApiError } from "@/lib/whatsapp/graph";
import type { ConversationSummary } from "@/lib/types";

const SERVER_INFO = { name: "whatsapp-mcp-server", version: "1.0.0" } as const;

function textResult(payload: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(payload, null, 2) }] };
}

function errorResult(message: string, extra?: Record<string, unknown>) {
  return {
    isError: true,
    content: [
      {
        type: "text" as const,
        text: JSON.stringify({ error: message, ...(extra ?? {}) }, null, 2),
      },
    ],
  };
}

function summaryPayload(conversations: ConversationSummary[], extra: Record<string, unknown> = {}) {
  return {
    mode: getRuntimeMode(),
    count: conversations.length,
    unread_total: conversations.reduce((total, conversation) => total + conversation.unread, 0),
    conversations,
    ...extra,
  };
}

function describeSendFailure(error: unknown): string {
  if (error instanceof WhatsAppApiError) return error.message;
  if (error instanceof Error) return error.message;
  return "Unknown error while sending the message";
}

/**
 * Builds a fresh MCP server with every WhatsApp tool and resource registered.
 *
 * A new instance is created per HTTP request (stateless Streamable HTTP), which
 * is what lets the same route run on Vercel's serverless functions.
 */
export function createWhatsAppMcpServer(): McpServer {
  const server = new McpServer(SERVER_INFO, {
    instructions:
      "This server exposes a WhatsApp Business inbox. Start with list_conversations to see recent threads, " +
      "then get_messages or search_messages to read one, and reply with send_text_message or send_template_message. " +
      "Message ids come from the read tools; use mark_as_read to clear unread messages.",
  });

  const store = getStore();

  server.registerTool(
    "list_conversations",
    {
      title: "List WhatsApp conversations",
      description:
        "List recent WhatsApp Business conversations, newest first, with unread counts, tags and a preview of the last message. Use it to find a thread before reading or replying.",
      inputSchema: listConversationsSchema,
      annotations: { title: "List conversations", readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ limit, unread_only }) => {
      const summaries = store.listSummaries({ limit: limit ?? 10, unreadOnly: unread_only ?? false });
      return textResult(summaryPayload(summaries));
    },
  );

  server.registerTool(
    "get_messages",
    {
      title: "Read a conversation",
      description:
        "Read the message history of one WhatsApp conversation identified by the contact's E.164 phone number. Returns inbound and outbound messages with timestamps, delivery status and template metadata.",
      inputSchema: getMessagesSchema,
      annotations: { title: "Read conversation", readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ phone, limit }) => {
      const result = store.getMessages(phone, limit ?? 20);
      if (!result) {
        const suggestions = store.listSummaries({ limit: 5 }).map(({ name, phone: number }) => ({ name, phone: number }));
        return errorResult(`No conversation found for ${phone}.`, { suggestions });
      }
      return textResult({
        mode: getRuntimeMode(),
        conversation: {
          id: result.conversation.id,
          name: result.conversation.name,
          phone: result.conversation.phone,
          tags: result.conversation.tags,
        },
        count: result.messages.length,
        messages: result.messages.map((message) => ({
          id: message.id,
          direction: message.direction,
          type: message.kind,
          text: message.text,
          timestamp: message.timestamp,
          status: message.status,
          ...(message.template ? { template: message.template } : {}),
        })),
      });
    },
  );

  server.registerTool(
    "search_messages",
    {
      title: "Search messages",
      description:
        "Search every conversation for text, or look a contact up by name. Returns matches with the conversation they belong to, direction, timestamp and message id.",
      inputSchema: searchMessagesSchema,
      annotations: { title: "Search messages", readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ query, phone, limit }) => {
      const matches = store.search(query, { limit: limit ?? 10, phone });
      return textResult({
        mode: getRuntimeMode(),
        query,
        count: matches.length,
        results: matches.map(({ conversation, message }) => ({
          message_id: message.id,
          conversation: { id: conversation.id, name: conversation.name, phone: conversation.phone },
          direction: message.direction,
          text: message.text,
          timestamp: message.timestamp,
        })),
      });
    },
  );

  server.registerTool(
    "send_text_message",
    {
      title: "Send a text message",
      description:
        "Send a plain-text WhatsApp message to a contact. In live mode this calls the Meta WhatsApp Cloud API and the message reaches the real phone; in the demo sandbox it is written to the in-memory inbox so visitors can watch the thread update.",
      inputSchema: sendTextMessageSchema,
      annotations: {
        title: "Send text message",
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: true,
      },
    },
    async ({ to, text }) => {
      const recipient = normalizePhone(to);

      if (!isLiveMode()) {
        const message = store.addOutbound(recipient, text, { status: "sent" });
        return textResult({
          mode: "sandbox",
          delivered: false,
          note: "Demo sandbox: the message was written to the in-memory inbox and no message left this server.",
          message_id: message.id,
          to,
          status: message.status,
          timestamp: message.timestamp,
        });
      }

      try {
        const { messageId } = await sendText(to, text);
        const message = store.addOutbound(recipient, text, { status: "sent", id: messageId });
        return textResult({
          mode: "live",
          delivered: true,
          message_id: message.id,
          to,
          status: message.status,
          timestamp: message.timestamp,
        });
      } catch (error) {
        return errorResult(describeSendFailure(error), { mode: "live", to });
      }
    },
  );

  server.registerTool(
    "send_template_message",
    {
      title: "Send a template message",
      description:
        "Send an approved WhatsApp Business template (the only message type WhatsApp allows outside a 24-hour customer service window). Optionally fill header/body/button variables.",
      inputSchema: sendTemplateMessageSchema,
      annotations: {
        title: "Send template message",
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: true,
      },
    },
    async ({ to, template_name, language_code, components }) => {
      const recipient = normalizePhone(to);
      const language = language_code ?? "en_US";
      const template = { name: template_name, language };

      if (!isLiveMode()) {
        const summary = components?.length
          ? `${template_name} · ${components.map((component) => component.type).join(", ")} variables`
          : template_name;
        const message = store.addOutbound(recipient, `[template] ${summary}`, {
          kind: "template",
          template,
          status: "sent",
        });
        return textResult({
          mode: "sandbox",
          delivered: false,
          note: "Demo sandbox: the template was written to the in-memory inbox and no message left this server.",
          message_id: message.id,
          to,
          template: template_name,
          language,
          status: message.status,
          timestamp: message.timestamp,
        });
      }

      try {
        const { messageId } = await sendTemplate(
          to,
          template_name,
          language,
          components?.map((component) => ({
            type: component.type,
            parameters: component.parameters.map((parameter) => ({
              type: parameter.type ?? "text",
              ...(parameter.text ? { text: parameter.text } : {}),
            })),
          })),
        );
        const message = store.addOutbound(recipient, `[template] ${template_name}`, {
          kind: "template",
          template,
          status: "sent",
          id: messageId,
        });
        return textResult({
          mode: "live",
          delivered: true,
          message_id: message.id,
          to,
          template: template_name,
          language,
          status: message.status,
          timestamp: message.timestamp,
        });
      } catch (error) {
        return errorResult(describeSendFailure(error), { mode: "live", to, template: template_name });
      }
    },
  );

  server.registerTool(
    "mark_as_read",
    {
      title: "Mark message as read",
      description:
        "Mark an inbound message as read so the unread badge clears and the sender sees blue ticks. Takes the message id returned by the read tools.",
      inputSchema: markAsReadSchema,
      annotations: {
        title: "Mark as read",
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ message_id }) => {
      const result = store.markRead(message_id);
      if (!result) {
        return errorResult(`No message with id ${message_id}.`, {
          hint: "Call list_conversations or get_messages to obtain a valid message id.",
        });
      }
      const unread = store.listSummaries().find((summary) => summary.id === result.conversation.id)?.unread ?? 0;
      return textResult({
        mode: getRuntimeMode(),
        message_id: result.message.id,
        conversation: { id: result.conversation.id, name: result.conversation.name },
        status: result.message.status,
        unread_remaining: unread,
      });
    },
  );

  server.registerResource(
    "whatsapp-conversations",
    CONVERSATIONS_RESOURCE.uri,
    {
      title: CONVERSATIONS_RESOURCE.title,
      description: CONVERSATIONS_RESOURCE.description,
      mimeType: CONVERSATIONS_RESOURCE.mimeType,
    },
    async (uri) => {
      const summaries = store.listSummaries({ limit: 50 });
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: CONVERSATIONS_RESOURCE.mimeType,
            text: JSON.stringify(summaryPayload(summaries), null, 2),
          },
        ],
      };
    },
  );

  return server;
}
