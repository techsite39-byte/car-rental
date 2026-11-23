import { proxyAdminBackend } from "@/lib/admin-proxy";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const body = await request.json().catch(() => ({}));
  return proxyAdminBackend(
    `/api/admin/bookings/${encodeURIComponent(id)}/status`,
    {
      method: "PATCH",
      body,
    },
  );
}
