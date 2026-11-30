"use client";

import { useEffect } from "react";

/**
 * EN: Keeps two sizes exact on every screen and zoom level (owner 2026-11-30: no light strip under the full-screen
 *     sections): --header-h = the sticky header's real height (with its border), and --bar-h = the black announcement
 *     bar above it (0 when there is none). Full-screen sections use 100svh − --header-h, so they end exactly at the
 *     bottom of the screen; the first one (hero) also takes away --bar-h, so it fits the first screen with the bar.
 *     tokens.css keeps the design values as a fallback before this runs.
 * PT: Mantém duas medidas exactas em qualquer ecrã e zoom (dona 30-11-2026: sem faixa clara por baixo das secções de
 *     ecrã inteiro): --header-h = altura real do cabeçalho fixo (com a borda) e --bar-h = a faixa preta de anúncio por
 *     cima (0 quando não há). As secções de ecrã inteiro usam 100svh − --header-h e acabam certas no fundo do ecrã; a
 *     primeira (topo) tira também --bar-h, para caber no primeiro ecrã com a faixa. O tokens.css guarda os valores do
 *     design até isto correr.
 */
export function FrameSize() {
  useEffect(() => {
    const root = document.documentElement;
    const header = document.querySelector<HTMLElement>("header");
    if (!header) return;
    const bar = document.querySelector<HTMLElement>("[data-ann]");
    const update = () => {
      root.style.setProperty("--header-h", `${header.offsetHeight}px`);
      root.style.setProperty("--bar-h", `${bar?.offsetHeight ?? 0}px`);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(header);
    if (bar) observer.observe(bar);
    return () => {
      observer.disconnect();
      root.style.removeProperty("--header-h");
      root.style.removeProperty("--bar-h");
    };
  }, []);
  return null;
}
