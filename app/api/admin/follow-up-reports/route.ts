import { proxyAdminBackend } from "@/lib/admin-proxy";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  return proxyAdminBackend("/api/admin/follow-up-reports", { searchParams });
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  return proxyAdminBackend("/api/admin/follow-up-reports", {
    method: "POST",
    body,
  });
}
