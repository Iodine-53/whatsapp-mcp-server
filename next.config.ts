import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /**
   * `POST /mcp` is the address every MCP client expects, while `/api/mcp` is
   * where the App Router route handler lives. Rewriting keeps one clean public
   * URL for Claude / Cursor / Codex without a second handler.
   */
  async rewrites() {
    return [{ source: "/mcp", destination: "/api/mcp" }];
  },
};

export default nextConfig;
