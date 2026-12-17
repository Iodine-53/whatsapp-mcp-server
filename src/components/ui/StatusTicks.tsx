import type { MessageStatus } from "@/lib/types";

/** WhatsApp delivery ticks: one grey = sent, two grey = delivered, two green = read. */
export function StatusTicks({ status }: { status: MessageStatus }) {
  if (status === "failed") {
    return (
      <svg viewBox="0 0 16 16" aria-label="Failed" className="h-3 w-3 text-rose" fill="none" stroke="currentColor" strokeWidth="1.6">
        <path d="M4 4l8 8M12 4l-8 8" strokeLinecap="round" />
      </svg>
    );
  }

  if (status === "sent" || status === "received") {
    return (
      <svg viewBox="0 0 16 16" aria-label="Sent" className="h-3 w-3 text-faint" fill="none" stroke="currentColor" strokeWidth="1.5">
        <path d="M3 8.5 6.2 11.5 13 4.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }

  const read = status === "read";
  return (
    <svg
      viewBox="0 0 18 16"
      aria-label={read ? "Read" : "Delivered"}
      className={`h-3 w-[15px] ${read ? "text-green" : "text-faint"}`}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
    >
      <path d="M1.5 8.5 4.7 11.5 11 4.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M6.4 11.5 12.7 4.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M11 11.5 16.5 4.5" strokeLinecap="round" strokeLinejoin="round" opacity="0.9" />
    </svg>
  );
}
