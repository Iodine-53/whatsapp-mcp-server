"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { cn } from "@/lib/cn";
import type { InboxPayload } from "@/lib/inbox";
import type { CatalogForClient } from "@/lib/mcp/catalog";
import { ChatSimulator } from "@/components/ChatSimulator";
import { ConnectPanel } from "@/components/ConnectPanel";
import { DocsPanel } from "@/components/DocsPanel";
import { McpInspector } from "@/components/McpInspector";

interface PlaygroundProps {
  tools: CatalogForClient[];
  mode: "live" | "sandbox";
  authRequired: boolean;
  businessName: string;
}

type Toast = { id: number; message: string; tone: "ok" | "error" };

function Logo() {
  return (
    <span className="relative grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-[#8b5cf6] to-[#6d28d9] shadow-[0_1px_0_rgba(255,255,255,0.25)_inset,0_8px_20px_-10px_rgba(109,40,217,0.7)]">
      <svg viewBox="0 0 24 24" aria-hidden className="h-5 w-5 text-white" fill="currentColor">
        <path d="M12 3.5c-4.7 0-8.5 3.4-8.5 7.6 0 2.3 1.1 4.3 2.9 5.7l-.7 3.3 3.4-1.7c.9.3 1.9.4 2.9.4 4.7 0 8.5-3.4 8.5-7.6S16.7 3.5 12 3.5Zm-3.4 7.9a1.1 1.1 0 1 1 0-2.2 1.1 1.1 0 0 1 0 2.2Zm3.4 0a1.1 1.1 0 1 1 0-2.2 1.1 1.1 0 0 1 0 2.2Zm3.4 0a1.1 1.1 0 1 1 0-2.2 1.1 1.1 0 0 1 0 2.2Z" />
      </svg>
      <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-green ring-2 ring-panel" />
    </span>
  );
}

function ModeBadge({ mode }: { mode: "live" | "sandbox" }) {
  const live = mode === "live";
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10.5px] font-semibold",
        live ? "border-green/30 bg-green-soft text-green-deep" : "border-line-strong bg-panel-soft text-muted",
      )}
      title={live ? "WhatsApp Cloud API credentials are configured" : "No Meta credentials: the inbox is an in-memory sandbox"}
    >
      <span className={cn("h-1.5 w-1.5 rounded-full", live ? "bg-green" : "bg-[#94a3b8] animate-pulse-soft")} />
      {live ? "Live · Meta Cloud API" : "Demo sandbox"}
    </span>
  );
}

export function Playground({ tools, mode, authRequired, businessName }: PlaygroundProps) {
  const [tab, setTab] = useState<"playground" | "docs">("playground");
  const [inbox, setInbox] = useState<InboxPayload | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [threadOpen, setThreadOpen] = useState(true);
  const [toast, setToast] = useState<Toast | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((message: string, tone: "ok" | "error" = "ok") => {
    setToast({ id: Date.now(), message, tone });
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 3400);
  }, []);

  useEffect(
    () => () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
    },
    [],
  );

  const refresh = useCallback(async () => {
    try {
      const response = await fetch("/api/conversations", { cache: "no-store" });
      if (!response.ok) return;
      const data = (await response.json()) as InboxPayload;
      setInbox(data);
      setSelectedId((current) => current ?? data.conversations[0]?.id ?? null);
    } catch {
      // The polling loop retries; a transient failure should not break the UI.
    }
  }, []);

  useEffect(() => {
    void refresh();
    const interval = setInterval(() => void refresh(), 6_000);
    return () => clearInterval(interval);
  }, [refresh]);

  const sendMessage = useCallback(
    async (phone: string, text: string): Promise<{ ok: boolean; error?: string }> => {
      try {
        const response = await fetch("/mcp", {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: Date.now(),
            method: "tools/call",
            params: { name: "send_text_message", arguments: { to: phone, text } },
          }),
        });
        const payload = (await response.json()) as {
          error?: { message?: string };
          result?: { isError?: boolean; content?: Array<{ text?: string }> };
        };
        if (!response.ok) return { ok: false, error: payload.error?.message ?? `HTTP ${response.status}` };
        if (payload.result?.isError) {
          return { ok: false, error: payload.result.content?.[0]?.text ?? "The MCP tool returned an error." };
        }
        return { ok: true };
      } catch (error) {
        return { ok: false, error: error instanceof Error ? error.message : "Could not reach /mcp" };
      }
    },
    [],
  );

  const unread = inbox?.stats.unread ?? 0;

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-30 border-b border-line bg-panel/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1200px] flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5 sm:py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <Logo />
            <div className="min-w-0">
              <h1 className="truncate text-[14px] font-semibold leading-tight tracking-[-0.01em] text-ink">WhatsApp MCP Server</h1>
              <p className="truncate text-[10.5px] text-faint">Remote Model Context Protocol · Streamable HTTP</p>
            </div>
          </div>

          <div className="ml-auto flex items-center gap-2">
            <ModeBadge mode={mode} />
            <div className="flex rounded-lg border border-line bg-panel-soft p-0.5">
              {(
                [
                  ["playground", "Playground"],
                  ["docs", "Docs"],
                ] as Array<["playground" | "docs", string]>
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setTab(value)}
                  className={cn(
                    "rounded-md px-2.5 py-1 text-[11.5px] font-medium transition",
                    tab === value ? "bg-brand text-white shadow-sm" : "text-muted hover:text-ink",
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1200px] flex-1 px-4 pb-8 pt-3">
        {tab === "playground" ? (
          <>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-ink">
                  Talk to WhatsApp from an AI client
                </h2>
                <p className="mt-0.5 max-w-[62ch] text-[11.5px] leading-relaxed text-muted">
                  Six MCP tools over one endpoint. Send a message in the chat below and it travels as a real{" "}
                  <code className="font-mono text-ink/90">tools/call</code> to{" "}
                  <code className="font-mono text-ink/90">/mcp</code> — no mocks anywhere in this page.
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1.5 text-[10px]">
                <span className="rounded-md border border-line bg-panel px-2 py-1 text-muted shadow-[0_1px_2px_rgba(17,24,39,0.03)]">
                  {tools.length} tools
                </span>
                <span className="rounded-md border border-line bg-panel px-2 py-1 text-muted shadow-[0_1px_2px_rgba(17,24,39,0.03)]">
                  {inbox ? `${inbox.stats.conversations} threads` : "…"}
                </span>
                <span className="rounded-md border border-line bg-panel px-2 py-1 text-muted shadow-[0_1px_2px_rgba(17,24,39,0.03)]">
                  {unread} unread
                </span>
              </div>
            </div>

            <div className="mt-3 grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1.12fr)_minmax(0,1fr)]">
              <ChatSimulator
                inbox={inbox}
                selectedId={selectedId}
                open={threadOpen}
                onSelect={setSelectedId}
                onOpenChange={setThreadOpen}
                onRefresh={refresh}
                onSend={sendMessage}
                onToast={showToast}
              />
              <McpInspector tools={tools} authRequired={authRequired} onMutated={refresh} onToast={showToast} />
            </div>

            <ConnectPanel authRequired={authRequired} mode={mode} businessName={businessName} />
          </>
        ) : (
          <DocsPanel tools={tools} mode={mode} authRequired={authRequired} />
        )}
      </main>

      <footer className="border-t border-line bg-panel/60">
        <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-2 px-4 py-3 text-[10px] text-faint">
          <p>
            Next.js App Router · MCP TypeScript SDK · Zod · Tailwind — deployable to Vercel&apos;s free tier.
          </p>
          <p className="font-mono">
            POST /mcp · GET /api/webhook · GET /api/status
          </p>
        </div>
      </footer>

      {toast ? (
        <div
          role="status"
          aria-live="polite"
          className={cn(
            "fixed bottom-5 left-1/2 z-50 -translate-x-1/2 animate-fade-up rounded-xl border px-3.5 py-2 text-[11.5px] font-medium shadow-2xl backdrop-blur",
            toast.tone === "ok"
              ? "border-green/30 bg-panel/95 text-green-deep shadow-[0_10px_30px_-14px_rgba(21,128,61,0.55)]"
              : "border-rose/30 bg-panel/95 text-rose shadow-[0_10px_30px_-14px_rgba(220,38,38,0.45)]",
          )}
        >
          {toast.message}
        </div>
      ) : null}
    </div>
  );
}
