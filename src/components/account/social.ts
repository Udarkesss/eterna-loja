import type { Dictionary } from "@/i18n";

/**
 * EN: "Continuar com Google / Facebook" from the browser: the button is a plain navigation to the start route, which
 *     comes back with ?entrar=… (ok · cancelado · falhou · outra-conta · indisponivel).
 * PT: "Continuar com Google / Facebook" no browser: o botão navega para a rota de início, que volta com ?entrar=….
 */
export function startSocial(provider: "google" | "facebook", next: string, back: string) {
  const q = new URLSearchParams({ next, back });
  window.location.assign(`/api/v1/auth/customer/oauth/${provider}?${q}`);
}

/** EN: Current page without ?entrar (the place to come back to). PT: A página actual sem o ?entrar. */
export function herePath(): string {
  const url = new URL(window.location.href);
  url.searchParams.delete("entrar");
  return url.pathname + url.search + url.hash;
}

/**
 * EN: Reads ?entrar once, removes it from the address bar, and returns the message to show (or null).
 * PT: Lê o ?entrar uma vez, tira-o da barra de endereço e devolve a mensagem a mostrar (ou null).
 */
export function takeSocialStatus(dict: Dictionary): { ok: boolean; text: string } | null {
  const url = new URL(window.location.href);
  const status = url.searchParams.get("entrar");
  if (!status) return null;
  url.searchParams.delete("entrar");
  window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
  const a = dict.account;
  switch (status) {
    case "ok":
      return { ok: true, text: a.socialLinked };
    case "indisponivel":
      return { ok: true, text: a.socialOff };
    case "outra-conta":
      return { ok: false, text: a.socialTaken };
    case "falhou":
      return { ok: false, text: a.socialFailed };
    default:
      return null;
  }
}
