"use client";

import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useI18n } from "@/i18n/I18nProvider";
import { SECTION_JUMP } from "./HeaderMotion";

/** EN: Home sections the menu points to (design V3, "Início — navegação"). PT: Secções do Início ligadas no menu. */
export const HOME_SECTIONS = ["saldos", "natal-reveillon", "colecao", "ocasioes", "noivas", "acessorios", "modeladores", "sobre", "contactos"] as const;

const headerHeight = () => document.querySelector("header")?.getBoundingClientRect().height ?? 0;

/** EN: Position in the page without transforms (sections fading in move 28 px). PT: Posição sem transformações. */
function pageTop(el: HTMLElement): number {
  let y = 0;
  for (let n: HTMLElement | null = el; n; n = n.offsetParent as HTMLElement | null) y += n.offsetTop;
  return y;
}

const smooth = (): ScrollBehavior => (window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth");

/** EN: Scroll target of a home section (or the top). PT: Destino do scroll de uma secção do Início (ou o topo). */
function sectionTop(id: string): number {
  const el = id ? document.getElementById(id) : null;
  // EN: The section's own scroll-margin-top (CSS) when it has one, so menu clicks and #links land at the same place.
  // PT: O scroll-margin-top da secção (CSS), para o clique no menu e os links com # pararem no mesmo sítio.
  const margin = el ? parseFloat(getComputedStyle(el).scrollMarginTop) : 0;
  // EN: Exactly below the header: one pixel more showed a strip of the next section at the bottom.
  // PT: Exactamente abaixo do cabeçalho: um pixel a mais mostrava uma faixa da secção seguinte em baixo.
  if (!el) return 0;
  // EN: Floating header (home page, computer): it steps aside, so the section starts at the very top of the screen.
  // PT: Cabeçalho flutuante (Início, computador): recolhe, por isso a secção começa mesmo no topo do ecrã.
  const floats = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--header-h")) === 0;
  return pageTop(el) - (margin > 0 || floats ? margin : headerHeight());
}

/**
 * EN: "Back" after jumping to a section from the menu returns to where the visitor was (the top of the home page
 *     first), instead of leaving the site (owner 2026-12-09). The first jump adds one history entry; further jumps
 *     replace it. One listener for the whole page, however many menus use the hook.
 * PT: O "voltar" depois de saltar para uma secção pelo menu regressa onde a visitante estava (primeiro o topo do
 *     Início) em vez de sair do site (dona 09-12-2026). O primeiro salto junta uma entrada ao histórico; os seguintes
 *     substituem-na. Um só ouvinte para a página, por muitos menus que usem o hook.
 */
type NavState = { __section?: boolean } | null;
let onSectionEntry = false;
let users = 0;
function onPop(e: PopStateEvent) {
  const was = onSectionEntry;
  onSectionEntry = !!(e.state as NavState)?.__section;
  if (!was && !onSectionEntry) return;
  const id = decodeURIComponent(window.location.hash.slice(1));
  if (id) window.dispatchEvent(new Event(SECTION_JUMP));
  window.scrollTo({ top: sectionTop(id), behavior: smooth() });
  // EN: Back on the page's own entry: the browser may restore scroll again for later visits. PT: O browser volta a
  //     poder repor o scroll nas visitas seguintes.
  if (!onSectionEntry) window.history.scrollRestoration = "auto";
}

/**
 * EN: Menu behaviour of design V3: on the home page each item scrolls smoothly to its section (below the sticky header)
 *     and the section in view is marked; on other pages it opens the home page at that section. From the section the
 *     visitor then enters the pages. The logo scrolls back to the top.
 * PT: Comportamento do menu do V3: no Início cada item desliza até à sua secção (por baixo do cabeçalho fixo) e a
 *     secção à vista fica marcada; noutras páginas abre o Início nessa secção. Da secção entra-se depois nas páginas.
 *     O logótipo volta ao topo.
 */
export function useSectionNav() {
  const { locale } = useI18n();
  const pathname = usePathname();
  const router = useRouter();
  const onHome = pathname === `/${locale}` || pathname === `/${locale}/`;
  const [active, setActive] = useState("");

  useEffect(() => {
    if (users++ === 0) {
      onSectionEntry = !!(window.history.state as NavState)?.__section;
      window.addEventListener("popstate", onPop);
    }
    return () => {
      if (--users === 0) window.removeEventListener("popstate", onPop);
    };
  }, []);

  useEffect(() => {
    if (!onHome) return setActive("");
    let ticking = false;
    const update = () => {
      ticking = false;
      const limit = headerHeight() + 24;
      let current = "";
      for (const id of HOME_SECTIONS) {
        const el = document.getElementById(id);
        if (el && el.getBoundingClientRect().top - limit <= 0) current = id;
      }
      setActive(current);
    };
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [onHome]);

  const go = useCallback(
    (id: string) => {
      if (!onHome) return router.push(`/${locale}${id ? `#${id}` : ""}`);
      const el = id ? document.getElementById(id) : null;
      const wrapper = el?.closest<HTMLElement>("[data-reveal]");
      // EN: No entrance movement on a jump: the page would snap to where the section was mid-way (28px off).
      // PT: Sem movimento de entrada num salto: a página encaixava onde a secção ia a meio (28px ao lado).
      if (wrapper) {
        wrapper.style.transition = "none";
        wrapper.dataset.in = "";
      }
      const state = (window.history.state ?? {}) as Record<string, unknown>;
      // EN: Logo from a section: the same as "back" (the listener scrolls to the top). PT: Logótipo numa secção = "voltar".
      if (!id && state.__section) return window.history.back();
      // EN: Next.js's own state is kept in the entry. Scroll restoration off, so "back" lands where onPop scrolls
      //     (the browser would otherwise put back a half-way position).
      // PT: O estado do Next.js fica na entrada. Sem reposição automática do scroll, para o "voltar" parar onde o onPop
      //     manda (senão o browser repunha uma posição a meio caminho).
      if (id && !state.__section) {
        window.history.scrollRestoration = "manual";
        window.history.pushState({ ...state, __section: true }, "", `#${id}`);
      } else window.history.replaceState(state, "", id ? `#${id}` : window.location.pathname);
      if (id) window.dispatchEvent(new Event(SECTION_JUMP));
      window.scrollTo({ top: sectionTop(id), behavior: smooth() });
      onSectionEntry = !!id || !!state.__section;
    },
    [onHome, locale, router],
  );

  return { active, go, onHome };
}
