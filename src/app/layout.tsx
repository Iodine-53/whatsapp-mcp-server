import type { Metadata, Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";

import "./globals.css";

export const metadata: Metadata = {
  title: "WhatsApp MCP Server — remote MCP for the WhatsApp Cloud API",
  description:
    "A production-shaped Model Context Protocol server for WhatsApp: six tools, a resource, a signature-verified Meta webhook and a live inspector you can call from the browser.",
  applicationName: "WhatsApp MCP Server",
  keywords: ["MCP", "Model Context Protocol", "WhatsApp", "Cloud API", "Next.js", "Streamable HTTP", "AI agents"],
  openGraph: {
    title: "WhatsApp MCP Server",
    description: "Remote MCP server for WhatsApp over Streamable HTTP — inspect a real tools/call in the browser.",
    type: "website",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#f8f7fc",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${GeistSans.variable} ${GeistMono.variable}`}>
      <body className="min-h-dvh antialiased">{children}</body>
    </html>
  );
}
