import type { AstroCookies } from "astro";
import crypto from "node:crypto";

export const GUIDE_COOKIE_NAME = "penyadap_guide_session";
const DEFAULT_PIN = "3232";
const PIN_REGEX = /^\d{4}$/;
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const RATE_LIMIT_WINDOW_MS = 5 * 60 * 1000;
const MAX_FAILED_ATTEMPTS = 10;

const failedAttempts = new Map<string, { count: number; resetAt: number }>();

function getConfiguredPin(): string {
  const envPin = process.env.GUIDE_PIN?.trim();

  if (envPin && PIN_REGEX.test(envPin)) {
    return envPin;
  }

  return DEFAULT_PIN;
}

function getSessionSecret(): string {
  const envSecret = process.env.GUIDE_SESSION_SECRET?.trim();

  if (envSecret && envSecret.length >= 16) {
    return envSecret;
  }

  return crypto
    .createHash("sha256")
    .update(`penyadap-guide-session-v1:${getConfiguredPin()}`)
    .digest("hex");
}

function sha256Buffer(value: string): Buffer {
  return crypto.createHash("sha256").update(value, "utf8").digest();
}

export function isValidPinFormat(pin: string): boolean {
  return PIN_REGEX.test(pin);
}

export function verifyGuidePin(candidate: string): boolean {
  if (!PIN_REGEX.test(candidate)) {
    return false;
  }

  return crypto.timingSafeEqual(sha256Buffer(candidate), sha256Buffer(getConfiguredPin()));
}

export function signGuideSessionToken(): string {
  const payload = {
    v: 1,
    exp: Date.now() + SESSION_TTL_MS,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sigB64 = crypto
    .createHmac("sha256", getSessionSecret())
    .update(payloadB64)
    .digest("base64url");

  return `${payloadB64}.${sigB64}`;
}

export function verifyGuideSessionToken(token: string | null | undefined): boolean {
  if (!token || typeof token !== "string") {
    return false;
  }

  const parts = token.split(".");

  if (parts.length !== 2) {
    return false;
  }

  const [payloadB64, sigB64] = parts;

  if (!payloadB64 || !sigB64) {
    return false;
  }

  const expectedSig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(payloadB64)
    .digest("base64url");

  const actualBuf = Buffer.from(sigB64, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");

  if (actualBuf.length !== expectedBuf.length) {
    return false;
  }

  if (!crypto.timingSafeEqual(actualBuf, expectedBuf)) {
    return false;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8")) as {
      v?: number;
      exp?: number;
    };

    return parsed.v === 1 && typeof parsed.exp === "number" && parsed.exp > Date.now();
  } catch {
    return false;
  }
}

function readCookieFromHeader(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) {
    return null;
  }

  for (const part of cookieHeader.split(";")) {
    const eqIndex = part.indexOf("=");

    if (eqIndex <= 0) continue;

    const key = part.slice(0, eqIndex).trim();

    if (key === name) {
      return decodeURIComponent(part.slice(eqIndex + 1).trim());
    }
  }

  return null;
}

export function isGuideRequestAuthorized(request: Request, cookies?: AstroCookies): boolean {
  const cookieToken =
    cookies?.get(GUIDE_COOKIE_NAME)?.value ??
    readCookieFromHeader(request.headers.get("cookie"), GUIDE_COOKIE_NAME);

  if (verifyGuideSessionToken(cookieToken)) {
    return true;
  }

  const headerToken = request.headers.get("x-guide-token")?.trim();

  if (verifyGuideSessionToken(headerToken)) {
    return true;
  }

  const authHeader = request.headers.get("authorization");

  if (authHeader?.startsWith("Bearer ")) {
    const bearer = authHeader.slice(7).trim();

    if (verifyGuideSessionToken(bearer)) {
      return true;
    }
  }

  return false;
}

function isSecureRequest(request: Request): boolean {
  const forwardedProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();

  if (forwardedProto) {
    return forwardedProto === "https";
  }

  try {
    return new URL(request.url).protocol === "https:";
  } catch {
    return false;
  }
}

export function buildGuideSessionCookie(
  request: Request,
  token: string,
  maxAgeSeconds = Math.floor(SESSION_TTL_MS / 1000)
): string {
  const attributes = [
    `${GUIDE_COOKIE_NAME}=${encodeURIComponent(token)}`,
    "Path=/",
    `Max-Age=${maxAgeSeconds}`,
    "HttpOnly",
  ];

  if (isSecureRequest(request)) {
    attributes.push("SameSite=None", "Secure");
  } else {
    attributes.push("SameSite=Lax");
  }

  return attributes.join("; ");
}

function clientRateKey(request: Request): string {
  const forwardedFor = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const ua = request.headers.get("user-agent")?.slice(0, 64) || "ua";

  return `${forwardedFor}:${ua}`;
}

export function isRateLimited(request: Request): boolean {
  const key = clientRateKey(request);
  const entry = failedAttempts.get(key);

  if (!entry) return false;

  if (entry.resetAt <= Date.now()) {
    failedAttempts.delete(key);
    return false;
  }

  return entry.count >= MAX_FAILED_ATTEMPTS;
}

export function recordFailedAttempt(request: Request): void {
  const key = clientRateKey(request);
  const now = Date.now();
  const entry = failedAttempts.get(key);

  if (!entry || entry.resetAt <= now) {
    failedAttempts.set(key, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return;
  }

  entry.count += 1;
}

export function clearFailedAttempts(request: Request): void {
  failedAttempts.delete(clientRateKey(request));
}
