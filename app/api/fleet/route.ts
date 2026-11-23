import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { hasAdminSession } from "@/lib/admin-session";
import {
  BACKEND_API_URL_ERROR,
  getBackendApiUrl,
} from "@/lib/backend-api-url";
import seedVehicles from "@/data/vehicles.json";

const REQUEST_TIMEOUT_MS = 12_000;
const GET_TIMEOUT_MS = 2_500;
const MAX_BODY_LENGTH = 12_000;

async function backendRequest(
  path: string,
  method: string,
  body?: string,
  admin = false,
  cacheControl = "public, max-age=60, stale-while-revalidate=300",
) {
  const url = getBackendApiUrl(path);
  if (!url) {
    if (method === "GET" && !admin) {
      return NextResponse.json(
        { vehicles: seedVehicles },
        { status: 200, headers: { "Cache-Control": cacheControl } },
      );
    }
    return NextResponse.json(
      { error: BACKEND_API_URL_ERROR },
      { status: 503 },
    );
  }
  const headers = new Headers();
  if (body !== undefined) headers.set("Content-Type", "application/json");
  if (method !== "GET" || admin) {
    const token = process.env.ADMIN_API_TOKEN?.trim();
    if (!token) {
      return NextResponse.json(
        { error: "Fleet administration is not configured on the server." },
        { status: 503 },
      );
    }
    headers.set("X-Admin-API-Key", token);
  }
  try {
    const response = await fetch(url, {
      method,
      headers,
      ...(body !== undefined ? { body } : {}),
      cache: "force-cache",
      redirect: "error",
      signal: AbortSignal.timeout(method === "GET" ? GET_TIMEOUT_MS : REQUEST_TIMEOUT_MS),
    });
    const payload: unknown = await response.json().catch(() => null);
    if (!response.ok && method === "GET" && !admin) {
      return NextResponse.json(
        { vehicles: seedVehicles },
        { status: 200, headers: { "Cache-Control": cacheControl } },
      );
    }
    if (method !== "GET" && response.ok) {
      revalidateTag("fleet", { expire: 0 });
    }
    return NextResponse.json(
      payload && typeof payload === "object"
        ? payload
        : { error: "Fleet service returned an invalid response." },
      { status: response.status, headers: { "Cache-Control": cacheControl } },
    );
  } catch {
    if (method === "GET" && !admin) {
      return NextResponse.json(
        { vehicles: seedVehicles },
        { status: 200, headers: { "Cache-Control": cacheControl } },
      );
    }
    return NextResponse.json(
      { error: "Fleet data is temporarily unavailable." },
      { status: 503 },
    );
  }
}

async function readBody(request: Request) {
  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > MAX_BODY_LENGTH) return null;
  const body = await request.text();
  return new TextEncoder().encode(body).byteLength <= MAX_BODY_LENGTH ? body : null;
}

export async function GET(request: Request) {
  const includeHidden = new URL(request.url).searchParams.get("includeHidden") === "true";
  if (includeHidden && !(await hasAdminSession())) {
    return NextResponse.json({ error: "Admin authorization required." }, { status: 401 });
  }
  return backendRequest(
    includeHidden ? "/api/fleet?includeHidden=true" : "/api/fleet",
    "GET",
    undefined,
    includeHidden,
    includeHidden ? "no-store" : "public, max-age=60, stale-while-revalidate=300",
  );
}

export async function POST(request: Request) {
  if (!(await hasAdminSession())) {
    return NextResponse.json({ error: "Admin authorization required." }, { status: 401 });
  }
  if (!request.headers.get("content-type")?.includes("application/json")) {
    return NextResponse.json({ error: "Send vehicle details as JSON." }, { status: 415 });
  }
  const body = await readBody(request);
  if (body === null) {
    return NextResponse.json({ error: "Vehicle details are too large." }, { status: 413 });
  }
  return backendRequest("/api/fleet", "POST", body);
}
