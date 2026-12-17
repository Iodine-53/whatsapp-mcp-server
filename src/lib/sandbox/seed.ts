import type { ChatMessage, Conversation, MessageStatus } from "@/lib/types";

/**
 * A believable WhatsApp Business inbox for the sandbox.
 *
 * Times are generated relative to server start so the demo always looks live,
 * and inbound messages that have not been read yet carry status "received",
 * which is what the unread badges and `mark_as_read` operate on.
 */

const BUSINESS_PHONE = "2348025550100";
const BUSINESS_NAME = "Pixel & Palm Studio";

function minutesAgo(minutes: number): string {
  return new Date(Date.now() - minutes * 60_000).toISOString();
}

let sequence = 0;

function messageId(): string {
  sequence += 1;
  return `wamid.HBgN${BUSINESS_PHONE}${Date.now().toString(16).toUpperCase()}${sequence
    .toString(16)
    .toUpperCase()
    .padStart(4, "0")}`;
}

interface SeedMessage {
  direction: "inbound" | "outbound";
  text: string;
  minutesAgo: number;
  status?: MessageStatus;
  template?: { name: string; language: string };
}

interface SeedThread {
  name: string;
  phone: string;
  tags: string[];
  messages: SeedMessage[];
}

const THREADS: SeedThread[] = [
  {
    name: "Amara Okonkwo",
    phone: "2348035550142",
    tags: ["Client", "Branding"],
    messages: [
      { direction: "inbound", text: "Hi! We just went through the first logo draft as a team 🎉", minutesAgo: 184, status: "read" },
      {
        direction: "outbound",
        text: "That's great to hear. Anything you want adjusted before we lock the direction?",
        minutesAgo: 176,
        status: "read",
      },
      { direction: "inbound", text: "Can you send the revised logo with wider letter spacing? Client meeting is at 4pm.", minutesAgo: 12, status: "received" },
      { direction: "inbound", text: "Also a PNG with a transparent background if you have it.", minutesAgo: 11, status: "received" },
    ],
  },
  {
    name: "David Adeyemi",
    phone: "2349095550166",
    tags: ["Support", "Urgent"],
    messages: [
      { direction: "inbound", text: "The dashboard is throwing a 500 on /reports again 😩", minutesAgo: 47, status: "read" },
      { direction: "outbound", text: "On it — pulling the server logs now.", minutesAgo: 44, status: "read" },
      {
        direction: "outbound",
        text: "Found it: the reports worker was using an expired API token. Rotated and redeployed.",
        minutesAgo: 38,
        status: "delivered",
      },
    ],
  },
  {
    name: "Zainab Bello",
    phone: "2347015550121",
    tags: ["Billing"],
    messages: [
      {
        direction: "outbound",
        text: "Hi Zainab, invoice #INV-2041 for ₦450,000 is ready. Reply here if you need a PDF copy.",
        minutesAgo: 190,
        status: "read",
        template: { name: "invoice_ready", language: "en_US" },
      },
      { direction: "inbound", text: "Payment sent — please confirm the invoice.", minutesAgo: 26, status: "received" },
    ],
  },
  {
    name: "Tunde Bakare",
    phone: "2348065550198",
    tags: ["Delivery"],
    messages: [
      { direction: "inbound", text: "Got the handover docs, thank you!", minutesAgo: 305, status: "read" },
      { direction: "outbound", text: "Perfect — the staging link is in the same Drive folder if you need it.", minutesAgo: 298, status: "read" },
      { direction: "inbound", text: "Received 🙏", minutesAgo: 291, status: "read" },
    ],
  },
  {
    name: "Chiamaka Eze",
    phone: "2348125550173",
    tags: ["New lead"],
    messages: [
      {
        direction: "inbound",
        text: "Hello, I got your number from Bola. What's the price for a 5-page site with online payments?",
        minutesAgo: 360,
        status: "read",
      },
      {
        direction: "outbound",
        text: "Hi Chiamaka! Happy to help — do you also need inventory management, or just the pages and checkout?",
        minutesAgo: 352,
        status: "delivered",
      },
    ],
  },
  {
    name: "Emeka Nwosu",
    phone: "2348055550134",
    tags: ["Client"],
    messages: [
      {
        direction: "outbound",
        text: "Hello Emeka, this is a reminder of your 10:00 call with the design team tomorrow.",
        minutesAgo: 1_440,
        status: "read",
        template: { name: "appointment_reminder", language: "en_US" },
      },
    ],
  },
];

export const businessIdentity = {
  phone: BUSINESS_PHONE,
  name: BUSINESS_NAME,
  displayPhone: "+234 802 555 0100",
};

export function createSeedConversations(): Conversation[] {
  return THREADS.map((thread) => {
    const conversationId = thread.phone;
    const messages: ChatMessage[] = thread.messages
      .slice()
      .sort((a, b) => b.minutesAgo - a.minutesAgo)
      .map((item) => ({
        id: messageId(),
        conversationId,
        direction: item.direction,
        kind: item.template ? "template" : "text",
        text: item.text,
        timestamp: minutesAgo(item.minutesAgo),
        status: item.status ?? (item.direction === "inbound" ? "received" : "sent"),
        ...(item.template ? { template: item.template } : {}),
      }));

    return {
      id: conversationId,
      phone: conversationId,
      name: thread.name,
      tags: thread.tags,
      updatedAt: messages[messages.length - 1]?.timestamp ?? new Date().toISOString(),
      messages,
    };
  }).sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
}
