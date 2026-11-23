import { proxyAdminBackend } from "@/lib/admin-proxy";

export async function GET() {
  return proxyAdminBackend("/api/admin/overview");
}
