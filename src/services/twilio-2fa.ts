import { env, logger } from "../config";

export interface TwilioInboundMessage {
  body: string;
  dateSent: Date;
}

interface TwilioMessagesListResponse {
  messages: Array<{ body: string; date_sent: string | null; date_created: string }>;
}

const CODE_PATTERN = /\b(\d{6})\b/;
const POLL_INTERVAL_MS = 3000;
const DEFAULT_TIMEOUT_MS = 90 * 1000;

export function isConfigured(): boolean {
  return !!(env.TWILIO_ACCOUNT_SID && env.TWILIO_AUTH_TOKEN && env.TWILIO_PHONE_NUMBER);
}

async function listRecentMessages(): Promise<TwilioInboundMessage[]> {
  const accountSid = env.TWILIO_ACCOUNT_SID!;
  const authToken = env.TWILIO_AUTH_TOKEN!;
  const query = new URLSearchParams({ To: env.TWILIO_PHONE_NUMBER!, PageSize: "10" });
  const url = `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json?${query}`;
  const auth = Buffer.from(`${accountSid}:${authToken}`).toString("base64");

  const res = await fetch(url, { headers: { Authorization: `Basic ${auth}` } });

  if (!res.ok) {
    throw new Error(`Twilio Messages list failed: ${res.status} ${await res.text()}`);
  }

  const data = (await res.json()) as TwilioMessagesListResponse;

  return data.messages.map((message) => ({
    body: message.body,
    dateSent: new Date(message.date_sent ?? message.date_created),
  }));
}

export async function findAppleCode(after: Date): Promise<string | null> {
  const messages = await listRecentMessages();

  for (const message of messages) {
    if (message.dateSent < after) continue;

    const match = CODE_PATTERN.exec(message.body);

    if (match) return match[1];
  }

  return null;
}

export async function waitForAppleCode(after: Date, timeoutMs = DEFAULT_TIMEOUT_MS): Promise<string | null> {
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    const code = await findAppleCode(after);

    if (code) return code;

    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
  }

  logger.warn("[twilio-2fa] No Apple verification SMS arrived in time");

  return null;
}
