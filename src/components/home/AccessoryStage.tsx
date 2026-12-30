"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { RichText } from "@/components/ui/RichText";
import { SiteImage } from "@/components/ui/SiteImage";
import { useI18n } from "@/i18n/I18nProvider";
import { productHref, resolveHref } from "@/lib/links";
import type { Cutout } from "@/server/cutouts";
import styles from "./AccessoryStage.module.css";

export interface AccessoryTab {
  label: string;
  body: string;
  linkLabel: string;
  href: string;
  image: string;
  imagePhone?: string;
}

/** EN: Small things stay small beside a handbag. PT: O que é pequeno fica pequeno ao lado de uma carteira. */
const SMALL = new Set(["bijuteria", "tiaras-noiva"]);

/**
 * EN: Places around the word, in % of its half (centre of the piece), tilt in degrees and how much it follows the mouse.
 * PT: Lugares à volta da palavra, em % da metade (centro da peça), inclinação em graus e quanto segue o rato.
 */
const PLACES: { x: number; y: number; tilt: number; depth: number }[][] = [
  [
    { x: 19, y: 22, tilt: -7, depth: 16 },
    { x: 80, y: 79, tilt: 5, depth: 22 },
    { x: 54, y: 9, tilt: 0, depth: 34 },
    { x: 82, y: 24, tilt: 6, depth: 12 },
    { x: 17, y: 78, tilt: -4, depth: 26 },
    { x: 48, y: 92, tilt: 0, depth: 38 },
  ],
  [
    { x: 14, y: 23, tilt: -4, depth: 12 },
    { x: 80, y: 17, tilt: 6, depth: 14 },
    { x: 78, y: 79, tilt: 3, depth: 26 },
    { x: 20, y: 81, tilt: -6, depth: 18 },
  ],
];

/**
 * EN: Accessories (owner 2026-12-30: "a completely different view, no slides"): the pieces themselves, loose on the page
 *     around two big words, Festa and Executivos. The photos' white ground melts into the cream (multiply), both worlds
 *     are in sight at once, and each piece opens its page. Pointing at one world quiets the other; the pieces breathe
 *     and follow the mouse a little, each at its own depth. Phones: one world under the other.
 * PT: Acessórios (dona 30-12-2026: «uma visualização super diferente, sem slides»): as próprias peças, soltas na página à
 *     volta de duas palavras grandes, Festa e Executivos. O branco das fotos desaparece no creme (multiply), os dois
 *     mundos vêem-se ao mesmo tempo e cada peça abre a sua página. Apontar para um mundo acalma o outro; as peças
 *     respiram e seguem um pouco o rato, cada uma à sua profundidade. Telemóvel: um mundo por baixo do outro.
 */
export function AccessoryStage({ eyebrow, title, worlds }: { eyebrow: string; title: string; worlds: (AccessoryTab & { pieces: Cutout[] })[] }) {
  const { locale } = useI18n();
  const section = useRef<HTMLElement>(null);
  const [seen, setSeen] = useState(false);

  useEffect(() => {
    const el = section.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([e]) => {
        el.toggleAttribute("data-live", e.isIntersecting);
        if (e.isIntersecting && e.intersectionRatio > 0.15) setSeen(true);
      },
      { threshold: [0, 0.2] },
    );
    io.observe(el);

    // EN: Follow the mouse with a little delay; stops by itself once settled. PT: Segue o rato com um pequeno atraso; pára sozinho.
    if (!window.matchMedia("(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)").matches) return () => io.disconnect();
    const pieces = [...el.querySelectorAll<HTMLElement>("[data-depth]")].map((p) => ({ p, depth: Number(p.dataset.depth) }));
    const to = { x: 0, y: 0 };
    const at = { x: 0, y: 0 };
    let frame = 0;
    const step = () => {
      at.x += (to.x - at.x) * 0.07;
      at.y += (to.y - at.y) * 0.07;
      for (const { p, depth } of pieces) p.style.transform = `translate3d(${(-at.x * depth).toFixed(2)}px, ${(-at.y * depth).toFixed(2)}px, 0)`;
      frame = Math.abs(to.x - at.x) + Math.abs(to.y - at.y) > 0.002 ? requestAnimationFrame(step) : 0;
    };
    const aim = (x: number, y: number) => {
      to.x = x;
      to.y = y;
      frame ||= requestAnimationFrame(step);
    };
    const onMove = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      aim(((e.clientX - r.left) / r.width) * 2 - 1, ((e.clientY - r.top) / r.height) * 2 - 1);
    };
    const onLeave = () => aim(0, 0);
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerleave", onLeave);
    return () => {
      io.disconnect();
      cancelAnimationFrame(frame);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerleave", onLeave);
    };
  }, []);

  return (
    <section id="acessorios" ref={section} className={styles.stage} data-seen={seen ? "" : undefined}>
      <header className={styles.head}>
        <span className="eyebrow">{eyebrow}</span>
        <h2 className={styles.title}>
          <RichText text={title} />
        </h2>
      </header>
      <div className={styles.worlds}>
        {worlds.map((w, i) => (
          <div key={w.href} className={styles.world}>
            {w.pieces.map((p, j) => {
              const place = PLACES[i % 2][j];
              return (
                <Link
                  key={p.slug}
                  href={productHref(p.slug, locale)}
                  className={styles.piece}
                  aria-label={[p.typeName, p.name].filter(Boolean).join(" ")}
                  data-depth={place.depth}
                  draggable={false}
                  style={{ "--x": `${place.x}%`, "--y": `${place.y}%`, "--tilt": `${place.tilt}deg`, "--size": SMALL.has(p.type) ? 0.5 : 1, "--root": Math.sqrt(p.ratio).toFixed(3), "--i": i * 2 + j } as CSSProperties}
                >
                  <span className={styles.cut} style={{ aspectRatio: p.ratio }}>
                    <Image
                      src={p.url}
                      alt=""
                      width={640}
                      height={640}
                      sizes="(min-width: 768px) 420px, 60vw"
                      draggable={false}
                      style={{ width: `${100 / p.w}%`, height: `${100 / p.h}%`, left: `${(-p.x / p.w) * 100}%`, top: `${(-p.y / p.h) * 100}%` }}
                    />
                  </span>
                  <span className={styles.name}>{p.name}</span>
                </Link>
              );
            })}
            <div className={styles.word}>
              {/* EN: Too few loose pieces: the photo from Gestão. PT: Poucas peças soltas: a foto da gestão. */}
              {w.pieces.length < 3 && (
                <span className={styles.spare}>
                  <SiteImage src={w.image} phone={w.imagePhone} alt="" fill sizes="200px" />
                </span>
              )}
              <Link href={resolveHref(w.href, locale)} className={styles.big}>
                {w.label}
              </Link>
              <p className={styles.body}>{w.body}</p>
              <Link href={resolveHref(w.href, locale)} className={styles.link}>
                {w.linkLabel}
              </Link>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
