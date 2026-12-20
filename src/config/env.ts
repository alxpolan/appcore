import dotenv from "dotenv";
import { z } from "zod";

dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  DATABASE_URL: z.string().url(),
  JWT_SECRET: z.string().min(32),
  WEBAUTHN_RP_ID: z.string(),
  WEBAUTHN_RP_NAME: z.string(),
  WEBAUTHN_ORIGIN: z.string(),
  APPLE_ADS_CLIENT_ID: z.string().optional(),
  APPLE_ADS_KEY_PATH: z.string().default("./keys/apple_ads_private_key.pem"),
  APPLE_ADS_KEY_ID: z.string().optional(),
  APPLE_ADS_TEAM_ID: z.string().optional(),
  APPLE_ADS_ORG_ID: z.string().optional(),
  APNS_KEY_ID: z.string().optional(),
  APNS_TEAM_ID: z.string().optional(),
  APNS_BUNDLE_ID: z.string().default("com.fringelo.marteso.Marteso"),
  APNS_KEY_PATH: z.string().default("./keys/AuthKey.p8"),
  APNS_HOST: z.string().default("api.sandbox.push.apple.com"),
  CORS_ORIGIN: z.string().optional(),
  GITHUB_CLIENT_ID: z.string().optional(),
  GITHUB_CLIENT_SECRET: z.string().optional(),
  GITHUB_WEBHOOK_BASE_URL: z.string().optional(),
  GITHUB_AUTH_CLIENT_ID: z.string().optional(),
  GITHUB_AUTH_CLIENT_SECRET: z.string().optional(),
  GOOGLE_AUTH_CLIENT_ID: z.string().optional(),
  GOOGLE_AUTH_CLIENT_SECRET: z.string().optional(),
  GOOGLE_ADS_OAUTH_CLIENT_ID: z.string().optional(),
  GOOGLE_ADS_OAUTH_CLIENT_SECRET: z.string().optional(),
  FASTLANE_WORKER_URL: z.string().url().optional(),
  FASTLANE_WORKER_URLS: z.string().optional(),
  FASTLANE_WORKER_SECRET: z.string().optional(),
  FASTLANE_WORKER_FRAMEIT_CONCURRENCY: z.string().optional(),
  TRANSPORTER_WORKER_URL: z.string().url().optional(),
  FASTLANE_PATH: z.string().default("fastlane"),
  SERVER_INTERNAL_URL: z.string().url().optional(),
  RESEND_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().default("noreply@marteso.com"),
  APP_URL: z.string().default("http://localhost:5173"),
  LEMONSQUEEZY_API_KEY: z.string().optional(),
  LEMONSQUEEZY_STORE_ID: z.string().optional(),
  LEMONSQUEEZY_VARIANT_MONTHLY: z.string().optional(),
  LEMONSQUEEZY_VARIANT_YEARLY: z.string().optional(),
  LEMONSQUEEZY_WEBHOOK_SECRET: z.string().optional(),
  OPENAI_API_KEY: z.string().optional(),
  ANTHROPIC_API_KEY: z.string().optional(),
  ENCRYPTION_KEY: z.string().length(64).optional(),
  WEB_PORT: z.string().optional(),
  ADMIN_WEB_PORT: z.string().optional(),
  ADMIN_URL: z.string().default("https://admin.marteso.com"),
  ADMIN_MCP_TOKEN: z.string().min(24).optional(),
  LOG_LEVEL: z.enum(["error", "warn", "info", "debug"]).default("info"),
  ASC_MAILBOX_IMAP_HOST: z.string().optional(),
  ASC_MAILBOX_IMAP_PORT: z.coerce.number().default(993),
  ASC_MAILBOX_IMAP_USER: z.string().optional(),
  ASC_MAILBOX_IMAP_PASSWORD: z.string().optional(),
  ASC_MAILBOX_PROFILE_DIR: z.string().default("./keys/asc-mailbox-profile"),
  ASC_ANALYTICS_COOKIES: z.string().optional(),
  ASC_IRIS_TEAM_ID: z.string().optional(),
  ASC_IRIS_TEAM_TYPE: z.string().optional(),
  ASC_WEB_LOGIN_EMAIL: z.string().optional(),
  ASC_WEB_LOGIN_PASSWORD: z.string().optional(),
  APPLE_ADS_WEB_COOKIES: z.string().optional(),
  APPLE_ADS_POPULARITY_ADAM_ID: z.string().default("6761712226"),
  TWILIO_ACCOUNT_SID: z.string().optional(),
  TWILIO_AUTH_TOKEN: z.string().optional(),
  TWILIO_PHONE_NUMBER: z.string().optional(),
});

function loadEnv() {
  const result = envSchema.safeParse(process.env);

  if (!result.success) {
    console.error("❌ Invalid environment variables:");
    console.error(result.error.format());
    process.exit(1);
  }
  const data = result.data;

  if (data.NODE_ENV === "production" && !data.ENCRYPTION_KEY) {
    console.error(
      "❌ ENCRYPTION_KEY is required in production (generate with: node -e \"console.log(require('crypto').randomBytes(32).toString('hex'))\")",
    );
    process.exit(1);
  }

  if (
    data.NODE_ENV === "production" &&
    (data.WEBAUTHN_RP_ID === "localhost" || data.WEBAUTHN_ORIGIN.includes("localhost"))
  ) {
    console.error(
      "❌ WEBAUTHN_RP_ID and WEBAUTHN_ORIGIN must be set to your production domain (e.g. WEBAUTHN_RP_ID=marteso.com, WEBAUTHN_ORIGIN=https://marteso.com)",
    );
    process.exit(1);
  }

  return data;
}

export const env = loadEnv();
export type Env = z.infer<typeof envSchema>;
