import { proxyAdminBackend } from "@/lib/admin-proxy";

export async function GET() {
  return proxyAdminBackend("/api/admin/settings");
}

export async function PUT(request: Request) {
  const body = await request.json().catch(() => ({}));
  return proxyAdminBackend("/api/admin/settings", {
    method: "PUT",
    body,
  });
}
