import { headers } from "next/headers";

// Base URL used in outbound links (e.g. Clerk invitation emails).
// Prefers NEXT_PUBLIC_APP_URL unless it points at localhost while we're being served from elsewhere;
// otherwise derives it from the incoming request so production never emails localhost links.
export async function getAppUrl(): Promise<string> {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/+$/, "");
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? (host?.startsWith("localhost") ? "http" : "https");
  const fromRequest = host ? `${proto}://${host}` : undefined;

  if (configured && !/localhost|127\.0\.0\.1/.test(configured)) return configured;
  return fromRequest ?? configured ?? "http://localhost:3000";
}
