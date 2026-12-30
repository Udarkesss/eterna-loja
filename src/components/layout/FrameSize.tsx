"use client";

import { useEffect } from "react";

/**
 * EN: Keeps two sizes exact on every screen and zoom level (owner 2026-11-30: no light strip under the full-screen
 *     sections): --nav-h = the sticky header's real height (with its border), and --bar-h = the black announcement
 *     bar above it (0 when there is none). Full-screen sections use 100svh − --header-h, so they end exactly at the
 *     bottom of the screen; the first one (hero) also takes away --bar-h, so it fits the first screen with the bar.
 *     tokens.css keeps the design values as a fallback and works out --header-h from it (0 when the header floats).
 * PT: Mantém duas medidas exactas em qualquer ecrã e zoom (dona 30-11-2026: sem faixa clara por baixo das secções de
 *     ecrã inteiro): --nav-h = altura real do cabeçalho fixo (com a borda) e --bar-h = a faixa preta de anúncio por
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
      root.style.setProperty("--nav-h", `${header.offsetHeight}px`);
      // EN: Only a bar in the page flow ("fixa") pushes the hero down. The "auto" bar floats over the page and moves the
      //     header over the hero instead, so the hero keeps the full screen (else a strip of the next section showed).
      // PT: Só a faixa no fluxo da página ("fixa") empurra o topo. A faixa "auto" flutua por cima e desce o cabeçalho
      //     sobre o topo, por isso o topo fica com o ecrã inteiro (senão via-se uma faixa da secção seguinte).
      const inFlow = bar && getComputedStyle(bar).position !== "fixed";
      root.style.setProperty("--bar-h", `${inFlow ? bar.offsetHeight : 0}px`);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(header);
    if (bar) observer.observe(bar);
    return () => {
      observer.disconnect();
      root.style.removeProperty("--nav-h");
      root.style.removeProperty("--bar-h");
    };
  }, []);
  return null;
}
