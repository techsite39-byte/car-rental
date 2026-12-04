import { NextResponse } from "next/server";
import { hasAdminSession } from "@/lib/admin-session";
import {
  BACKEND_API_URL_ERROR,
  getBackendApiUrl,
} from "@/lib/backend-api-url";

async function dispatchLocalBackend(
  path: string,
  options?: {
    method?: string;
    body?: unknown;
    searchParams?: URLSearchParams;
    responseType?: "json" | "binary";
  },
) {
  try {
    const { connectDatabase } = await import("../backend/src/config/database.js");
    try {
      await connectDatabase();
    } catch (error: unknown) {
      const cause = error instanceof Error ? error : undefined;
      const code =
        cause && "code" in cause &&
        (typeof cause.code === "string" || typeof cause.code === "number")
          ? cause.code
          : undefined;
      console.error("Local backend database connection failed.", {
        error: cause?.name ?? "UnknownError",
        ...(code !== undefined ? { code } : {}),
      });
      return NextResponse.json({ error: "Database unavailable." }, { status: 503 });
    }

    const adminController = await import("../backend/src/controllers/adminController.js");
    const method = (options?.method ?? "GET").toUpperCase();
    const query: Record<string, string> = {};
    if (options?.searchParams) {
      options.searchParams.forEach((v, k) => {
        query[k] = v;
      });
    }

    const cleanPath = path.split("?")[0];
    const segments = cleanPath.split("/").filter(Boolean);
    const isPublic = segments[1] !== "admin";
    const resource = isPublic ? segments[1] : segments[2];
    const id = isPublic ? segments[2] : segments[3];
    const subAction = isPublic ? segments[3] : segments[4];

    let statusCode = 200;
    let responseData: unknown = { error: "Endpoint not found." };
    const responseHeaders = new Headers();
    const res = {
      status(c: number) {
        statusCode = c;
        return res;
      },
      set(nameOrHeaders: string | Record<string, string>, value?: string) {
        if (typeof nameOrHeaders === "string" && value !== undefined) {
          responseHeaders.set(nameOrHeaders, value);
        } else if (typeof nameOrHeaders !== "string") {
          Object.entries(nameOrHeaders).forEach(([name, headerValue]) => {
            responseHeaders.set(name, headerValue);
          });
        }
        return res;
      },
      setHeader(name: string, value: string) {
        responseHeaders.set(name, value);
        return res;
      },
      send(data: unknown) {
        responseData = data;
        return res;
      },
      json(d: unknown) {
        responseData = d;
        return res;
      },
    };
    const req = {
      params: { id, ...(id ? { identifier: id } : {}) },
      query,
      body: options?.body ?? {},
      get(header: string) {
        if (/token|key/i.test(header)) return process.env.ADMIN_API_TOKEN || "replace-with-a-random-token";
        return "";
      },
    };

    if (isPublic) {
      if (resource === "deals") await adminController.listPublicDeals(req, res);
      else if (resource === "enquiries" && method === "POST") await adminController.createPublicEnquiry(req, res);
      else if (resource === "testimonials") await adminController.listPublicTestimonials(req, res);
      else if (resource === "gallery") await adminController.listPublicGallery(req, res);
      else if (resource === "settings") await adminController.getPublicSettings(req, res);
    } else {
      if (resource === "overview" && method === "GET") {
        await adminController.getOverviewStats(req, res);
      } else if (resource === "bookings") {
        if (!id && method === "GET") await adminController.listBookings(req, res);
        else if (id && subAction === "status" && method === "PATCH") await adminController.updateBookingStatus(req, res);
        else if (id && method === "GET") await adminController.getBookingDetails(req, res);
      } else if (resource === "customers") {
        if (!id && method === "GET") await adminController.listCustomers(req, res);
        else if (id && method === "GET") await adminController.getCustomerDetails(req, res);
        else if (id && method === "PATCH") await adminController.updateCustomer(req, res);
        else if (id && method === "DELETE") await adminController.deleteCustomer(req, res);
      } else if (resource === "deals") {
        if (!id && method === "GET") await adminController.listDeals(req, res);
        else if (!id && method === "POST") await adminController.createDeal(req, res);
        else if (id && method === "PATCH") await adminController.updateDeal(req, res);
        else if (id && method === "DELETE") await adminController.deleteDeal(req, res);
      } else if (resource === "follow-ups") {
        if (!id && method === "GET") await adminController.listFollowUps(req, res);
        else if (!id && method === "POST") await adminController.createFollowUp(req, res);
        else if (id && ["PATCH", "PUT"].includes(method)) await adminController.updateFollowUp(req, res);
        else if (id && method === "DELETE") await adminController.deleteFollowUp(req, res);
      } else if (resource === "follow-up-reports") {
        const reports = await import("../backend/src/controllers/followUpReportController.js");
        if (!id && method === "GET") await reports.listFollowUpReports(req, res);
        else if (!id && method === "POST") await reports.createFollowUpReport(req, res);
        else if (id && subAction === "download" && method === "GET") await reports.downloadFollowUpReport(req, res);
        else if (id && method === "GET") await reports.getFollowUpReport(req, res);
        else if (id && method === "DELETE") await reports.deleteFollowUpReport(req, res);
      } else if (resource === "enquiries") {
        if (!id && method === "GET") await adminController.listEnquiries(req, res);
        else if (id && method === "PATCH") await adminController.updateEnquiryStatus(req, res);
        else if (id && method === "DELETE") await adminController.deleteEnquiry(req, res);
      } else if (resource === "testimonials") {
        if (!id && method === "GET") await adminController.listTestimonials(req, res);
        else if (!id && method === "POST") await adminController.createTestimonial(req, res);
        else if (id && method === "PATCH") await adminController.updateTestimonial(req, res);
        else if (id && method === "DELETE") await adminController.deleteTestimonial(req, res);
      } else if (resource === "gallery") {
        if (!id && method === "GET") await adminController.listGallery(req, res);
        else if (!id && method === "POST") await adminController.createGalleryItem(req, res);
        else if (id && method === "PATCH") await adminController.updateGalleryItem(req, res);
        else if (id && method === "DELETE") await adminController.deleteGalleryItem(req, res);
      } else if (resource === "settings") {
        if (method === "GET") await adminController.getSettings(req, res);
        else if (method === "PUT") await adminController.updateSettings(req, res);
      }
    }

    if (responseData instanceof Uint8Array) {
      return new NextResponse(new Uint8Array(responseData), {
        status: statusCode,
        headers: responseHeaders,
      });
    }
    return NextResponse.json(responseData, { status: statusCode });
  } catch (err: unknown) {
    const cause = err instanceof Error ? err : undefined;
    const code =
      cause && "code" in cause &&
      (typeof cause.code === "string" || typeof cause.code === "number")
        ? cause.code
        : undefined;
    console.error("Local backend dispatcher error.", {
      error: cause?.name ?? "UnknownError",
      ...(code !== undefined ? { code } : {}),
    });
    return NextResponse.json(
      { error: "An unexpected server error occurred." },
      { status: 500 },
    );
  }
}

export async function proxyAdminBackend(
  path: string,
  options?: {
    method?: string;
    body?: unknown;
    searchParams?: URLSearchParams;
    responseType?: "json" | "binary";
  },
) {
  if (!(await hasAdminSession())) {
    return NextResponse.json(
      { error: "Admin authorization required." },
      { status: 401 },
    );
  }

  const urlPath = options?.searchParams
    ? `${path}?${options.searchParams.toString()}`
    : path;

  const backendUrl = getBackendApiUrl(urlPath);
  const token = process.env.ADMIN_API_TOKEN?.trim() || "replace-with-a-random-token";

  if (backendUrl) {
    const headers: Record<string, string> = {
      "x-admin-api-token": token,
      "X-Admin-API-Key": token,
    };

    const init: RequestInit = {
      method: options?.method ?? "GET",
      headers,
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    };

    if (options?.body !== undefined) {
      headers["Content-Type"] = "application/json";
      init.body = JSON.stringify(options.body);
    }

    try {
      const response = await fetch(backendUrl, init);
      if (options?.responseType === "binary") {
        const headers = new Headers();
        for (const name of ["content-type", "content-disposition", "cache-control"]) {
          const value = response.headers.get(name);
          if (value) headers.set(name, value);
        }
        return new NextResponse(await response.arrayBuffer(), {
          status: response.status,
          headers,
        });
      }
      const payload = await response.json().catch(() => ({}));
      return NextResponse.json(payload, { status: response.status });
    } catch {
      // Backend on port 5000 not reachable; fall through to local database dispatcher
    }
  }

  return dispatchLocalBackend(path, options);
}

export async function proxyPublicBackend(
  path: string,
  options?: {
    method?: string;
    body?: unknown;
    searchParams?: URLSearchParams;
  },
) {
  const urlPath = options?.searchParams
    ? `${path}?${options.searchParams.toString()}`
    : path;

  const backendUrl = getBackendApiUrl(urlPath);

  if (backendUrl) {
    const headers: Record<string, string> = {};
    const init: RequestInit = {
      method: options?.method ?? "GET",
      headers,
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    };

    if (options?.body !== undefined) {
      headers["Content-Type"] = "application/json";
      init.body = JSON.stringify(options.body);
    }

    try {
      const response = await fetch(backendUrl, init);
      const payload = await response.json().catch(() => ({}));
      return NextResponse.json(payload, { status: response.status });
    } catch {
      // Backend unreachable; fall through to local database dispatcher
    }
  }

  return dispatchLocalBackend(path, options);
}
