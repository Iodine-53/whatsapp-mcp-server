"use client";

import type { ReactNode } from "react";

import { highlightJson } from "@/lib/format";
import { CopyButton } from "@/components/ui/CopyButton";

interface CodePaneProps {
  title: string;
  badge?: string;
  code: string;
  language?: "json" | "bash";
  empty?: string;
  maxHeightClass?: string;
  /** Fixed body height, keeps the card from jumping between empty and filled states. */
  heightClass?: string;
  copyable?: boolean;
  actions?: ReactNode;
}

/** A titled, scrollable code pane with JSON highlighting and a copy action. */
export function CodePane({
  title,
  badge,
  code,
  language = "json",
  empty,
  maxHeightClass = "max-h-52",
  heightClass,
  copyable = true,
  actions,
}: CodePaneProps) {
  const preClass = `${heightClass ?? maxHeightClass} overflow-auto bg-panel-soft px-3 py-2.5 font-mono text-[11.5px] leading-[1.65] text-ink/90`;
  const emptyClass = heightClass
    ? `${heightClass} grid place-items-center px-3 text-center text-[11.5px] text-faint`
    : "px-3 py-6 text-center text-[11.5px] text-faint";

  return (
    <div className="min-w-0 overflow-hidden rounded-xl border border-line bg-panel">
      <div className="flex items-center justify-between gap-2 border-b border-line bg-panel px-3 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-faint">{title}</span>
          {badge ? (
            <span className="truncate rounded border border-line bg-panel-soft px-1.5 py-0.5 text-[10px] font-medium text-muted">
              {badge}
            </span>
          ) : null}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {actions}
          {copyable && code ? <CopyButton value={code} label="Copy" /> : null}
        </div>
      </div>

      {code ? (
        language === "json" ? (
          <pre className={preClass} dangerouslySetInnerHTML={{ __html: highlightJson(code) }} />
        ) : (
          <pre className={`${preClass} whitespace-pre-wrap break-words`}>{code}</pre>
        )
      ) : (
        <div className={emptyClass}>{empty ?? "Nothing here yet."}</div>
      )}
    </div>
  );
}
