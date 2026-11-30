import fs from "fs";
import path from "path";
import { chromium, type BrowserContext } from "playwright";
import { env, logger } from "../config";

const DESKTOP_USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36";

export const NO_MAILBOX_SESSION_REASON = `No Apple session for ${env.ASC_MAILBOX_PROFILE_DIR} yet — wait for the next automated Apple session refresh.`;
export const MAILBOX_SESSION_EXPIRED_REASON =
  "Redirected to Apple ID sign-in even from the persistent profile — session expired, will refresh automatically on the next Apple session sync.";

export interface AcceptResult {
  accepted: boolean;
  reason?: string;
  screenshotPath?: string;
}

export function hasSession(): boolean {
  return fs.existsSync(env.ASC_MAILBOX_PROFILE_DIR);
}

export async function persistSessionCookies(context: BrowserContext): Promise<void> {
  try {
    const cookies = await context.cookies();
    const sessionCookies = cookies.filter((c) => c.expires === -1);
    if (sessionCookies.length === 0) return;
    const expires = Math.floor(Date.now() / 1000) + 30 * 24 * 3600;

    await context.addCookies(sessionCookies.map((c) => ({ ...c, expires })));
  } catch (err) {
    logger.warn("[asc-invite-acceptor] Could not persist session cookies", { err });
  }
}

export async function launchMailboxContext(headless: boolean): Promise<BrowserContext> {
  return chromium.launchPersistentContext(env.ASC_MAILBOX_PROFILE_DIR, {
    headless,
    acceptDownloads: true,
    args: ["--disable-blink-features=AutomationControlled"],
    ...(headless ? { userAgent: DESKTOP_USER_AGENT } : {}),
  });
}

export async function syncMailboxSession(
  cookies: Array<{ name: string; value: string; domain: string; path: string }>,
): Promise<void> {
  const appleCookies = cookies.filter((c) => c.domain.endsWith("apple.com"));

  if (appleCookies.length === 0) return;

  const context = await launchMailboxContext(true);

  try {
    await context.addCookies(appleCookies);
    await persistSessionCookies(context);
  } finally {
    await context.close();
  }
}

export async function acceptInvite(inviteUrl: string): Promise<AcceptResult> {
  if (!hasSession()) {
    return { accepted: false, reason: NO_MAILBOX_SESSION_REASON };
  }

  const context = await launchMailboxContext(true);

  const page = context.pages()[0] ?? (await context.newPage());

  try {
    await page.goto(inviteUrl, { waitUntil: "networkidle", timeout: 30_000 });

    const signInBtn = page.getByRole("button", { name: /sign in with apple account/i });
    const signInBtnVisible = await signInBtn
      .waitFor({ state: "visible", timeout: 8_000 })
      .then(() => true)
      .catch(() => false);

    if (signInBtnVisible) {
      await signInBtn.click();
      await page.waitForLoadState("networkidle").catch(() => {});
    }

    const deadline = Date.now() + 60_000;
    let clickedAccept = false;
    while (Date.now() < deadline) {
      const url = page.url();

      if (/idmsa\.apple\.com/i.test(url)) {
        await context.close();

        return { accepted: false, reason: MAILBOX_SESSION_EXPIRED_REASON };
      }

      if (/developer\.apple\.com\/account|appstoreconnect\.apple\.com\/(?:apps|$)/i.test(url)) {
        await persistSessionCookies(context);
        await context.close();

        return { accepted: true };
      }

      const acceptButton = page.getByRole("button", { name: /accept/i }).first();

      if (!clickedAccept && (await acceptButton.isVisible().catch(() => false))) {
        await acceptButton.click().catch(() => {});
        clickedAccept = true;
      }

      await page.waitForTimeout(1500);
    }

    if (clickedAccept) {
      await persistSessionCookies(context);
      await context.close();

      return { accepted: true };
    }

    throw new Error(`Timed out after 60s waiting for the accept flow to complete (stuck on ${page.url()})`);
  } catch (err) {
    const screenshotPath = path.join(env.ASC_MAILBOX_PROFILE_DIR, `..`, `asc-invite-failure-${Date.now()}.png`);

    await page.screenshot({ path: screenshotPath, fullPage: true }).catch(() => {});
    logger.error("[asc-invite-acceptor] Failed to accept invite", { err, inviteUrl });
    await persistSessionCookies(context);
    await context.close();

    return { accepted: false, reason: String(err), screenshotPath };
  }
}
