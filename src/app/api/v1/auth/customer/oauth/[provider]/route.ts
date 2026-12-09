import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { randomToken } from "@/server/auth/crypto";
import { authorizeUrl, SOCIAL_PROVIDERS, socialAvailable, type SocialProvider } from "@/server/auth/social";
import { OAUTH_COOKIE, oauthOrigin, safeNext, withStatus } from "../shared";

/**
 * GET /api/v1/auth/customer/oauth/{google|facebook}?next=/pt/account&back=/pt/sign-in
 * EN: Starts "Continuar com Google / Facebook": remembers where to return (and a one-time state against forged
 *     returns) in a short cookie, then sends the visitor to the provider. Keys missing in Gestão → back with a notice.
 * PT: Começa o "Continuar com Google / Facebook": guarda para onde voltar (e um estado de uso único contra regressos
 *     falsos) num cookie curto e envia a visitante ao fornecedor. Sem chaves na gestão → volta com um aviso.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ provider: string }> }) {
  const { provider } = await params;
  const next = safeNext(request.nextUrl.searchParams.get("next"));
  // EN: Where to show a failure (the sign-in page itself). PT: Onde mostrar uma falha (a própria página de entrar).
  const back = safeNext(request.nextUrl.searchParams.get("back") ?? next);
  if (!SOCIAL_PROVIDERS.includes(provider as SocialProvider)) return NextResponse.redirect(new URL(next, request.url));
  const p = provider as SocialProvider;
  if (!(await socialAvailable(p))) return NextResponse.redirect(new URL(withStatus(back, "indisponivel"), request.url));

  const state = randomToken(24);
  const locale = next.startsWith("/en") ? "en" : "pt";
  (await cookies()).set(OAUTH_COOKIE, JSON.stringify({ state, provider: p, next, back }), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/api/v1/auth/customer/oauth",
    maxAge: 600,
  });
  return NextResponse.redirect(await authorizeUrl(p, oauthOrigin(request), state, locale));
}
