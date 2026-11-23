import { proxyAdminBackend } from "@/lib/admin-proxy";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  return proxyAdminBackend(`/api/admin/bookings/${encodeURIComponent(id)}`);
}
