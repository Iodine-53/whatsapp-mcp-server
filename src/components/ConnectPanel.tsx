"use client";

import { useEffect, useMemo, useState } from "react";

import { cn } from "@/lib/cn";
import { CodePane } from "@/components/ui/CodePane";

interface ConnectPanelProps {
  authRequired: boolean;
  mode: "live" | "sandbox";
  businessName: string;
}

type Tab = "config" | "claude" | "codex";

const TABS: Array<[Tab, string]> = [
  ["config", "mcp.json"],
  ["claude", "Claude Code"],
  ["codex", "Codex"],
];

/**
 * The "use this from your own assistant" card: the exact config for the three
 * clients a reviewer is most likely to have open, built from the real origin.
 */
export function ConnectPanel({ authRequired, mode, businessName }: ConnectPanelProps) {
  const [origin, setOrigin] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("config");

  useEffect(() => setOrigin(window.location.origin), []);

  const endpoint = `${origin ?? "https://your-app.vercel.app"}/mcp`;

  const snippets = useMemo(() => {
    const headers = authRequired ? { Authorization: "Bearer <MCP_AUTH_TOKEN>" } : undefined;
    const config = JSON.stringify(
      { mcpServers: { whatsapp: { type: "http", url: endpoint, ...(headers ? { headers } : {}) } } },
      null,
      2,
    );
    const claude = authRequired
      ? `claude mcp add --transport http whatsapp ${endpoint} \\\n  --header "Authorization: Bearer <MCP_AUTH_TOKEN>"`
      : `claude mcp add --transport http whatsapp ${endpoint}`;
    const codex = authRequired
      ? `codex mcp add whatsapp --url ${endpoint} \\\n  --bearer-token-env-var MCP_AUTH_TOKEN`
      : `codex mcp add whatsapp --url ${endpoint}`;
    return { config, claude, codex } as Record<Tab, string>;
  }, [endpoint, authRequired]);

  return (
    <section className="card mt-4 grid gap-4 p-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-[13px] font-semibold">Connect a client</h2>
          <span className="rounded-md border border-line bg-panel-soft px-1.5 py-0.5 font-mono text-[10px] text-muted">
            Streamable HTTP
          </span>
          {mode === "live" ? (
            <span className="rounded-md border border-green/30 bg-green-soft px-1.5 py-0.5 text-[10px] font-semibold text-green-deep">
              sends for real
            </span>
          ) : (
            <span className="rounded-md border border-line-strong bg-panel-soft px-1.5 py-0.5 text-[10px] font-semibold text-muted">
              sandbox inbox
            </span>
          )}
        </div>
        <p className="mt-1 text-[11px] leading-relaxed text-muted">
          Any MCP client that speaks Streamable HTTP can use this endpoint — no SDK, no local process. Paste the config, then ask:
          <span className="text-ink/90"> “what WhatsApp messages came in today?”</span>
        </p>

        <div className="mt-2.5 flex items-center gap-1">
          {TABS.map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => setTab(value)}
              className={cn(
                "rounded-md px-2 py-1 text-[10.5px] font-medium transition",
                tab === value ? "bg-brand-soft text-brand-deep" : "border border-transparent text-faint hover:text-muted",
              )}
            >
              {label}
            </button>
          ))}
        </div>
        <CodePane
          title={tab === "config" ? "MCP client config" : tab === "claude" ? "Claude Code CLI" : "Codex CLI"}
          language={tab === "config" ? "json" : "bash"}
          code={snippets[tab]}
          maxHeightClass="max-h-44"
        />
        <p className="mt-1.5 text-[10px] text-faint">
          Endpoint <code className="font-mono text-muted">{endpoint}</code>
          {authRequired ? " · Bearer token required" : " · open in this demo, set MCP_AUTH_TOKEN to lock it"}
        </p>
      </div>

      <div className="min-w-0 rounded-xl border border-line bg-panel-soft/70 p-3">
        <p className="text-[9.5px] font-semibold uppercase tracking-[0.16em] text-faint">What a reviewer sees</p>
        <ol className="mt-2 space-y-2.5">
          {[
            ["Ask for the inbox", "list_conversations returns threads with unread counts and previews."],
            ["Read one thread", "get_messages by E.164 number; search_messages for “invoice” across all threads."],
            ["Reply", "send_text_message writes to the inbox — or to a real phone in live mode."],
            ["Watch it land", `The ${mode === "live" ? "real" : "sandbox"} inbox for ${businessName} updates on the left.`],
          ].map(([title, body], index) => (
            <li key={title} className="flex gap-2.5">
              <span className="mt-0.5 grid h-4.5 w-4.5 shrink-0 place-items-center rounded-full border border-brand/20 bg-brand-soft text-[9.5px] font-semibold text-brand-deep">
                {index + 1}
              </span>
              <span className="min-w-0">
                <span className="block text-[11px] font-medium text-ink">{title}</span>
                <span className="block text-[10.5px] leading-snug text-muted">{body}</span>
              </span>
            </li>
          ))}
        </ol>
        <div className="mt-3 flex flex-wrap gap-1.5 text-[9.5px] text-faint">
          <span className="rounded border border-line px-1.5 py-0.5">6 tools</span>
          <span className="rounded border border-line px-1.5 py-0.5">1 resource</span>
          <span className="rounded border border-line px-1.5 py-0.5">HMAC webhook</span>
          <span className="rounded border border-line px-1.5 py-0.5">Zod schemas</span>
        </div>
      </div>
    </section>
  );
}
