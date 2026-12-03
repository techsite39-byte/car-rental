import { proxyAdminBackend } from "@/lib/admin-proxy";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const body = await request.json().catch(() => ({}));
  return proxyAdminBackend(`/api/admin/follow-ups/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body,
  });
}

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const body = await request.json().catch(() => ({}));
  return proxyAdminBackend(`/api/admin/follow-ups/${encodeURIComponent(id)}`, {
    method: "PUT",
    body,
  });
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  return proxyAdminBackend(`/api/admin/follow-ups/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}