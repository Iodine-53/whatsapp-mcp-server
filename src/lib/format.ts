/** Presentation helpers shared by the playground components. */

export function formatClock(iso: string): string {
  return new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
}

export function formatThreadDate(iso: string): string {
  const date = new Date(iso);
  const now = new Date();
  const sameDay = date.toDateString() === now.toDateString();
  if (sameDay) return formatClock(iso);
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) return "Yesterday";
  return date.toLocaleDateString("en-GB", { day: "2-digit", month: "short" });
}

export function formatDayLabel(iso: string): string {
  const date = new Date(iso);
  const now = new Date();
  if (date.toDateString() === now.toDateString()) return "Today";
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) return "Yesterday";
  return date.toLocaleDateString("en-GB", { weekday: "short", day: "2-digit", month: "short" });
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Tiny, dependency-free JSON syntax highlighter for the inspector panes.
 * Escapes every fragment before wrapping it in a span, so output is safe to
 * drop into `dangerouslySetInnerHTML`.
 */
export function highlightJson(source: string): string {
  const pattern = /("(?:\\.|[^"\\])*")(\s*:)?|\b(?:true|false|null)\b|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g;
  let output = "";
  let lastIndex = 0;

  for (const match of source.matchAll(pattern)) {
    const index = match.index ?? 0;
    const [full, stringToken, colon] = match;
    output += escapeHtml(source.slice(lastIndex, index));

    if (stringToken) {
      const isKey = Boolean(colon);
      output += `<span class="${isKey ? "text-[#6d28d9]" : "text-[#15803d]"}">${escapeHtml(stringToken)}</span>`;
      if (colon) output += escapeHtml(colon);
    } else if (full === "true" || full === "false") {
      output += `<span class="text-[#b45309]">${full}</span>`;
    } else if (full === "null") {
      output += `<span class="text-[#be123c]">null</span>`;
    } else {
      output += `<span class="text-[#0e7490]">${full}</span>`;
    }

    lastIndex = index + full.length;
  }

  output += escapeHtml(source.slice(lastIndex));
  return output;
}

export function prettyBytes(value: number): string {
  if (value < 1024) return `${value} B`;
  return `${(value / 1024).toFixed(1)} KB`;
}
