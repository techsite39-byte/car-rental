import { proxyPublicBackend } from "@/lib/admin-proxy";

export async function GET() {
  return proxyPublicBackend("/api/testimonials");
}
