import { proxyAdminBackend } from "@/lib/admin-proxy";

export async function GET() {
  return proxyAdminBackend("/api/admin/testimonials");
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  return proxyAdminBackend("/api/admin/testimonials", {
    method: "POST",
    body,
  });
}
