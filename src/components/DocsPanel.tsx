import { cn } from "@/lib/cn";
import type { CatalogForClient } from "@/lib/mcp/catalog";
import { CodePane } from "@/components/ui/CodePane";

interface DocsPanelProps {
  tools: CatalogForClient[];
  mode: "live" | "sandbox";
  authRequired: boolean;
}

const ENV_VARS: Array<{ name: string; required: string; purpose: string }> = [
  {
    name: "WHATSAPP_ACCESS_TOKEN",
    required: "Live mode",
    purpose: "Meta system-user token with whatsapp_business_messaging. Present with the phone number id it switches every send tool to the real Cloud API.",
  },
  {
    name: "WHATSAPP_PHONE_NUMBER_ID",
    required: "Live mode",
    purpose: "The “Phone number ID” from Meta → WhatsApp → API Setup. Used in the Graph URL /v21.0/{id}/messages.",
  },
  {
    name: "WHATSAPP_APP_SECRET",
    required: "Recommended",
    purpose: "Verifies X-Hub-Signature-256 on POST /api/webhook with HMAC-SHA256. Unset means unsigned payloads are accepted (sandbox only).",
  },
  {
    name: "WHATSAPP_VERIFY_TOKEN",
    required: "Optional",
    purpose: "Echoed back during Meta's hub.challenge handshake. Defaults to whatsapp-mcp-demo.",
  },
  {
    name: "MCP_AUTH_TOKEN",
    required: "Optional",
    purpose: "When set, every call to POST /mcp must send Authorization: Bearer <token>. Leave unset to keep the public demo open.",
  },
];

const ARCHITECTURE_LABEL_CLASS = "fill-[#6b7280] text-[9px] uppercase tracking-[0.12em]";

const NODE_TITLE = "fill-[#111827] text-[12px] font-semibold";
const NODE_SUBTITLE = "fill-[#4b5563] text-[10px]";
const NODE_MONO = "fill-[#6b7280] text-[9.5px] font-mono";

function ArchitectureDiagram() {
  return (
    <svg
      viewBox="0 0 740 268"
      role="img"
      aria-label="MCP client sends JSON-RPC to the MCP server, which reads and writes the conversation store; WhatsApp users reach the store through the Meta Cloud API and the signed webhook."
      className="h-auto w-full"
    >
      <defs>
        <marker id="arrow-brand" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M 0 0 L 10 5 L 0 10 z" fill="#7c3aed" />
        </marker>
        <marker id="arrow-green" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M 0 0 L 10 5 L 0 10 z" fill="#16a34a" />
        </marker>
        <filter id="node-shadow" x="-20%" y="-20%" width="140%" height="170%">
          <feDropShadow dx="0" dy="2" stdDeviation="3" floodColor="#4c1d95" floodOpacity="0.09" />
        </filter>
      </defs>

      {/* Lane 1: AI client → MCP server → store */}
      <g>
        <rect x="10" y="22" width="196" height="74" rx="12" fill="#ffffff" stroke="#e4e1ef" filter="url(#node-shadow)" />
        <circle cx="27" cy="42" r="3" fill="#7c3aed" />
        <text x="38" y="46" className={NODE_TITLE}>MCP client</text>
        <text x="26" y="63" className={NODE_SUBTITLE}>Claude · Cursor · Codex</text>
        <text x="26" y="80" className={NODE_MONO}>tools/call · resources/read</text>

        <line x1="210" y1="59" x2="266" y2="59" stroke="#7c3aed" strokeWidth="1.4" markerEnd="url(#arrow-brand)" />
        <text x="212" y="50" className={ARCHITECTURE_LABEL_CLASS}>JSON-RPC</text>

        <rect x="270" y="22" width="200" height="74" rx="12" fill="#f7f3ff" stroke="#ddd6fe" filter="url(#node-shadow)" />
        <text x="286" y="46" className="fill-[#4c1d95] text-[12px] font-semibold">POST /mcp</text>
        <text x="286" y="63" className={NODE_SUBTITLE}>MCP server · Next.js route</text>
        <text x="286" y="80" className={NODE_MONO}>Streamable HTTP · stateless</text>

        <line x1="474" y1="59" x2="530" y2="59" stroke="#7c3aed" strokeWidth="1.4" markerEnd="url(#arrow-brand)" />
        <text x="476" y="50" className={ARCHITECTURE_LABEL_CLASS}>tool</text>

        <rect x="534" y="22" width="196" height="74" rx="12" fill="#ffffff" stroke="#e4e1ef" filter="url(#node-shadow)" />
        <text x="550" y="46" className={NODE_TITLE}>Conversation store</text>
        <text x="550" y="63" className={NODE_SUBTITLE}>threads · messages · statuses</text>
        <text x="550" y="80" className={NODE_MONO}>in-memory · swappable</text>
      </g>

      {/* Vertical link between lanes */}
      <g>
        <line x1="612" y1="96" x2="612" y2="164" stroke="#7c3aed" strokeWidth="1.4" markerEnd="url(#arrow-brand)" />
        <line x1="630" y1="164" x2="630" y2="96" stroke="#16a34a" strokeWidth="1.4" strokeDasharray="4 3" markerEnd="url(#arrow-green)" />
        <text x="640" y="126" className={ARCHITECTURE_LABEL_CLASS}>ingest</text>
        <text x="640" y="142" className={ARCHITECTURE_LABEL_CLASS}>read</text>
      </g>

      {/* Lane 2: WhatsApp user → Meta → webhook */}
      <g>
        <rect x="10" y="164" width="196" height="74" rx="12" fill="#f0fdf4" stroke="#bbf7d0" filter="url(#node-shadow)" />
        <circle cx="27" cy="184" r="3" fill="#16a34a" />
        <text x="38" y="188" className="fill-[#14532d] text-[12px] font-semibold">WhatsApp user</text>
        <text x="26" y="205" className={NODE_SUBTITLE}>sends a message</text>
        <text x="26" y="222" className={NODE_MONO}>+234 803 555 0142</text>

        <line x1="210" y1="201" x2="266" y2="201" stroke="#16a34a" strokeWidth="1.4" markerEnd="url(#arrow-green)" />
        <text x="212" y="192" className={ARCHITECTURE_LABEL_CLASS}>message</text>

        <rect x="270" y="164" width="200" height="74" rx="12" fill="#ffffff" stroke="#e4e1ef" filter="url(#node-shadow)" />
        <text x="286" y="188" className={NODE_TITLE}>Meta Cloud API</text>
        <text x="286" y="205" className={NODE_SUBTITLE}>WhatsApp Business account</text>
        <text x="286" y="222" className={NODE_MONO}>entry[].changes[].value</text>

        <line x1="474" y1="201" x2="530" y2="201" stroke="#16a34a" strokeWidth="1.4" markerEnd="url(#arrow-green)" />
        <text x="476" y="192" className={ARCHITECTURE_LABEL_CLASS}>webhook</text>

        <rect x="534" y="164" width="196" height="74" rx="12" fill="#ffffff" stroke="#e4e1ef" filter="url(#node-shadow)" />
        <text x="550" y="188" className={NODE_TITLE}>POST /api/webhook</text>
        <text x="550" y="205" className={NODE_SUBTITLE}>HMAC-SHA256 verified</text>
        <text x="550" y="222" className={NODE_MONO}>messages · statuses</text>
      </g>
    </svg>
  );
}

export function DocsPanel({ tools, mode, authRequired }: DocsPanelProps) {
  const curlBase = "http://localhost:3000";
  const toolsListCurl = `curl -s ${curlBase}/mcp \\
  -H 'Content-Type: application/json' \\
  -H 'Accept: application/json, text/event-stream' \\
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'`;

  const callCurl = `curl -s ${curlBase}/mcp \\
  -H 'Content-Type: application/json' \\
  -H 'Accept: application/json, text/event-stream' \\
  -d '{"jsonrpc":"2.0","id":2,"method":"tools/call",
       "params":{"name":"list_conversations",
                 "arguments":{"limit":3,"unread_only":true}}}'`;

  const webhookCurl = `# Meta's subscription handshake
curl "${curlBase}/api/webhook?hub.mode=subscribe&hub.verify_token=whatsapp-mcp-demo&hub.challenge=test-123"

# A signed inbound message (same payload the UI button sends)
curl -X POST ${curlBase}/api/webhook \\
  -H 'Content-Type: application/json' \\
  -d '{"object":"whatsapp_business_account","entry":[{"changes":[{"field":"messages","value":{"messaging_product":"whatsapp","metadata":{"phone_number_id":"demo"},"contacts":[{"profile":{"name":"Amara Okonkwo"},"wa_id":"2348035550142"}],"messages":[{"from":"2348035550142","id":"wamid.demo.1","timestamp":"1734537000","type":"text","text":{"body":"Hello from Meta"}}]}}]}]}'`;

  return (
    <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
      <div className="flex min-w-0 flex-col gap-4">
        <section className="card p-4">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-[13px] font-semibold">How it works</h2>
            <span className="rounded-md border border-line bg-panel-soft px-1.5 py-0.5 text-[10px] text-muted">
              {mode === "live" ? "Meta Cloud API · live" : "Demo sandbox · in-memory"}
            </span>
          </div>
          <p className="mt-2 text-[11.5px] leading-relaxed text-muted">
            One Next.js app serves three surfaces: an MCP server at{" "}
            <code className="font-mono text-ink">/api/mcp</code> (published as <code className="font-mono text-ink">/mcp</code>) that AI
            clients connect to, a Meta webhook at <code className="font-mono text-ink">/api/webhook</code> that keeps the inbox in sync,
            and this playground. A call from Claude, Cursor or Codex and a click in the inspector travel the same code path.
          </p>
          <div className="mt-3 overflow-hidden rounded-xl border border-line bg-panel-soft p-2">
            <ArchitectureDiagram />
          </div>
          <ul className="mt-3 space-y-1.5 text-[11px] leading-relaxed text-muted">
            <li>
              <span className="text-brand">▪</span> Screenshot a tool call: the request and response panes show the real JSON-RPC that
              left the browser.
            </li>
            <li>
              <span className="text-brand">▪</span> Sends go to the Meta Graph API when credentials exist; the sandbox never leaves
              this server.
            </li>
            <li>
              <span className="text-brand">▪</span> Webhook receipts update delivery ticks, so the chat panel mirrors WhatsApp state.
            </li>
          </ul>
        </section>

        <section className="card p-4">
          <h2 className="text-[13px] font-semibold">Tool reference</h2>
          <p className="mt-1 text-[11px] text-muted">
            {tools.length} tools, each with a Zod schema, MCP annotations and a description written for a model to read.
          </p>
          <div className="mt-2 divide-y divide-line">
            {tools.map((tool) => {
              const readOnly = tool.annotations.readOnlyHint === true;
              return (
                <div key={tool.name} className="py-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <code className="font-mono text-[11.5px] font-semibold text-ink">{tool.name}</code>
                    <span
                      className={cn(
                        "rounded border px-1.5 py-0.5 text-[9.5px] font-semibold uppercase tracking-wide",
                        readOnly ? "border-line bg-panel-soft text-muted" : "border-amber/25 bg-amber-soft text-amber",
                      )}
                    >
                      {readOnly ? "read-only" : "writes"}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-muted">{tool.description}</p>
                  <details className="group mt-1.5">
                    <summary className="cursor-pointer list-none text-[10px] text-faint transition hover:text-muted">
                      input schema ▾
                    </summary>
                    <pre className="mt-1.5 max-h-52 overflow-auto rounded-lg border border-line bg-panel-soft px-2.5 py-2 font-mono text-[10px] leading-[1.6] text-muted">
                      {JSON.stringify(tool.inputSchema, null, 2)}
                    </pre>
                  </details>
                </div>
              );
            })}
          </div>
          <div className="mt-2 rounded-lg border border-line bg-panel-soft px-2.5 py-2">
            <p className="text-[10.5px] text-muted">
              Resource <code className="font-mono text-ink">whatsapp://conversations</code> — application/json summary of every active
              thread.
            </p>
          </div>
        </section>
      </div>

      <div className="flex min-w-0 flex-col gap-4">
        <section className="card p-4">
          <h2 className="text-[13px] font-semibold">Run it locally</h2>
          <p className="mt-1 text-[11px] text-muted">Node 18+ and npm. No database, no paid service.</p>
          <div className="mt-2 space-y-2">
            <CodePane title="Terminal" language="bash" code={`npm install\nnpm run dev\n# open http://localhost:3000`} maxHeightClass="max-h-32" />
            <CodePane title="tools/list" language="bash" code={toolsListCurl} maxHeightClass="max-h-40" />
            <CodePane title="tools/call" language="bash" code={callCurl} maxHeightClass="max-h-40" />
            <CodePane title="webhook" language="bash" code={webhookCurl} maxHeightClass="max-h-56" />
          </div>
        </section>

        <section className="card p-4">
          <h2 className="text-[13px] font-semibold">Environment</h2>
          <p className="mt-1 text-[11px] text-muted">
            {authRequired ? "This deployment requires a bearer token on /mcp." : "Nothing set = demo sandbox mode."} Copy{" "}
            <code className="font-mono text-ink">.env.example</code> to <code className="font-mono text-ink">.env.local</code>.
          </p>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full min-w-[26rem] border-collapse text-left text-[10.5px]">
              <thead>
                <tr className="text-[9.5px] uppercase tracking-wide text-faint">
                  <th className="border-b border-line py-1.5 pr-2 font-semibold">Variable</th>
                  <th className="border-b border-line py-1.5 pr-2 font-semibold">Needed</th>
                  <th className="border-b border-line py-1.5 font-semibold">Purpose</th>
                </tr>
              </thead>
              <tbody>
                {ENV_VARS.map((variable) => (
                  <tr key={variable.name} className="align-top">
                    <td className="border-b border-line/60 py-2 pr-2 font-mono text-[10px] text-ink">{variable.name}</td>
                    <td className="whitespace-nowrap border-b border-line/60 py-2 pr-2 text-muted">{variable.required}</td>
                    <td className="border-b border-line/60 py-2 text-muted">{variable.purpose}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="card p-4">
          <h2 className="text-[13px] font-semibold">Deploy to Vercel</h2>
          <div className="mt-2 space-y-2">
            <CodePane
              title="CLI"
              language="bash"
              code={`npx vercel deploy --prod\n\n# then add the env vars\nnpx vercel env add WHATSAPP_ACCESS_TOKEN\nnpx vercel env add WHATSAPP_PHONE_NUMBER_ID\nnpx vercel env add WHATSAPP_APP_SECRET`}
              maxHeightClass="max-h-44"
            />
          </div>
          <p className="mt-2 text-[10.5px] leading-relaxed text-muted">
            The MCP route is stateless, so it runs on Vercel&apos;s free Hobby plan. The in-memory store resets on cold start — swap{" "}
            <code className="font-mono text-ink">ConversationStore</code> for Postgres, Redis or Vercel KV when you need history to
            survive. Then point Meta&apos;s webhook at <code className="font-mono text-ink">https://your-domain/api/webhook</code> and
            subscribe to the <em>messages</em> field.
          </p>
        </section>

        <section className="card p-4">
          <h2 className="text-[13px] font-semibold">Security notes</h2>
          <ul className="mt-1.5 space-y-1.5 text-[10.5px] leading-relaxed text-muted">
            <li>Webhook payloads are only trusted after the HMAC-SHA256 signature over the raw body checks out.</li>
            <li>Bearer auth on the MCP endpoint is a single constant-time string comparison; rotate the value to revoke.</li>
            <li>The sandbox refuses to be reset in live mode, so a real inbox cannot be wiped from the playground.</li>
            <li>No secrets reach the browser: all Cloud API calls happen server-side.</li>
          </ul>
        </section>
      </div>
    </div>
  );
}
