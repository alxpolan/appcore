import fs from "node:fs";
import path from "node:path";

export interface AppleAdsSessionStatus {
  configured: boolean;
  checkedAt: string | null;
}

let cookieOverride: string | null = null;

function envPath(): string {
  return path.join(process.cwd(), ".env");
}

export function getAppleAdsSessionCookies(): string {
  return (cookieOverride ?? process.env.APPLE_ADS_WEB_COOKIES ?? "").trim();
}

export function updateEnvText(text: string, cookies: string): string {
  const lines = text.split("\n");
  let seen = false;
  const updated = lines.map((line) => {
    if (line.startsWith("APPLE_ADS_WEB_COOKIES=")) {
      seen = true;

      return `APPLE_ADS_WEB_COOKIES=${cookies}`;
    }

    return line;
  });

  if (!seen) updated.push(`APPLE_ADS_WEB_COOKIES=${cookies}`);

  return updated.join("\n");
}

export function setAppleAdsSessionCookies(cookies: string): void {
  const trimmed = cookies.trim();

  if (!trimmed) {
    throw new Error("Cannot store an empty Apple Ads session");
  }

  cookieOverride = trimmed;
  process.env.APPLE_ADS_WEB_COOKIES = trimmed;

  try {
    const file = envPath();

    if (!fs.existsSync(file)) return;

    fs.writeFileSync(file, updateEnvText(fs.readFileSync(file, "utf8"), trimmed));
  } catch {
    return;
  }
}

export function __testResetAppleAdsSession(): void {
  cookieOverride = null;
}
