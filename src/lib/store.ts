import { randomUUID } from "node:crypto";

import { createSeedConversations } from "@/lib/sandbox/seed";
import { normalizePhone } from "@/lib/phone";
import type {
  ChatMessage,
  Conversation,
  ConversationSummary,
  InboundEvent,
  MessageStatus,
  StatusEvent,
} from "@/lib/types";

const PREVIEW_LENGTH = 96;

function preview(text: string): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > PREVIEW_LENGTH ? `${flat.slice(0, PREVIEW_LENGTH - 1)}…` : flat;
}

function unreadCount(conversation: Conversation): number {
  return conversation.messages.filter((message) => message.direction === "inbound" && message.status === "received").length;
}

/**
 * In-memory WhatsApp inbox used by the sandbox.
 *
 * Deliberately isolated behind this class: a production deployment would swap
 * the three storage methods for Postgres/Redis (the MCP tools never touch the
 * map directly). Kept on `globalThis` so every App Router route handler in the
 * same server process — /api/mcp, /api/webhook, the playground — sees one store.
 */
export class ConversationStore {
  private conversations = new Map<string, Conversation>();

  constructor() {
    this.reset();
  }

  reset(): void {
    this.conversations = new Map(createSeedConversations().map((conversation) => [conversation.id, conversation]));
  }

  listSummaries(options: { limit?: number; unreadOnly?: boolean } = {}): ConversationSummary[] {
    const limit = options.limit ?? 10;
    return [...this.conversations.values()]
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
      .map((conversation) => this.toSummary(conversation))
      .filter((summary) => (options.unreadOnly ? summary.unread > 0 : true))
      .slice(0, limit);
  }

  find(phone: string): Conversation | undefined {
    return this.conversations.get(normalizePhone(phone));
  }

  getMessages(phone: string, limit = 20): { conversation: Conversation; messages: ChatMessage[] } | undefined {
    const conversation = this.find(phone);
    if (!conversation) return undefined;
    return { conversation, messages: conversation.messages.slice(-limit) };
  }

  search(
    query: string,
    options: { limit?: number; phone?: string } = {},
  ): Array<{ conversation: Conversation; message: ChatMessage }> {
    const needle = query.trim().toLowerCase();
    if (!needle) return [];
    const limit = options.limit ?? 10;
    const scope = options.phone ? [this.find(options.phone)].filter(Boolean) as Conversation[] : [...this.conversations.values()];

    const matches: Array<{ conversation: Conversation; message: ChatMessage }> = [];
    for (const conversation of scope) {
      const nameMatches = conversation.name.toLowerCase().includes(needle);
      for (const message of conversation.messages) {
        if (message.text.toLowerCase().includes(needle)) {
          matches.push({ conversation, message });
        }
      }
      if (nameMatches) {
        // A contact-name hit surfaces the thread's latest message too.
        const latest = conversation.messages[conversation.messages.length - 1];
        if (latest && !matches.some((match) => match.message.id === latest.id)) {
          matches.push({ conversation, message: latest });
        }
      }
    }

    return matches.sort((a, b) => Date.parse(b.message.timestamp) - Date.parse(a.message.timestamp)).slice(0, limit);
  }

  /** Records an outbound message (sandbox send or a confirmed live send). */
  addOutbound(
    phone: string,
    text: string,
    options: { kind?: "text" | "template"; template?: { name: string; language: string }; status?: MessageStatus; id?: string } = {},
  ): ChatMessage {
    const conversation = this.ensureConversation(phone);
    const message: ChatMessage = {
      id: options.id ?? `wamid.sandbox.${randomUUID().replace(/-/g, "").slice(0, 24)}`,
      conversationId: conversation.id,
      direction: "outbound",
      kind: options.kind ?? "text",
      text,
      timestamp: new Date().toISOString(),
      status: options.status ?? "sent",
      ...(options.template ? { template: options.template } : {}),
    };
    conversation.messages.push(message);
    conversation.updatedAt = message.timestamp;
    return message;
  }

  /** Ingests a parsed webhook message into the matching thread. */
  ingestInbound(event: InboundEvent): ChatMessage {
    const conversation = this.ensureConversation(event.from, event.profileName);
    const duplicate = conversation.messages.find((message) => message.id === event.messageId);
    if (duplicate) return duplicate;

    const message: ChatMessage = {
      id: event.messageId,
      conversationId: conversation.id,
      direction: "inbound",
      kind: event.kind,
      text: event.text,
      timestamp: event.timestamp,
      status: "received",
    };
    conversation.messages.push(message);
    conversation.updatedAt = message.timestamp;
    return message;
  }

  applyStatus(event: StatusEvent): ChatMessage | undefined {
    for (const conversation of this.conversations.values()) {
      const message = conversation.messages.find((candidate) => candidate.id === event.messageId);
      if (message) {
        message.status = event.status;
        return message;
      }
    }
    return undefined;
  }

  /** Marks one inbound message as read. Returns null when the id is unknown. */
  markRead(messageId: string): { conversation: Conversation; message: ChatMessage } | null {
    for (const conversation of this.conversations.values()) {
      const message = conversation.messages.find((candidate) => candidate.id === messageId);
      if (message) {
        if (message.direction === "inbound") message.status = "read";
        return { conversation, message };
      }
    }
    return null;
  }

  markConversationRead(phone: string): Conversation | undefined {
    const conversation = this.find(phone);
    if (!conversation) return undefined;
    for (const message of conversation.messages) {
      if (message.direction === "inbound" && message.status === "received") message.status = "read";
    }
    return conversation;
  }

  stats(): { conversations: number; messages: number; unread: number } {
    let messages = 0;
    let unread = 0;
    for (const conversation of this.conversations.values()) {
      messages += conversation.messages.length;
      unread += unreadCount(conversation);
    }
    return { conversations: this.conversations.size, messages, unread };
  }

  private ensureConversation(phone: string, name?: string): Conversation {
    const id = normalizePhone(phone);
    const existing = this.conversations.get(id);
    if (existing) {
      if (name && (existing.name === id || existing.name.startsWith("+"))) existing.name = name;
      return existing;
    }
    const conversation: Conversation = {
      id,
      phone: id,
      name: name ?? `+${id}`,
      tags: ["New"],
      updatedAt: new Date().toISOString(),
      messages: [],
    };
    this.conversations.set(id, conversation);
    return conversation;
  }

  private toSummary(conversation: Conversation): ConversationSummary {
    const last = conversation.messages[conversation.messages.length - 1];
    return {
      id: conversation.id,
      name: conversation.name,
      phone: conversation.phone,
      unread: unreadCount(conversation),
      tags: conversation.tags,
      updatedAt: conversation.updatedAt,
      lastMessage: last
        ? {
            id: last.id,
            preview: preview(last.text),
            direction: last.direction,
            status: last.status,
            timestamp: last.timestamp,
          }
        : null,
    };
  }
}

const STORE_KEY = Symbol.for("whatsapp-mcp-server.store");

type GlobalWithStore = typeof globalThis & { [STORE_KEY]?: ConversationStore };

export function getStore(): ConversationStore {
  const globalStore = globalThis as GlobalWithStore;
  if (!globalStore[STORE_KEY]) {
    globalStore[STORE_KEY] = new ConversationStore();
  }
  return globalStore[STORE_KEY];
}
