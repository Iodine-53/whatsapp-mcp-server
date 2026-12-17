"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { cn } from "@/lib/cn";
import { formatClock, formatDayLabel, formatThreadDate } from "@/lib/format";
import { formatPhone, initials } from "@/lib/phone";
import type { InboxConversation, InboxPayload } from "@/lib/inbox";
import type { ChatMessage } from "@/lib/types";
import { StatusTicks } from "@/components/ui/StatusTicks";

interface ChatSimulatorProps {
  inbox: InboxPayload | null;
  selectedId: string | null;
  open: boolean;
  onSelect: (id: string) => void;
  onOpenChange: (open: boolean) => void;
  onRefresh: () => Promise<void>;
  onSend: (phone: string, text: string) => Promise<{ ok: boolean; error?: string }>;
  onToast: (message: string, tone?: "ok" | "error") => void;
}

const AVATAR_GRADIENTS = [
  "from-[#8b5cf6] to-[#6d28d9]",
  "from-[#a78bfa] to-[#7c3aed]",
  "from-[#34d399] to-[#059669]",
  "from-[#c084fc] to-[#9333ea]",
  "from-[#6ee7b7] to-[#10b981]",
  "from-[#818cf8] to-[#5b21b6]",
];

function avatarTone(name: string): string {
  let hash = 0;
  for (let index = 0; index < name.length; index += 1) hash = (hash * 31 + name.charCodeAt(index)) % 997;
  return AVATAR_GRADIENTS[hash % AVATAR_GRADIENTS.length];
}

const SIMULATED_MESSAGES = [
  "Hi! Quick one — can we move tomorrow's call to 3pm?",
  "Just sent the deposit, screenshot attached 📸",
  "The new landing page looks great on mobile 🔥",
  "Please send the updated invoice when you get a chance.",
  "Do you have the brand kit in Figma? I'd love to take a look.",
  "We're ready to sign — can you send the contract today?",
];

function sameDay(a: string, b: string): boolean {
  return new Date(a).toDateString() === new Date(b).toDateString();
}

function MessageBubble({ message }: { message: ChatMessage }) {
  const outbound = message.direction === "outbound";
  return (
    <div className={cn("flex w-full", outbound ? "justify-end" : "justify-start")}>
      <div
        className={cn(
          "min-w-0 max-w-[86%] rounded-2xl border px-2.5 pb-1 pt-1.5",
          outbound
            ? "rounded-tr-[6px] border-bubble-out-line bg-bubble-out text-bubble-out-ink shadow-[0_1px_2px_rgba(76,29,149,0.08)]"
            : "rounded-tl-[6px] border-line bg-panel text-ink shadow-[0_1px_2px_rgba(17,24,39,0.05)]",
        )}
      >
        {message.template ? (
          <div className="mb-1 inline-flex items-center gap-1 rounded border border-bubble-out-line bg-white/70 px-1.5 py-0.5 text-[9.5px] font-medium uppercase tracking-wide text-brand-deep">
            <svg viewBox="0 0 16 16" aria-hidden className="h-2.5 w-2.5" fill="none" stroke="currentColor" strokeWidth="1.5">
              <rect x="2" y="2" width="12" height="12" rx="2" />
              <path d="M5 6h6M5 9h4" strokeLinecap="round" />
            </svg>
            template · {message.template.name}
          </div>
        ) : null}
        <p className="whitespace-pre-wrap break-words text-[12.5px] leading-[1.5]">{message.text}</p>
        <div className="mt-0.5 flex items-center justify-end gap-1">
          <span className={cn("text-[9.5px] tabular-nums", outbound ? "text-[#6d5a9c]" : "text-faint")}>
            {formatClock(message.timestamp)}
          </span>
          {outbound ? <StatusTicks status={message.status} /> : null}
        </div>
      </div>
    </div>
  );
}

function ThreadItem({
  conversation,
  active,
  onSelect,
}: {
  conversation: InboxConversation;
  active: boolean;
  onSelect: () => void;
}) {
  const last = conversation.lastMessage;
  return (
    <button
      type="button"
      onClick={onSelect}
      className={cn(
        "flex w-full items-start gap-2.5 border-l-2 px-3 py-2.5 text-left transition",
        active ? "border-brand bg-brand-soft" : "border-transparent hover:bg-panel-soft",
      )}
    >
      <span
        className={cn(
          "mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full bg-gradient-to-br text-[10.5px] font-semibold text-white",
          avatarTone(conversation.name),
        )}
      >
        {initials(conversation.name)}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline justify-between gap-2">
          <span className="truncate text-[12px] font-medium text-ink">{conversation.name}</span>
          <span className="shrink-0 text-[9.5px] tabular-nums text-faint">{formatThreadDate(conversation.updatedAt)}</span>
        </span>
        <span className="mt-0.5 flex items-center gap-1">
          {last?.direction === "outbound" ? <StatusTicks status={last.status} /> : null}
          <span className={cn("truncate text-[11px]", conversation.unread > 0 ? "text-ink/80" : "text-muted")}>
            {last ? last.preview : "No messages yet"}
          </span>
          {conversation.unread > 0 ? (
            <span className="ml-auto grid h-4 min-w-4 shrink-0 place-items-center rounded-full bg-brand px-1 text-[9.5px] font-semibold text-white">
              {conversation.unread}
            </span>
          ) : null}
        </span>
      </span>
    </button>
  );
}

export function ChatSimulator({
  inbox,
  selectedId,
  open,
  onSelect,
  onOpenChange,
  onRefresh,
  onSend,
  onToast,
}: ChatSimulatorProps) {
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [simulating, setSimulating] = useState(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const conversations = inbox?.conversations ?? [];
  const selected = useMemo(
    () => conversations.find((conversation) => conversation.id === selectedId) ?? conversations[0] ?? null,
    [conversations, selectedId],
  );

  useEffect(() => {
    const node = scrollRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [selected?.id, selected?.messages.length]);

  async function handleSend(event: React.FormEvent) {
    event.preventDefault();
    const text = draft.trim();
    if (!text || !selected || sending) return;
    setSending(true);
    const result = await onSend(selected.phone, text);
    setSending(false);
    if (result.ok) {
      setDraft("");
      await onRefresh();
    } else {
      onToast(result.error ?? "The MCP call failed.", "error");
    }
  }

  async function simulateInbound() {
    if (simulating) return;
    setSimulating(true);
    try {
      const target = selected ?? conversations[0];
      const text = SIMULATED_MESSAGES[Math.floor(Math.random() * SIMULATED_MESSAGES.length)];
      const response = await fetch("/api/webhook", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          object: "whatsapp_business_account",
          entry: [
            {
              id: "demo-waba-id",
              changes: [
                {
                  field: "messages",
                  value: {
                    messaging_product: "whatsapp",
                    metadata: { display_phone_number: "2348025550100", phone_number_id: "demo-phone-number-id" },
                    contacts: [{ profile: { name: target?.name ?? "New contact" }, wa_id: target?.phone ?? "2348025550100" }],
                    messages: [
                      {
                        from: target?.phone ?? "2348025550100",
                        id: `wamid.sim.${Date.now().toString(16).toUpperCase()}${Math.random().toString(16).slice(2, 8).toUpperCase()}`,
                        timestamp: String(Math.floor(Date.now() / 1000)),
                        type: "text",
                        text: { body: text },
                      },
                    ],
                  },
                },
              ],
            },
          ],
        }),
      });
      if (!response.ok) throw new Error(`Webhook returned HTTP ${response.status}`);
      if (target) onSelect(target.id);
      await onRefresh();
      onToast("Signed webhook delivered to POST /api/webhook");
    } catch (error) {
      onToast(error instanceof Error ? error.message : "Could not deliver the webhook.", "error");
    } finally {
      setSimulating(false);
    }
  }

  async function resetSandbox() {
    try {
      const response = await fetch("/api/demo/reset", { method: "POST" });
      if (!response.ok) throw new Error(`Reset failed (HTTP ${response.status})`);
      await onRefresh();
      onToast("Sandbox inbox re-seeded");
    } catch (error) {
      onToast(error instanceof Error ? error.message : "Reset failed.", "error");
    }
  }

  return (
    <section className="card flex min-w-0 flex-col overflow-hidden">
      <header className="flex items-center justify-between gap-2 border-b border-line px-3.5 py-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="relative grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-[#8b5cf6] to-[#6d28d9] text-[12px] font-bold text-white shadow-[0_6px_16px_-10px_rgba(109,40,217,0.8)]">
            {initials(inbox?.business.name ?? "Pixel & Palm Studio")}
            <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-green ring-2 ring-panel" />
          </div>
          <div className="min-w-0">
            <p className="truncate text-[13px] font-semibold leading-tight">{inbox?.business.name ?? "Pixel & Palm Studio"}</p>
            <p className="truncate text-[10.5px] text-faint">
              WhatsApp Business
              <span className="hidden sm:inline"> · {inbox?.business.displayPhone ?? "+234 802 555 0100"}</span>
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={simulateInbound}
            disabled={simulating}
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-2.5 py-1.5 text-[11px] font-semibold text-white transition hover:bg-primary-hover disabled:cursor-wait disabled:opacity-70"
            title="POST a Meta-formatted inbound payload to /api/webhook"
          >
            {simulating ? (
              <span className="h-3 w-3 animate-spin rounded-full border-[1.5px] border-white/40 border-t-white" />
            ) : (
              <svg viewBox="0 0 16 16" aria-hidden className="h-3 w-3" fill="currentColor">
                <path d="M9 1 3 9h3.2L6 15l6-8H8.8L9 1Z" />
              </svg>
            )}
            <span className="hidden sm:inline">Simulate inbound</span>
            <span className="sm:hidden">Simulate</span>
          </button>
          <button
            type="button"
            onClick={resetSandbox}
            className="grid h-7 w-7 place-items-center rounded-lg border border-line text-muted transition hover:border-line-strong hover:text-ink"
            title="Reset sandbox inbox"
            aria-label="Reset sandbox inbox"
          >
            <svg viewBox="0 0 16 16" aria-hidden className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.4">
              <path d="M3 8a5 5 0 1 0 1.6-3.7" strokeLinecap="round" />
              <path d="M3 2.5V5h2.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </div>
      </header>

      <div className="flex h-[27rem] min-h-0 flex-none sm:h-[32rem] lg:h-auto lg:flex-1">
        {/* Thread list */}
        <div
          className={cn(
            "w-full min-w-0 shrink-0 flex-col border-line sm:flex sm:w-[13.5rem] sm:border-r",
            open ? "hidden" : "flex",
          )}
        >
          <div className="flex items-center justify-between px-3 pb-1.5 pt-3">
            <span className="text-[9.5px] font-semibold uppercase tracking-[0.16em] text-faint">Inbox</span>
            <span className="text-[9.5px] tabular-nums text-faint">
              {inbox ? `${inbox.stats.unread} unread` : "…"}
            </span>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto pb-2">
            {inbox ? (
              conversations.map((conversation) => (
                <ThreadItem
                  key={conversation.id}
                  conversation={conversation}
                  active={conversation.id === selected?.id}
                  onSelect={() => {
                    onSelect(conversation.id);
                    onOpenChange(true);
                  }}
                />
              ))
            ) : (
              <div className="space-y-2 p-3">
                {[0, 1, 2, 3, 4].map((row) => (
                  <div key={row} className="flex animate-pulse items-center gap-2">
                    <div className="h-8 w-8 rounded-full bg-panel-raised" />
                    <div className="flex-1 space-y-1.5">
                      <div className="h-2 w-2/3 rounded bg-panel-raised" />
                      <div className="h-2 w-1/2 rounded bg-panel-raised/70" />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Thread */}
        <div className={cn("min-w-0 flex-1 flex-col", open ? "flex" : "hidden sm:flex")}>
          {selected ? (
            <>
              <div className="flex items-center gap-2 border-b border-line px-3 py-2.5">
                <button
                  type="button"
                  onClick={() => onOpenChange(false)}
                  className="grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-line text-muted transition hover:text-ink sm:hidden"
                  aria-label="Back to inbox"
                >
                  <svg viewBox="0 0 16 16" aria-hidden className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.6">
                    <path d="M10 3 5 8l5 5" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>
                <span
                  className={cn(
                    "grid h-7 w-7 shrink-0 place-items-center rounded-full bg-gradient-to-br text-[9.5px] font-semibold text-white",
                    avatarTone(selected.name),
                  )}
                >
                  {initials(selected.name)}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[12px] font-semibold leading-tight">{selected.name}</p>
                  <p className="truncate text-[10px] text-faint">{formatPhone(selected.phone)}</p>
                </div>
                <div className="hidden shrink-0 gap-1 md:flex">
                  {selected.tags.map((tag) => (
                    <span key={tag} className="rounded border border-line bg-panel px-1.5 py-0.5 text-[9.5px] text-muted">
                      {tag}
                    </span>
                  ))}
                </div>
              </div>

              <div
                ref={scrollRef}
                className="min-h-0 flex-1 space-y-1.5 overflow-y-auto px-3 py-3"
                style={{
                  backgroundImage:
                    "radial-gradient(circle at 1px 1px, rgba(124,58,237,0.10) 1px, transparent 0)",
                  backgroundSize: "18px 18px",
                  backgroundColor: "#fcfbfe",
                }}
              >
                {selected.messages.map((message, index) => {
                  const previous = selected.messages[index - 1];
                  const showDay = !previous || !sameDay(previous.timestamp, message.timestamp);
                  return (
                    <div key={message.id} className="space-y-1.5">
                      {showDay ? (
                        <div className="flex justify-center py-1">
                          <span className="rounded-md border border-line bg-panel/95 px-2 py-0.5 text-[9.5px] uppercase tracking-wide text-faint shadow-[0_1px_2px_rgba(17,24,39,0.03)]">
                            {formatDayLabel(message.timestamp)}
                          </span>
                        </div>
                      ) : null}
                      <MessageBubble message={message} />
                    </div>
                  );
                })}
                {selected.messages.length === 0 ? (
                  <p className="pt-8 text-center text-[11px] text-faint">No messages in this thread yet.</p>
                ) : null}
              </div>

              <form onSubmit={handleSend} className="border-t border-line p-2.5">
                <div className="flex items-center gap-2">
                  <input
                    value={draft}
                    onChange={(event) => setDraft(event.target.value)}
                    placeholder={`Message ${selected.name.split(" ")[0]}…`}
                    aria-label="Message text"
                    className="min-w-0 flex-1 rounded-xl border border-line bg-panel px-3 py-2 text-[12.5px] text-ink placeholder:text-faint focus:border-brand/60 focus:outline-none focus:ring-1 focus:ring-brand/30"
                  />
                  <button
                    type="submit"
                    disabled={!draft.trim() || sending}
                    className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-primary text-white transition hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-40"
                    aria-label="Send message"
                  >
                    {sending ? (
                      <span className="h-3.5 w-3.5 animate-spin rounded-full border-[1.5px] border-white/40 border-t-white" />
                    ) : (
                      <svg viewBox="0 0 20 20" aria-hidden className="h-4 w-4" fill="currentColor">
                        <path d="M2.4 9.6 17 3.3c.6-.2 1.1.3.9.9l-6.3 14.6c-.2.6-1.1.6-1.3 0l-2.3-5.6a.6.6 0 0 0-.4-.4L2.4 10.9c-.6-.2-.6-1.1 0-1.3Z" />
                      </svg>
                    )}
                  </button>
                </div>
                <p className="mt-1.5 px-0.5 text-[9.5px] text-faint">
                  Sends through <span className="font-mono text-muted">tools/call → send_text_message</span> on the MCP endpoint
                </p>
              </form>
            </>
          ) : (
            <div className="grid flex-1 place-items-center p-6 text-center">
              <p className="text-[12px] text-faint">Select a conversation to read the thread.</p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
