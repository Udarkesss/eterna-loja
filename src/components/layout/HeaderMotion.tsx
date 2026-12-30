"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

/** EN: Sent by the menu (useSectionNav) when it jumps to a section. PT: Enviado pelo menu quando salta para uma secção. */
export const SECTION_JUMP = "eterna:section-jump";

/**
 * EN: Home page on a computer: says when the header is off the videos and dark nights (data-solid: cream) and when it steps
 *     aside (data-away). Away when scrolling down or after a menu jump, so the section has the whole screen; back when
 *     scrolling up, at the top, or with the mouse at the top edge. The look is in Header.module.css; other pages and
 *     phones ignore both marks.
 * PT: Início no computador: diz quando o cabeçalho está fora dos vídeos e das noites (data-solid: creme) e quando recolhe
 *     (data-away). Recolhe ao descer ou depois de um salto do menu, para a secção ter o ecrã todo; volta ao subir, no
 *     topo, ou com o rato na borda de cima. O aspecto está no Header.module.css; as outras páginas e os telemóveis
 *     ignoram as duas marcas.
 */
export function HeaderMotion() {
  const pathname = usePathname();

  useEffect(() => {
    const header = document.querySelector<HTMLElement>("header");
    if (!header) return;
    // EN: Looked up each time: the page's content can arrive after the header. PT: Procurado de cada vez: o conteúdo
    //     da página pode chegar depois do cabeçalho.
    const heroOf = () => document.querySelector<HTMLElement>("[data-hero-full]");
    // EN: Cream unless the bar is wholly over the opening video, another video or the Natal & Réveillon nights
    //     (data-see-through; owner 2026-12-30): there it is see-through with light text.
    // PT: Creme, a não ser que a barra esteja toda sobre o vídeo de abertura, outro vídeo ou as noites de Natal e
    //     Réveillon (data-see-through; dona 30-12-2026): aí fica transparente com letras claras.
    // EN: Two of them in a row count as one, so the bar does not turn cream while crossing from one to the next; the
    //     second may still be sliding in (data-reveal), hence the slack.
    // PT: Duas seguidas contam como uma só, para a barra não ficar creme ao passar de uma para a outra; a segunda pode
    //     ainda estar a entrar (data-reveal), daí a folga.
    const isSolid = () => {
      const h = header.offsetHeight;
      let covered = 0;
      for (const el of document.querySelectorAll("[data-hero-full], [data-see-through]")) {
        const r = el.getBoundingClientRect();
        if (r.bottom > covered && r.top <= covered + (covered ? 40 : 8)) covered = r.bottom;
      }
      return covered < h;
    };
    let last = window.scrollY;
    let jumping = false;
    // EN: Shown only because the mouse is there. PT: À vista só porque o rato está lá.
    let peek = false;
    // EN: After a menu click the mouse is still on the menu: moving it there brings the menu back at once.
    // PT: Depois de clicar no menu o rato continua lá: basta mexê-lo para o menu voltar.
    let wide = false;
    let quiet = 0;

    const away = (on: boolean) => header.toggleAttribute("data-away", on);
    const update = () => {
      if (!heroOf()) return;
      const y = window.scrollY;
      const h = header.offsetHeight;
      header.toggleAttribute("data-solid", isSolid());
      if (jumping) {
        window.clearTimeout(quiet);
        quiet = window.setTimeout(() => (jumping = false), 160);
      } else if (y < 10 || y < last - 4) {
        peek = false;
        away(false);
      } else if (y > last + 4 && y > h) {
        peek = false;
        away(true);
      }
      last = y;
    };
    const onJump = () => {
      jumping = true;
      peek = false;
      wide = true;
      away(true);
      window.clearTimeout(quiet);
      quiet = window.setTimeout(() => (jumping = false), 400);
    };
    const onMouse = (e: MouseEvent) => {
      const inside = e.clientY <= header.offsetHeight;
      if (!inside) wide = false;
      if (jumping || !heroOf()) return;
      if (header.hasAttribute("data-away") && (e.clientY <= 10 || (wide && inside))) {
        peek = true;
        away(false);
      } else if (peek && !inside) {
        peek = false;
        away(true);
      }
    };

    update();
    if (window.scrollY > header.offsetHeight) {
      header.toggleAttribute("data-solid", isSolid());
      away(true);
    }
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    window.addEventListener("mousemove", onMouse, { passive: true });
    window.addEventListener(SECTION_JUMP, onJump);
    return () => {
      window.clearTimeout(quiet);
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
      window.removeEventListener("mousemove", onMouse);
      window.removeEventListener(SECTION_JUMP, onJump);
      header.removeAttribute("data-solid");
      header.removeAttribute("data-away");
    };
  }, [pathname]);

  return null;
}
