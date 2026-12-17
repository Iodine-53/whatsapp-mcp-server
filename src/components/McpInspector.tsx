"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { cn } from "@/lib/cn";
import { prettyBytes } from "@/lib/format";
import type { CatalogForClient } from "@/lib/mcp/catalog";
import { CodePane } from "@/components/ui/CodePane";
import { CopyButton } from "@/components/ui/CopyButton";

interface McpInspectorProps {
  tools: CatalogForClient[];
  authRequired: boolean;
  onMutated: () => Promise<void>;
  onToast: (message: string, tone?: "ok" | "error") => void;
}

interface CallResult {
  requestBody: string;
  responseBody: string;
  payloadBody: string | null;
  status: number;
  durationMs: number;
  bytes: number;
  ok: boolean;
}

const RESOURCE_URI = "whatsapp://conversations";

const WRITE_TOOLS = new Set(["send_text_message", "send_template_message", "mark_as_read"]);

/** Extracts and pretty-prints the tool payload carried in content[0].text. */
function decodePayload(raw: string): string | null {
  try {
    const parsed = JSON.parse(raw) as { result?: { content?: Array<{ text?: string }> } };
    const text = parsed.result?.content?.[0]?.text;
    if (typeof text !== "string") return null;
    try {
      return JSON.stringify(JSON.parse(text), null, 2);
    } catch {
      return null;
    }
  } catch {
    return null;
  }
}

function isErrorResponse(raw: string): boolean {
  try {
    const parsed = JSON.parse(raw) as { error?: unknown; result?: { isError?: boolean } };
    return Boolean(parsed.error) || parsed.result?.isError === true;
  } catch {
    return false;
  }
}

export function McpInspector({ tools, authRequired, onMutated, onToast }: McpInspectorProps) {
  const [selection, setSelection] = useState<string>(`tool:${tools[0]?.name ?? "list_conversations"}`);
  const [argsText, setArgsText] = useState(() => JSON.stringify(tools[0]?.example ?? {}, null, 2));
  const [argsError, setArgsError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<CallResult | null>(null);
  const [view, setView] = useState<"payload" | "wire">("wire");
  const [token, setToken] = useState("");
  const [origin, setOrigin] = useState<string | null>(null);
  const requestId = useRef(1);

  useEffect(() => {
    setOrigin(window.location.origin);
    if (authRequired) {
      const stored = window.localStorage.getItem("whatsapp-mcp-token");
      if (stored) setToken(stored);
    }
  }, [authRequired]);

  const isResource = selection.startsWith("resource:");
  const selectedTool = useMemo(
    () => tools.find((tool) => selection === `tool:${tool.name}`) ?? tools[0],
    [selection, tools],
  );

  const onSelectionChange = useCallback(
    (value: string) => {
      setSelection(value);
      setResult(null);
      setArgsError(null);
      if (value.startsWith("resource:")) {
        setArgsText("");
        return;
      }
      const tool = tools.find((candidate) => value === `tool:${candidate.name}`);
      setArgsText(JSON.stringify(tool?.example ?? {}, null, 2));
    },
    [tools],
  );

  function formatArgs() {
    try {
      setArgsText(JSON.stringify(JSON.parse(argsText), null, 2));
      setArgsError(null);
    } catch (error) {
      setArgsError(error instanceof Error ? error.message : "Invalid JSON");
    }
  }

  async function execute() {
    if (running) return;

    let params: Record<string, unknown>;
    if (isResource) {
      params = { uri: RESOURCE_URI };
    } else {
      try {
        const parsed = argsText.trim() ? JSON.parse(argsText) : {};
        if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
          throw new Error("Arguments must be a JSON object.");
        }
        params = parsed as Record<string, unknown>;
        setArgsError(null);
      } catch (error) {
        setArgsError(error instanceof Error ? error.message : "Invalid JSON");
        return;
      }
    }

    const body = {
      jsonrpc: "2.0" as const,
      id: requestId.current++,
      method: isResource ? "resources/read" : "tools/call",
      params: isResource ? params : { name: selectedTool?.name, arguments: params },
    };
    const requestBody = JSON.stringify(body, null, 2);

    setRunning(true);
    const started = performance.now();
    try {
      if (authRequired && token) window.localStorage.setItem("whatsapp-mcp-token", token);
      const response = await fetch("/mcp", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
          ...(authRequired && token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: requestBody,
      });
      const raw = await response.text();
      const durationMs = Math.round(performance.now() - started);

      let pretty = raw;
      try {
        pretty = JSON.stringify(JSON.parse(raw), null, 2);
      } catch {
        // Non-JSON body: show it verbatim.
      }

      const payloadBody = decodePayload(raw);
      const toolError = isErrorResponse(raw);
      const ok = response.ok && !toolError;
      setResult({
        requestBody,
        responseBody: pretty,
        payloadBody,
        status: response.status,
        durationMs,
        bytes: new TextEncoder().encode(raw).length,
        ok,
      });
      setView(payloadBody ? "payload" : "wire");

      if (!response.ok) {
        if (response.status === 401) onToast("401 Unauthorized — this deployment requires a bearer token.", "error");
        else onToast(`MCP endpoint returned HTTP ${response.status}`, "error");
      } else if (WRITE_TOOLS.has(selectedTool?.name ?? "") && !toolError) {
        await onMutated();
      }
      if (toolError) onToast("The tool returned an error. See the response pane.", "error");
    } catch (error) {
      const durationMs = Math.round(performance.now() - started);
      setResult({
        requestBody,
        responseBody: `Network error: ${error instanceof Error ? error.message : String(error)}`,
        payloadBody: null,
        status: 0,
        durationMs,
        bytes: 0,
        ok: false,
      });
      onToast("Could not reach the MCP endpoint.", "error");
    } finally {
      setRunning(false);
    }
  }

  const endpoint = `${origin ?? "https://your-app.vercel.app"}/mcp`;
  const configSnippet = useMemo(
    () =>
      JSON.stringify(
        {
          mcpServers: {
            whatsapp: {
              type: "http",
              url: endpoint,
              ...(authRequired ? { headers: { Authorization: "Bearer <MCP_AUTH_TOKEN>" } } : {}),
            },
          },
        },
        null,
        2,
      ),
    [endpoint, authRequired],
  );

  const responseView = result ? (view === "payload" && result.payloadBody ? result.payloadBody : result.responseBody) : "";

  return (
    <section className="card flex min-w-0 flex-col overflow-hidden">
      <header className="flex items-center justify-between gap-2 border-b border-line px-3.5 py-3">
        <div className="flex min-w-0 items-center gap-2">
          <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-brand/20 bg-brand-soft text-brand-deep">
            <svg viewBox="0 0 16 16" aria-hidden className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.5">
              <path d="M2 4.5h12M2 8h12M2 11.5h7" strokeLinecap="round" />
            </svg>
          </span>
          <div className="min-w-0">
            <h2 className="text-[13px] font-semibold leading-tight">MCP Inspector</h2>
            <p className="truncate text-[10.5px] text-faint">JSON-RPC 2.0 · Streamable HTTP</p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <code className="hidden rounded-md border border-line bg-panel-soft px-1.5 py-1 font-mono text-[10px] text-muted sm:block">
            POST /mcp
          </code>
          <CopyButton value={configSnippet} label="mcp.json" copiedLabel="Copied config" title="Copy the MCP client config" />
        </div>
      </header>

      <div className="flex min-h-0 flex-col gap-1.5 p-3.5">
        <div className="flex items-center gap-2">
          <div className="relative min-w-0 flex-1">
            <select
              value={selection}
              onChange={(event) => onSelectionChange(event.target.value)}
              aria-label="MCP method and tool"
              className="w-full appearance-none rounded-lg border border-line bg-panel px-2.5 py-2 pr-8 font-mono text-[12px] text-ink focus:border-brand/60 focus:outline-none focus:ring-1 focus:ring-brand/30"
            >
              <optgroup label="tools/call">
                {tools.map((tool) => (
                  <option key={tool.name} value={`tool:${tool.name}`}>
                    {tool.name}
                  </option>
                ))}
              </optgroup>
              <optgroup label="resources/read">
                <option value={`resource:${RESOURCE_URI}`}>whatsapp://conversations</option>
              </optgroup>
            </select>
            <svg
              viewBox="0 0 16 16"
              aria-hidden
              className="pointer-events-none absolute right-2.5 top-1/2 h-3 w-3 -translate-y-1/2 text-faint"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
            >
              <path d="M4 6l4 4 4-4" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>
          <span
            className={cn(
              "shrink-0 rounded-md border px-1.5 py-1 text-[9.5px] font-semibold uppercase tracking-wide",
              isResource
                ? "border-green/30 bg-green-soft text-green-deep"
                : selectedTool && WRITE_TOOLS.has(selectedTool.name)
                  ? "border-amber/25 bg-amber-soft text-amber"
                  : "border-line bg-panel-soft text-muted",
            )}
          >
            {isResource ? "resource" : selectedTool && WRITE_TOOLS.has(selectedTool.name) ? "writes" : "read-only"}
          </span>
        </div>

        <p className="line-clamp-1 min-h-[16px] text-[11px] leading-snug text-muted">
          {isResource
            ? "Read the whatsapp://conversations resource: a JSON summary of every active thread."
            : selectedTool?.description}
        </p>

        {authRequired ? (
          <input
            value={token}
            onChange={(event) => setToken(event.target.value)}
            placeholder="Bearer token (MCP_AUTH_TOKEN)"
            className="w-full rounded-lg border border-line bg-panel px-2.5 py-1.5 font-mono text-[11px] text-ink placeholder:text-faint focus:border-brand/60 focus:outline-none"
          />
        ) : null}

        <div className={cn("rounded-xl border bg-panel-soft", argsError ? "border-rose/50" : "border-line")}>
          <div className="flex items-center justify-between border-b border-line px-3 py-1.5">
            <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-faint">
              {isResource ? "params" : "arguments"}
            </span>
            {isResource ? (
              <span className="font-mono text-[10.5px] text-muted">{`{ "uri": "${RESOURCE_URI}" }`}</span>
            ) : (
              <button
                type="button"
                onClick={formatArgs}
                className="rounded border border-line px-1.5 py-0.5 text-[10px] text-muted transition hover:text-ink"
              >
                Format
              </button>
            )}
          </div>
          {isResource ? (
            <div className="px-3 py-3 text-[11px] text-faint">No arguments — the resource URI is sent as the parameter.</div>
          ) : (
            <textarea
              value={argsText}
              onChange={(event) => {
                setArgsText(event.target.value);
                setArgsError(null);
              }}
              onKeyDown={(event) => {
                if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
                  event.preventDefault();
                  void execute();
                }
              }}
              spellCheck={false}
              rows={4}
              aria-label="JSON arguments"
              className="block w-full resize-none bg-transparent px-3 py-2 font-mono text-[11.5px] leading-[1.6] text-ink outline-none"
            />
          )}
        </div>
        {argsError ? <p className="-mt-1 text-[10.5px] text-rose">{argsError}</p> : null}

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={execute}
            disabled={running}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-primary px-3 py-2 text-[12px] font-semibold text-white transition hover:bg-primary-hover disabled:cursor-wait disabled:opacity-75"
          >
            {running ? (
              <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/30 border-t-white" />
            ) : (
              <svg viewBox="0 0 16 16" aria-hidden className="h-3.5 w-3.5" fill="currentColor">
                <path d="M4 2.5 13 8l-9 5.5v-11Z" />
              </svg>
            )}
            {running ? "Calling…" : "Execute MCP call"}
          </button>
          {result ? (
            <div className="hidden shrink-0 items-center gap-1 text-[10px] sm:flex">
              <span
                className={cn(
                  "rounded-md border px-1.5 py-0.5 font-mono font-semibold",
                  result.ok ? "border-green/30 bg-green-soft text-green-deep" : "border-rose/30 bg-rose-soft text-rose",
                )}
              >
                {result.status || "ERR"}
              </span>
              <span className="rounded-md border border-line bg-panel-soft px-1.5 py-0.5 font-mono text-muted">
                {result.durationMs} ms
              </span>
            </div>
          ) : (
            <span className="hidden shrink-0 text-[10px] text-faint sm:block">⌘↵</span>
          )}
        </div>

        {result ? (
          <div className="-mt-1 flex flex-wrap items-center gap-1.5 text-[10px] sm:hidden">
            <span
              className={cn(
                "rounded-md border px-1.5 py-0.5 font-mono font-semibold",
                result.ok ? "border-green/30 bg-green-soft text-green-deep" : "border-rose/30 bg-rose-soft text-rose",
              )}
            >
              {result.status || "ERR"} {result.ok ? "OK" : "ERROR"}
            </span>
            <span className="rounded-md border border-line bg-panel-soft px-1.5 py-0.5 font-mono text-muted">
              {result.durationMs} ms
            </span>
            <span className="rounded-md border border-line bg-panel-soft px-1.5 py-0.5 font-mono text-muted">
              {prettyBytes(result.bytes)}
            </span>
          </div>
        ) : null}

        <CodePane
          title="Request"
          badge={`${isResource ? "resources/read" : "tools/call"} → POST /mcp`}
          code={result?.requestBody ?? ""}
          empty="Execute a call to see the JSON-RPC request sent to /mcp."
          heightClass="h-24"
        />
        <CodePane
          title="Response"
          badge={result ? `${result.ok ? "200" : result.status} · ${result.durationMs} ms · ${prettyBytes(result.bytes)}` : undefined}
          code={responseView}
          empty="The live JSON-RPC response lands here — no mocks."
          heightClass="h-[7.25rem]"
          actions={
            result?.payloadBody ? (
              <div className="flex rounded border border-line bg-panel p-0.5">
                {(
                  [
                    ["payload", "Payload"],
                    ["wire", "Wire"],
                  ] as Array<["payload" | "wire", string]>
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setView(value)}
                    className={cn(
                      "rounded px-1.5 py-0.5 text-[10px] font-medium transition",
                      view === value ? "bg-brand-soft text-brand-deep" : "text-faint hover:text-muted",
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
            ) : null
          }
        />
      </div>
    </section>
  );
}
