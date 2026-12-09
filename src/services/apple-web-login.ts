import { randomUUID } from "node:crypto";
import { logger } from "../config";
import { setAppleAdsSessionCookies } from "./apple-ads-web-session";
import { setAppleSessionCookies } from "./apple-web-session";
import { syncMailboxSession } from "./asc-invite-acceptor";
import { DESKTOP_CHROME_USER_AGENT } from "./utils/browser-ua";

export type AppleLoginStage = "password" | "2fa" | "done" | "failed";

export interface AppleLoginState {
  id: string;
  stage: AppleLoginStage;
  message: string | null;
  createdAt: number;
}

interface LocatorHandle {
  waitFor(opts?: any): Promise<void>;
  fill(value: string): Promise<void>;
  click(opts?: any): Promise<void>;
  focus(opts?: any): Promise<void>;
  pressSequentially(text: string, opts?: any): Promise<void>;
}

interface FormContainer {
  locator(selector: string): { first(): LocatorHandle; count(): Promise<number> };
}

interface BrowserPage extends FormContainer {
  goto(url: string, opts?: any): Promise<unknown>;
  waitForTimeout(ms: number): Promise<void>;
  url(): string;
  frameLocator(selector: string): FormContainer;
  close(): Promise<void>;
}

interface AppleCookie {
  name: string;
  value: string;
  domain: string;
  path: string;
}

interface BrowserContext {
  pages(): BrowserPage[];
  newPage(): Promise<BrowserPage>;
  cookies(): Promise<AppleCookie[]>;
  close(): Promise<void>;
}

interface BrowserLauncher {
  launch(opts?: any): Promise<{ newContext(opts?: any): Promise<BrowserContext>; close(): Promise<void> }>;
}

const LOGIN_TTL_MS = 10 * 60 * 1000;
const APPSTORE_URL = "https://appstoreconnect.apple.com/apps";
const APPLE_ADS_START_URL = "https://app-ads.apple.com/";
const APPLE_ADS_APP_DOMAIN = "app-ads.apple.com";
const AUTH_IFRAME_SELECTOR = "#aid-auth-widget-iFrame";
const EMAIL_FIELD_SELECTOR = "#account_name_text_field";
const PASSWORD_FIELD_SELECTOR = "#password_text_field";
const AUTH_WIDGET_CONTINUE_BUTTON_SELECTOR = "#sign-in";
const SEND_CODE_BUTTON_SELECTOR = "button:has-text('Send code')";
const SECURITY_CODE_BOX_SELECTOR = ".form-security-code-input";
const TRUST_THIS_BROWSER_SUBMIT_SELECTOR = "button[type=submit]:has-text('Trust')";
const MIN_VALID_COOKIE_HEADER_LENGTH = 100;

const logins = new Map<string, { state: AppleLoginState; run: Promise<void>; close: () => Promise<void> }>();

function fail(id: string, message: string, close: () => Promise<void>): void {
  const entry = logins.get(id);

  if (entry) entry.state = { ...entry.state, stage: "failed", message };

  void close().catch(() => undefined);
}

function authWidget(page: BrowserPage): FormContainer {
  return page.frameLocator(AUTH_IFRAME_SELECTOR);
}

async function fillField(root: FormContainer, selector: string, value: string): Promise<boolean> {
  try {
    const field = root.locator(selector).first();

    await field.waitFor({ timeout: 5000 });
    await field.fill(value);

    return true;
  } catch {
    return false;
  }
}

async function clickButton(root: FormContainer, selector: string): Promise<boolean> {
  try {
    const button = root.locator(selector).first();

    await button.waitFor({ timeout: 5000 });
    await button.click({ timeout: 8000 });

    return true;
  } catch {
    return false;
  }
}

async function countSecurityCodeBoxes(root: FormContainer): Promise<number> {
  try {
    return await root.locator(SECURITY_CODE_BOX_SELECTOR).count();
  } catch {
    return 0;
  }
}

async function fillSecurityCode(root: FormContainer, digits: string): Promise<boolean> {
  const boxCount = await countSecurityCodeBoxes(root);

  if (boxCount < digits.length) return false;

  await root.locator(SECURITY_CODE_BOX_SELECTOR).first().focus();
  await root.locator(SECURITY_CODE_BOX_SELECTOR).first().pressSequentially(digits, { delay: 100 });

  return true;
}

async function saveAppleSession(
  context: BrowserContext,
  storeCookies: (cookies: string) => void,
  syncMailbox: (cookies: AppleCookie[]) => Promise<void>,
): Promise<boolean> {
  const appleCookies = (await context.cookies()).filter((c) => c.domain.endsWith("apple.com"));
  const header = appleCookies.map((c) => `${c.name}=${c.value}`).join("; ");

  if (header.length <= MIN_VALID_COOKIE_HEADER_LENGTH) return false;

  storeCookies(header);
  await syncMailbox(appleCookies).catch((err) => logger.warn("[apple-web-login] Mailbox sync failed", { err }));

  return true;
}

interface LoginTarget {
  url: string;
  isLoggedIn: (currentUrl: string) => boolean;
}

const ASC_TARGET: LoginTarget = {
  url: APPSTORE_URL,
  isLoggedIn: (currentUrl) => currentUrl.includes(APPSTORE_URL),
};

const APPLE_ADS_TARGET: LoginTarget = {
  url: APPLE_ADS_START_URL,
  isLoggedIn: (currentUrl) => currentUrl.includes(APPLE_ADS_APP_DOMAIN),
};

async function runLogin(
  id: string,
  email: string,
  password: string,
  launcher: BrowserLauncher,
  waitForCode: () => Promise<string | null>,
  target: LoginTarget,
  defaultStoreCookies: (cookies: string) => void,
  onDone?: (cookies: string) => void,
  syncMailbox: (cookies: AppleCookie[]) => Promise<void> = async () => undefined,
): Promise<void> {
  const storeCookies = onDone ?? defaultStoreCookies;
  const entry = logins.get(id);

  if (!entry) return;

  const close = entry.close;
  let browser: { newContext(opts?: any): Promise<BrowserContext>; close(): Promise<void> } | null = null;

  try {
    browser = await launcher.launch({ headless: true });
    const context = await browser.newContext({
      userAgent: DESKTOP_CHROME_USER_AGENT,
      locale: "en-US",
    });
    const page = await context.newPage();
    const done = logins.get(id);

    if (!done) {
      await context.close().catch(() => undefined);

      return;
    }

    done.close = async () => {
      await context.close().catch(() => undefined);
      await browser?.close().catch(() => undefined);
    };

    await page.goto(target.url, { waitUntil: "domcontentloaded", timeout: 60000 });
    await page.waitForTimeout(5000);

    if (target.isLoggedIn(page.url()) && (await saveAppleSession(context, storeCookies, syncMailbox))) {
      entry.state = { ...entry.state, stage: "done", message: null };
      await done.close();

      return;
    }

    const emailFilled = await fillField(authWidget(page), EMAIL_FIELD_SELECTOR, email);

    if (!emailFilled) {
      fail(id, "Apple login page did not show an email field", done.close);

      return;
    }

    await clickButton(authWidget(page), AUTH_WIDGET_CONTINUE_BUTTON_SELECTOR);
    await page.waitForTimeout(5000);

    const passwordFilled = await fillField(authWidget(page), PASSWORD_FIELD_SELECTOR, password);

    if (!passwordFilled) {
      fail(id, "Apple login page did not show a password field", done.close);

      return;
    }

    await clickButton(authWidget(page), AUTH_WIDGET_CONTINUE_BUTTON_SELECTOR);
    await page.waitForTimeout(8000);

    const codeBoxesReady = await countSecurityCodeBoxes(authWidget(page));

    if (codeBoxesReady === 0) {
      await clickButton(authWidget(page), SEND_CODE_BUTTON_SELECTOR);
      await page.waitForTimeout(5000);
    }

    for (let attempt = 0; attempt < 40; attempt++) {
      const current = logins.get(id);

      if (!current || current.state.stage === "failed") return;

      if (target.isLoggedIn(page.url()) && (await saveAppleSession(context, storeCookies, syncMailbox))) {
        current.state = { ...current.state, stage: "done", message: null };
        await current.close();

        return;
      }

      const codeCount = await countSecurityCodeBoxes(authWidget(page));

      if (codeCount > 0) {
        current.state = { ...current.state, stage: "2fa", message: "Enter the 6-digit code from your trusted device" };

        const code = await waitForCode();
        const latest = logins.get(id);

        if (!latest || latest.state.stage === "failed") return;

        if (!code) {
          fail(id, "Two-factor code was not provided in time", latest.close);

          return;
        }

        const digits = code.replace(/\D/g, "");

        if (digits.length !== 6) {
          fail(id, "Two-factor code must be 6 digits", latest.close);

          return;
        }

        const codeFilled = await fillSecurityCode(authWidget(page), digits);

        if (!codeFilled) {
          fail(id, "Apple login page did not show the 6-digit code boxes", latest.close);

          return;
        }

        await page.waitForTimeout(5000);
        await clickButton(authWidget(page), TRUST_THIS_BROWSER_SUBMIT_SELECTOR);
        await page.waitForTimeout(5000);

        continue;
      }

      await page.waitForTimeout(5000);
    }

    fail(id, "Apple login did not complete in time", entry.close);
  } catch (err: any) {
    fail(id, err?.message ?? "Apple login failed", close);
  }
}

export function getAppleLogin(id: string): AppleLoginState | null {
  const entry = logins.get(id);

  if (!entry) return null;

  if (Date.now() - entry.state.createdAt > LOGIN_TTL_MS && entry.state.stage !== "done") {
    entry.state = { ...entry.state, stage: "failed", message: "Login expired" };
    void entry.close().catch(() => undefined);
  }

  const { id: loginId, stage, message, createdAt } = entry.state;

  return { id: loginId, stage, message, createdAt };
}

export async function cancelAppleLogin(id: string): Promise<void> {
  const entry = logins.get(id);

  if (!entry) return;

  entry.state = { ...entry.state, stage: "failed", message: "Cancelled" };
  await entry.close().catch(() => undefined);
  logins.delete(id);
}

export interface LoginDeps {
  launcher?: BrowserLauncher;
  onCode?: (id: string) => Promise<string | null>;
  onDone?: (cookies: string) => void;
  syncMailbox?: (cookies: AppleCookie[]) => Promise<void>;
}

const pendingCodes = new Map<string, { resolve: (code: string | null) => void }>();

export function submitAppleLoginCode(id: string, code: string): boolean {
  const pending = pendingCodes.get(id);

  if (!pending) return false;

  pendingCodes.delete(id);
  pending.resolve(code);

  return true;
}

async function startLoginFlow(
  email: string,
  password: string,
  deps: LoginDeps,
  target: LoginTarget,
  defaultStoreCookies: (cookies: string) => void,
): Promise<AppleLoginState> {
  const trimmedEmail = email.trim();
  const trimmedPassword = password;

  if (!trimmedEmail || !trimmedPassword) {
    throw new Error("Email and password are required");
  }

  for (const entry of logins.values()) {
    if (entry.state.stage === "password" || entry.state.stage === "2fa") {
      throw new Error("An Apple login is already running");
    }
  }

  for (const [id, entry] of logins) {
    if (Date.now() - entry.state.createdAt > LOGIN_TTL_MS) {
      void entry.close().catch(() => undefined);
      logins.delete(id);
    }
  }

  const id = randomUUID();
  const state: AppleLoginState = { id, stage: "password", message: null, createdAt: Date.now() };
  const close = async (): Promise<void> => undefined;

  logins.set(id, { state, run: Promise.resolve(), close });

  let launcher: BrowserLauncher;

  if (deps.launcher) {
    launcher = deps.launcher;
  } else {
    const { chromium } = await import("playwright");

    launcher = chromium as unknown as BrowserLauncher;
  }

  const waitForCode = (): Promise<string | null> =>
    new Promise((resolve) => {
      if (deps.onCode) {
        void deps.onCode(id).then(resolve);
        return;
      }

      pendingCodes.set(id, { resolve });
      setTimeout(() => {
        if (pendingCodes.delete(id)) resolve(null);
      }, 5 * 60 * 1000).unref?.();
    });

  const run = runLogin(id, trimmedEmail, trimmedPassword, launcher, waitForCode, target, defaultStoreCookies, deps.onDone, deps.syncMailbox);
  const created = logins.get(id);

  if (created) created.run = run;

  await Promise.resolve();

  return { ...state };
}

export async function startAppleLogin(
  email: string,
  password: string,
  deps: LoginDeps = {},
): Promise<AppleLoginState> {
  return startLoginFlow(
    email,
    password,
    { ...deps, syncMailbox: deps.syncMailbox ?? syncMailboxSession },
    ASC_TARGET,
    setAppleSessionCookies,
  );
}

export async function startAppleAdsLogin(
  email: string,
  password: string,
  deps: LoginDeps = {},
): Promise<AppleLoginState> {
  return startLoginFlow(email, password, deps, APPLE_ADS_TARGET, setAppleAdsSessionCookies);
}
