import { betterAuth } from "better-auth";
import { createAuthMiddleware } from "better-auth/api";
import { admin, twoFactor } from "better-auth/plugins";
import { adminAc, userAc } from "better-auth/plugins/admin/access";
import type { DatabaseSync } from "node:sqlite";

export const passwordMinLength = 14;
export const passwordMaxLength = 128;
export const idleLimitMs = 60 * 60 * 1000;
export const sessionLimitSeconds = 60 * 60 * 12;

function isMfaVerification(path: string | undefined) {
  return path === "/two-factor/verify-totp" || path === "/two-factor/verify-backup-code";
}

export function authOrigin() {
  const configured = process.env.BETTER_AUTH_URL;
  if (!configured) throw new Error("Set BETTER_AUTH_URL to the application's origin.");
  const url = new URL(configured);
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (
    (url.protocol !== "https:" && !(url.protocol === "http:" && loopback)) ||
    url.username || url.password || url.pathname !== "/" || url.search || url.hash
  ) {
    throw new Error("BETTER_AUTH_URL must be an HTTPS origin or an HTTP loopback origin.");
  }
  return url.origin;
}

export function createAuth(database: DatabaseSync) {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("Set BETTER_AUTH_SECRET to a random secret of at least 32 characters.");
  }

  const baseURL = authOrigin();
  return betterAuth({
    database,
    baseURL,
    secret,
    advanced: {
      cookiePrefix: "eascoll",
      useSecureCookies: baseURL.startsWith("https:"),
      ipAddress: { ipAddressHeaders: ["x-real-ip"] },
    },
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
      minPasswordLength: passwordMinLength,
      maxPasswordLength: passwordMaxLength,
    },
    session: {
      expiresIn: sessionLimitSeconds,
      disableSessionRefresh: true,
      additionalFields: {
        lastSeenAt: { type: "number", input: false, required: true, defaultValue: () => Date.now() },
        mfaVerified: { type: "boolean", input: false, required: true, defaultValue: false },
      },
    },
    hooks: {
      before: createAuthMiddleware(async (context) => {
        if (isMfaVerification(context.path)) {
          return { context: { body: { ...context.body, trustDevice: false } } };
        }
      }),
    },
    databaseHooks: {
      session: {
        create: {
          async before(_session, context) {
            // Only these Better Auth handlers create a session after verifying a second factor.
            return {
              data: {
                lastSeenAt: Date.now(),
                mfaVerified: isMfaVerification(context?.path),
              },
            };
          },
        },
      },
    },
    rateLimit: {
      enabled: true,
      storage: "database",
      window: 60,
      max: 60,
      customRules: {
        "/sign-in/email": { window: 60, max: 10 },
        "/two-factor/enable": { window: 60, max: 5 },
      },
    },
    plugins: [
      admin({
        defaultRole: "student",
        adminRoles: ["application_admin"],
        roles: { application_admin: adminAc, library_admin: userAc, teacher: userAc, student: userAc },
      }),
      twoFactor({ issuer: "Eastern College of Engineering Library" }),
    ],
  });
}
