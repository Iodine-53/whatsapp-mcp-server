/**
 * Domain types for the WhatsApp inbox.
 *
 * The shape mirrors the fields the Meta Cloud API hands us (`wamid.*` ids,
 * E.164 numbers, statuses) so the sandbox and the live API stay interchangeable
 * while every MCP tool works on one model.
 */

export type MessageDirection = "inbound" | "outbound";

/**
 * inbound  → "received" until the business reads it, then "read"
 * outbound → "sent" → "delivered" → "read" (driven by webhook status events)
 */
export type MessageStatus = "received" | "sent" | "delivered" | "read" | "failed";

export type MessageKind = "text" | "template";

export interface ChatMessage {
  /** WhatsApp message id (`wamid.*`). */
  id: string;
  conversationId: string;
  direction: MessageDirection;
  kind: MessageKind;
  text: string;
  /** ISO-8601 timestamp. */
  timestamp: string;
  status: MessageStatus;
  template?: {
    name: string;
    language: string;
  };
}

export interface Conversation {
  /** E.164 digits without the leading "+" — the WhatsApp conversation id. */
  id: string;
  /** Digits as supplied to the API (no "+"). */
  phone: string;
  name: string;
  tags: string[];
  updatedAt: string;
  messages: ChatMessage[];
}

export interface ConversationSummary {
  id: string;
  name: string;
  phone: string;
  unread: number;
  tags: string[];
  updatedAt: string;
  lastMessage: {
    id: string;
    preview: string;
    direction: MessageDirection;
    status: MessageStatus;
    timestamp: string;
  } | null;
}

/** Parsed form of one Meta Cloud API webhook delivery. */
export interface InboundEvent {
  from: string;
  messageId: string;
  timestamp: string;
  text: string;
  kind: MessageKind;
  profileName?: string;
}

export interface StatusEvent {
  messageId: string;
  status: MessageStatus;
  timestamp: string;
}
