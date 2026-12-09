import type { NextRequest } from "next/server";

/**
 * EN: Helpers shared by the start and return of "Continuar com Google / Facebook".
 * PT: Ajudas partilhadas pelo início e pelo regresso do "Continuar com Google / Facebook".
 */
export const OAUTH_COOKIE = "eterna_oauth";

/** EN: Only local store pages, never another site. PT: Só páginas da loja, nunca outro site. */
export function safeNext(next: string | null | undefined): string {
  return next && /^\/(pt|en)(\/|$|\?|#)/.test(next) && !next.startsWith("//") ? next : "/pt/account";
}

/** EN: Adds ?entrar=… (read by the sign-in and account pages). PT: Junta ?entrar=… (lido pelas páginas de entrar e conta). */
export function withStatus(next: string, status: string): string {
  const [path, hash] = next.split("#");
  return `${path}${path.includes("?") ? "&" : "?"}entrar=${status}${hash ? `#${hash}` : ""}`;
}

/**
 * EN: The address the visitor is on (the start cookie only comes back to the same address). Must be one of the return
 *     addresses saved in the provider's console — Gestão → Definições lists them.
 * PT: O endereço em que a visitante está (o cookie do início só volta ao mesmo endereço). Tem de ser um dos endereços
 *     de regresso guardados na consola do fornecedor — Gestão → Definições mostra-os.
 */
export function oauthOrigin(request: NextRequest): string {
  return request.nextUrl.origin;
}
