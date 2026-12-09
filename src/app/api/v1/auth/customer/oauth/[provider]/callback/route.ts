import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { fetchProfile, signInWithProfile, type SocialProvider } from "@/server/auth/social";
import { AppError } from "@/server/errors";
import { OAUTH_COOKIE, oauthOrigin, safeNext, withStatus } from "../../shared";

/**
 * GET /api/v1/auth/customer/oauth/{google|facebook}/callback?code=…&state=…
 * EN: The provider sends the visitor back here. The state must match the cookie set at the start; then the account is
 *     found, linked or created, and she returns to the page she came from.
 * PT: O fornecedor devolve a visitante aqui. O estado tem de bater com o cookie do início; depois a conta é encontrada,
 *     ligada ou criada, e ela volta à página de onde veio.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ provider: string }> }) {
  const { provider } = await params;
  const jar = await cookies();
  const raw = jar.get(OAUTH_COOKIE)?.value;
  jar.delete({ name: OAUTH_COOKIE, path: "/api/v1/auth/customer/oauth" });

  let saved: { state?: string; provider?: string; next?: string; back?: string } = {};
  try {
    saved = raw ? JSON.parse(raw) : {};
  } catch {
    saved = {};
  }
  const next = safeNext(saved.next);
  const failTo = safeNext(saved.back ?? saved.next);
  const back = (status: string) => NextResponse.redirect(new URL(withStatus(failTo, status), request.url));

  const q = request.nextUrl.searchParams;
  const code = q.get("code");
  if (q.get("error")) return back("cancelado");
  if (!code || !saved.state || saved.state !== q.get("state") || saved.provider !== provider) return back("falhou");

  try {
    const profile = await fetchProfile(provider as SocialProvider, oauthOrigin(request), code);
    await signInWithProfile(provider as SocialProvider, profile, next.startsWith("/en") ? "en" : "pt");
  } catch (e) {
    if (e instanceof AppError && e.message === "SOCIAL_TAKEN") return back("outra-conta");
    if (!(e instanceof AppError)) console.error("[oauth]", provider, e);
    return back("falhou");
  }
  return NextResponse.redirect(new URL(withStatus(next, "ok"), request.url));
}
