"use client";

import { useEffect } from "react";

/**
 * EN: One browser keeps one team session: signing in as someone else in another tab replaces it. Every open back-office
 *     tab then reloads, so none keeps showing the previous person's menu (owner 2026-12-13: "Sem acesso" under her own
 *     menu after testing a driver account).
 * PT: Um browser guarda uma só sessão da equipa: entrar como outra pessoa noutro separador substitui-a. Os separadores
 *     abertos da gestão recarregam, para nenhum ficar com o menu da pessoa anterior (dona 13-12-2026: «Sem acesso» por
 *     baixo do seu próprio menu depois de testar uma conta de entregador).
 */
const KEY = "eterna.staff";

export function SessionWatch({ id }: { id: string }) {
  useEffect(() => {
    try {
      window.localStorage.setItem(KEY, id);
    } catch {
      return;
    }
    const onStorage = (e: StorageEvent) => {
      if (e.key === KEY && e.newValue && e.newValue !== id) window.location.reload();
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [id]);
  return null;
}
