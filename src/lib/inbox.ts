import type { ChatMessage, ConversationSummary } from "@/lib/types";

/** Shape of GET /api/conversations — the playground's read model. */
export interface InboxConversation extends ConversationSummary {
  messages: ChatMessage[];
}

export interface InboxPayload {
  mode: "live" | "sandbox";
  authRequired: boolean;
  business: { phone: string; name: string; displayPhone: string };
  stats: { conversations: number; messages: number; unread: number };
  conversations: InboxConversation[];
}
