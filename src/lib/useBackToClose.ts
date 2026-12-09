"use client";

import { useCallback, useEffect, useRef } from "react";

/**
 * EN: Phone "back" closes the open panel first (menu, quick cart, filters, chat, photo viewer) instead of leaving the
 *     page, like a native app (owner 2026-12-09). Opening adds one history entry for the panel; "back" removes it and
 *     closes. `dismiss()` is for the panel's own close buttons: it goes back over that entry, so no dead "back" is left.
 *     Links that open another page just navigate (the entry stays as the previous page, which is correct).
 * PT: O "voltar" do telemóvel fecha primeiro o painel aberto (menu, carrinho rápido, filtros, chat, fotos) em vez de
 *     sair da página, como numa app (dona 09-12-2026). Abrir junta uma entrada no histórico; "voltar" tira-a e fecha.
 *     `dismiss()` é para os botões de fechar do painel: volta por cima dessa entrada, para não sobrar um "voltar" morto.
 */
export function useBackToClose(open: boolean, close: () => void): () => void {
  const closeRef = useRef(close);
  useEffect(() => {
    closeRef.current = close;
  });

  useEffect(() => {
    if (!open) return;
    // EN: Keep Next.js's own state in the entry so its router treats "back" as the same page.
    // PT: Manter o estado do Next.js na entrada para o router tratar o "voltar" como a mesma página.
    window.history.pushState({ ...(window.history.state ?? {}), __panel: true }, "");
    const onPop = () => closeRef.current();
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [open]);

  return useCallback(() => {
    if ((window.history.state as { __panel?: boolean } | null)?.__panel) window.history.back();
    else closeRef.current();
  }, []);
}
