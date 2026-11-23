import { proxyAdminBackend } from "@/lib/admin-proxy";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  return proxyAdminBackend("/api/admin/customers", { searchParams });
}
