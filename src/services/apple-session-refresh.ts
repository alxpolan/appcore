import { env, logger } from "../config";
import { getAppleAdsSessionCookies } from "./apple-ads-web-session";
import { cancelAppleLogin, getAppleLogin, startAppleAdsLogin, startAppleLogin } from "./apple-web-login";
import { clearSessionCache, getAppleSessionCookies } from "./apple-web-session";
import { WebSessionExpiredError } from "./asc-web-analytics";
import { isConfigured as twilioIsConfigured, waitForAppleCode } from "./twilio-2fa";

export type AppleSessionKind = "asc" | "appleAds";

const POLL_INTERVAL_MS = 2000;
const LOGIN_TIMEOUT_MS = 3 * 60 * 1000;
const FAILURE_COOLDOWN_MS = 15 * 60 * 1000;
const FRESH_SESSION_WINDOW_MS = 2 * 60 * 1000;

interface RefreshState {
  inFlight: Promise<void> | null;
  lastSuccessAt: number;
  lastFailureAt: number;
  lastFailureMessage: string | null;
}

const states: Record<AppleSessionKind, RefreshState> = {
  asc: { inFlight: null, lastSuccessAt: 0, lastFailureAt: 0, lastFailureMessage: null },
  appleAds: { inFlight: null, lastSuccessAt: 0, lastFailureAt: 0, lastFailureMessage: null },
};

let loginChain: Promise<unknown> = Promise.resolve();

export function isAutoLoginConfigured(): boolean {
  return !!(env.ASC_WEB_LOGIN_EMAIL && env.ASC_WEB_LOGIN_PASSWORD) && twilioIsConfigured();
}

function currentCookies(kind: AppleSessionKind): string {
  return kind === "asc" ? getAppleSessionCookies() : getAppleAdsSessionCookies();
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function runLogin(kind: AppleSessionKind): Promise<void> {
  const startLogin = kind === "asc" ? startAppleLogin : startAppleAdsLogin;
  const startedAt = new Date();
  const login = await startLogin(env.ASC_WEB_LOGIN_EMAIL!, env.ASC_WEB_LOGIN_PASSWORD!, {
    onCode: () => waitForAppleCode(startedAt),
  });

  const deadline = Date.now() + LOGIN_TIMEOUT_MS;

  while (Date.now() < deadline) {
    const state = getAppleLogin(login.id);

    if (!state) {
      throw new Error(`Apple ${kind} login disappeared before finishing`);
    }

    if (state.stage === "done") {
      if (kind === "asc") clearSessionCache();

      return;
    }

    if (state.stage === "failed") {
      throw new Error(`Apple ${kind} login failed: ${state.message ?? "unknown error"}`);
    }

    await sleep(POLL_INTERVAL_MS);
  }

  await cancelAppleLogin(login.id);

  throw new Error(`Apple ${kind} login did not complete within ${LOGIN_TIMEOUT_MS / 1000}s`);
}

export function refreshAppleSession(kind: AppleSessionKind): Promise<void> {
  const state = states[kind];

  if (state.inFlight) return state.inFlight;

  const run = loginChain.then(() => runLogin(kind));

  loginChain = run.catch(() => undefined);

  const tracked = run.then(
    () => {
      state.lastSuccessAt = Date.now();
      state.lastFailureMessage = null;
      logger.info(`[apple-session-refresh] Apple ${kind} session refreshed`);
    },
    (err: Error) => {
      state.lastFailureAt = Date.now();
      state.lastFailureMessage = err.message;
      logger.error(`[apple-session-refresh] Apple ${kind} session refresh failed: ${err.message}`);

      throw err;
    },
  );

  state.inFlight = tracked.finally(() => {
    state.inFlight = null;
  });

  return state.inFlight;
}

async function recoverSession(kind: AppleSessionKind, usedCookies: string, cause: WebSessionExpiredError): Promise<void> {
  const state = states[kind];

  if (currentCookies(kind) !== usedCookies) return;

  if (state.inFlight) {
    await state.inFlight;

    return;
  }

  const now = Date.now();

  if (now - state.lastSuccessAt < FRESH_SESSION_WINDOW_MS) throw cause;

  if (now - state.lastFailureAt < FAILURE_COOLDOWN_MS) {
    throw new WebSessionExpiredError(
      `${cause.message}; automatic re-login is cooling down after failure: ${state.lastFailureMessage}`,
    );
  }

  logger.warn(`[apple-session-refresh] ${cause.message}: logging in to Apple again`);
  await refreshAppleSession(kind);
}

export async function withAppleSessionRefresh<T>(
  kind: AppleSessionKind,
  usedCookies: string,
  request: (cookies: string) => Promise<T>,
): Promise<T> {
  try {
    return await request(usedCookies);
  } catch (err) {
    if (!(err instanceof WebSessionExpiredError) || !isAutoLoginConfigured()) throw err;

    try {
      await recoverSession(kind, usedCookies, err);
    } catch (refreshErr) {
      if (refreshErr instanceof WebSessionExpiredError) throw refreshErr;

      throw new WebSessionExpiredError(`${err.message}; automatic re-login failed: ${(refreshErr as Error).message}`);
    }

    return request(currentCookies(kind));
  }
}
