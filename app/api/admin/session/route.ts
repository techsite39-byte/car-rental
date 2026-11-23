import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import {
  ADMIN_SESSION_COOKIE,
  adminSessionCookieOptions,
  createAdminSessionToken,
  hasAdminSession,
} from "@/lib/admin-session";
import {
  BACKEND_API_URL_ERROR,
  getBackendApiUrl,
} from "@/lib/backend-api-url";

const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS_PER_CLIENT = 10;
const MAX_TRACKED_CLIENTS = 2_000;
const loginAttempts = new Map<string, { count: number; resetAt: number }>();

function loginAttemptKeys(request: Request) {
  const forwardedFor = request.headers
    .get("x-forwarded-for")
    ?.split(",")
    .map((address) => address.trim())
    .filter(Boolean);
  const clientAddress =
    forwardedFor?.[0] || request.headers.get("x-real-ip")?.trim() || "unknown";
  return [`client:${clientAddress}`];
}

function pruneExpiredLoginAttempts(now: number) {
  for (const [key, bucket] of loginAttempts) {
    if (bucket.resetAt <= now) loginAttempts.delete(key);
  }
}

function blockedUntil(keys: string[], now: number) {
  pruneExpiredLoginAttempts(now);
  return keys.reduce<number | null>((latest, key) => {
    const bucket = loginAttempts.get(key);
    return bucket && bucket.count >= MAX_ATTEMPTS_PER_CLIENT
      ? Math.max(latest ?? 0, bucket.resetAt)
      : latest;
  }, null);
}

function recordFailedLogin(keys: string[], now: number) {
  pruneExpiredLoginAttempts(now);
  for (const key of keys) {
    const bucket = loginAttempts.get(key);
    if (!bucket && loginAttempts.size >= MAX_TRACKED_CLIENTS) continue;
    loginAttempts.set(
      key,
      bucket
        ? { ...bucket, count: bucket.count + 1 }
        : { count: 1, resetAt: now + LOGIN_WINDOW_MS },
    );
  }
}

function resetLoginAttempts(keys: string[]) {
  for (const key of keys) loginAttempts.delete(key);
}

type BackendLoginResult =
  | { status: "authenticated" | "rejected" | "rate_limited" }
  | { status: "unavailable" };

function backendErrorDetails(cause: unknown) {
  if (!(cause instanceof Error)) return { error: "UnknownError" };
  const causeValue = cause.cause;
  const causeCode =
    typeof causeValue === "object" &&
    causeValue !== null &&
    "code" in causeValue &&
    (typeof causeValue.code === "string" || typeof causeValue.code === "number")
      ? causeValue.code
      : undefined;
  return {
    error: cause.name || "UnknownError",
    ...(causeCode !== undefined ? { causeCode } : {}),
  };
}

async function verifyWithBackend(
  email: unknown,
  password: unknown,
): Promise<BackendLoginResult> {
  if (typeof email !== "string" || typeof password !== "string") {
    return { status: "rejected" };
  }

  const backendUrl = getBackendApiUrl("/api/admin/login");

  if (backendUrl) {
    try {
      const response = await fetch(backendUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
        cache: "no-store",
        signal: AbortSignal.timeout(3500),
      });
      if (response.ok) return { status: "authenticated" };
      if (response.status === 401 || response.status === 400) {
        return { status: "rejected" };
      }
      if (response.status === 429) return { status: "rate_limited" };
    } catch (cause) {
      console.warn("Express backend login endpoint unreachable; falling back to direct database verification.", backendErrorDetails(cause));
    }
  }

  // Fallback: direct database & environment verification when Express backend is not running
  try {
    const emailStr = email.trim().toLowerCase();
    const envEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
    const envPass =
      process.env.ADMIN_INITIAL_PASSWORD?.trim() ||
      process.env.ADMIN_PASSWORD?.trim();
    const envHash = process.env.ADMIN_PASSWORD_HASH?.trim();

    if (envEmail && emailStr === envEmail) {
      if (envPass && password === envPass) {
        return { status: "authenticated" };
      }
      if (envHash) {
        const cleanedHash = envHash.replace(/^'|'$/g, "");
        if (await bcrypt.compare(password, cleanedHash)) {
          return { status: "authenticated" };
        }
      }
    }

    // Check MongoDB directly
    const uri = process.env.MONGODB_URI?.trim();
    if (uri) {
      // @ts-expect-error dynamic import from backend node_modules
      const mongooseModule = await import("../../../backend/node_modules/mongoose/index.js").catch(() => null);
      if (mongooseModule) {
        const mongoose = mongooseModule.default || mongooseModule;
        if (mongoose.connection.readyState !== 1) {
          await mongoose.connect(uri, {
            dbName: "epicdrive",
            connectTimeoutMS: 5000,
            serverSelectionTimeoutMS: 8000,
          });
        }
        const adminDoc = await mongoose.connection.db
          ?.collection("admins")
          .findOne({ email: emailStr });
        if (adminDoc && adminDoc.isActive && adminDoc.password) {
          const match = await bcrypt.compare(password, adminDoc.password);
          if (match) return { status: "authenticated" };
        }
      }
    }

    return { status: "rejected" };
  } catch (fallbackError) {
    console.error("Direct admin verification fallback failed.", fallbackError);
    return { status: "unavailable" };
  }
}

function sameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

export async function GET() {
  return NextResponse.json(
    { authenticated: await hasAdminSession() },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }
  const sessionSecret = process.env.ADMIN_SESSION_SECRET?.trim();
  const adminApiToken = process.env.ADMIN_API_TOKEN?.trim();
  if (!sessionSecret || sessionSecret.length < 32 || !adminApiToken) {
    return NextResponse.json(
      { error: "Admin access is not configured on the server." },
      { status: 503 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Enter the admin password." }, { status: 400 });
  }
  const email =
    typeof body === "object" && body !== null && "email" in body ? body.email : undefined;
  const password =
    typeof body === "object" && body !== null && "password" in body ? body.password : undefined;
  const remember =
    typeof body === "object" && body !== null && "remember" in body && body.remember === true;
  const attemptKeys = loginAttemptKeys(request);
  const now = Date.now();
  const resetAt = blockedUntil(attemptKeys, now);
  if (resetAt !== null) {
    return NextResponse.json(
      { error: "Too many login attempts. Please try again later." },
      {
        status: 429,
        headers: { "Retry-After": String(Math.max(1, Math.ceil((resetAt - now) / 1000))) },
      },
    );
  }

  const backendResult = await verifyWithBackend(email, password);
  if (backendResult.status === "rate_limited") {
    return NextResponse.json(
      { error: "Too many login attempts. Please try again later." },
      { status: 429 },
    );
  }
  if (backendResult.status === "unavailable") {
    return NextResponse.json(
      {
        error: "Admin authentication is temporarily unavailable.",
      },
      { status: 503 },
    );
  }
  if (backendResult.status !== "authenticated") {
    recordFailedLogin(attemptKeys, now);
    return NextResponse.json(
      { error: "Invalid email or password. Please try again." },
      { status: 401 },
    );
  }
  resetLoginAttempts(attemptKeys);

  let token: string;
  try {
    token = createAdminSessionToken();
  } catch (cause) {
    console.error("Admin session signing failed.", backendErrorDetails(cause));
    return NextResponse.json(
      { error: "Admin session signing is not configured." },
      { status: 503 },
    );
  }
  const response = NextResponse.json({ authenticated: true });
  response.cookies.set(ADMIN_SESSION_COOKIE, token, adminSessionCookieOptions(remember));
  return response;
}

export async function DELETE(request: Request) {
  if (!sameOrigin(request)) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }
  const response = NextResponse.json({ authenticated: false });
  response.cookies.set(ADMIN_SESSION_COOKIE, "", {
    ...adminSessionCookieOptions(),
    maxAge: 0,
  });
  return response;
}
