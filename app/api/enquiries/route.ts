import { proxyPublicBackend } from "@/lib/admin-proxy";

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  return proxyPublicBackend("/api/enquiries", {
    method: "POST",
    body,
  });
}
