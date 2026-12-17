/**
 * Server configuration, read at request time.
 *
 * Nothing here is baked in at build time, so the same deployment flips from
 * sandbox to the live Cloud API just by setting environment variables.
 */

const DEFAULT_VERIFY_TOKEN = "whatsapp-mcp-demo";

function read(name: string): string | undefined {
  const value = process.env[name]?.trim();
  return value ? value : undefined;
}

export interface WhatsAppConfig {
  accessToken?: string;
  phoneNumberId?: string;
  appSecret?: string;
  verifyToken: string;
  mcpAuthToken?: string;
  /** Business display name used by the sandbox and shown in the playground. */
  displayName: string;
  graphVersion: string;
}

export function getConfig(): WhatsAppConfig {
  return {
    accessToken: read("WHATSAPP_ACCESS_TOKEN"),
    phoneNumberId: read("WHATSAPP_PHONE_NUMBER_ID"),
    appSecret: read("WHATSAPP_APP_SECRET"),
    verifyToken: read("WHATSAPP_VERIFY_TOKEN") ?? DEFAULT_VERIFY_TOKEN,
    mcpAuthToken: read("MCP_AUTH_TOKEN"),
    displayName: read("WHATSAPP_DISPLAY_NAME") ?? "Pixel & Palm Studio",
    graphVersion: "v21.0",
  };
}

/** Live when the Cloud API credentials are present; sandbox otherwise. */
export function isLiveMode(): boolean {
  const { accessToken, phoneNumberId } = getConfig();
  return Boolean(accessToken && phoneNumberId);
}

export function getRuntimeMode(): "live" | "sandbox" {
  return isLiveMode() ? "live" : "sandbox";
}
