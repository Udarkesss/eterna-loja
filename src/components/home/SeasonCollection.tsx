import Image from "next/image";
import Link from "next/link";
import { Fragment, type CSSProperties } from "react";
import { SiteImage } from "@/components/ui/SiteImage";
import { getDictionary } from "@/i18n";
import { productHref, resolveHref } from "@/lib/links";
import type { CategoryDTO, Locale, ProductDTO } from "@/types";
import { InView } from "./HolidayInteractive";
import styles from "./SeasonCollection.module.css";

/**
 * EN: The seasonal collection on the home page, one section. The photo opens from an arch, like the arcades of the first
 *     shoot, while the collection's name parts to each side ("Colecção" | the name; the old home phrase left for good,
 *     owner 2026-12-29), and the collection's message and button rise on the photo. Then Festa and Executiva, each in its own
 *     arch traced by a gold thread, with three pieces. The button closes the section, in a gold "door" that opens on
 *     hover, after she has seen it all (owner 2026-12-13: a button on the photo sent her away too soon). The scroll scene needs scroll-driven animations; without them,
 *     or with "reduce motion", the same content is shown still: the name, the photo with the message, the arches.
 * PT: A colecção sazonal no Início, numa só secção. A foto abre-se a partir de um arco, como as arcadas da primeira
 *     sessão, enquanto o nome da colecção se afasta para os lados («Colecção» | o nome; a frase antiga saiu de vez,
 *     dona 29-12-2026),
 *     e a mensagem e o botão da colecção sobem na foto. Depois Festa e Executiva, cada uma no seu arco desenhado por um
 *     fio dourado, com três peças. O botão fecha a secção, numa «porta» dourada que se abre ao passar o rato, depois de
 *     ver tudo (dona 13-12-2026: o botão na foto mandava-a embora cedo demais). Sem animações ligadas ao scroll, ou com «reduzir movimento», fica tudo parado.
 */

export interface SeasonIntro {
  body: string;
  cta: { label: string; href: string };
}

export interface SeasonLine {
  eyebrow: string;
  title: string;
  image: string;
  imagePhone?: string;
  position: string;
  href: string | null;
  label: string | null;
  products: ProductDTO[];
}

// EN: "Colecção" | the name, one each side of the arch. PT: «Colecção» | o nome, um de cada lado do arco.
function sides(name: string, locale: Locale): [string, string] {
  const word = locale === "pt" ? "Colecção" : "Collection";
  const own = name.replace(/^(colec[cç][aã]o|cole[cç][aã]o|collection)\s+/i, "").replace(/\*/g, "").trim();
  return [word, `*${own}*`];
}

// EN: Each word in its own mask, rising one after the other; *italic* and **bold** may cover several words.
// PT: Cada palavra na sua máscara, a subir uma após outra; *itálico* e **negrito** podem abranger várias palavras.
function Words({ text, start }: { text: string; start: number }) {
  const words = text
    .split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g)
    .flatMap((part) => {
      const kind = part.startsWith("**") && part.endsWith("**") ? "strong" : part.startsWith("*") && part.endsWith("*") && part.length > 2 ? "em" : null;
      const inner = kind === "strong" ? part.slice(2, -2) : kind === "em" ? part.slice(1, -1) : part;
      return inner.split(/\s+/).filter(Boolean).map((w) => ({ w, kind }));
    });
  return words.map(({ w, kind }, i) => (
    <Fragment key={i}>
      {i > 0 && !/^[,.;:!?]/.test(w) && " "}
      <span className={styles.word}>
        <span style={{ "--i": start + i } as CSSProperties}>{kind === "strong" ? <strong>{w}</strong> : kind === "em" ? <em>{w}</em> : w}</span>
      </span>
    </Fragment>
  ));
}

const photoOf = (p: ProductDTO) => p.images[0]?.url ?? null;

export function SeasonCollection({ collection, intro, lines, pieces, locale }: { collection: CategoryDTO; intro: SeasonIntro; lines: SeasonLine[]; pieces: number; locale: Locale }) {
  const t = getDictionary(locale).home;
  const [a, b] = sides(collection.name, locale);
  const edition = collection.details?.edition;
  const season = collection.details?.season;
  return (
    <section id="colecao" className={styles.season} aria-label={collection.name}>
      <InView className={styles.scene}>
        <div className={styles.sticky}>
          {collection.imageUrl && (
            <div className={styles.arch}>
              <div className={styles.archPhoto}>
                <Image src={collection.imageUrl} alt={collection.name} fill priority={false} sizes="100vw" style={{ objectPosition: "center 42%" }} />
              </div>
              <span className={styles.archScrim} aria-hidden="true" />
            </div>
          )}
          <div className={`page-x ${styles.phrase}`}>
            <h2 className={styles.flanks}>
              <span className={styles.flankA}>
                <Words text={a} start={0} />
              </span>
              <span className={styles.flankB}>
                <Words text={b} start={a.split(/\s+/).length} />
              </span>
            </h2>
          </div>
          {(edition || season) && (
            <div className={`page-x ${styles.reveal}`}>
              {edition && <span className={styles.edition}>{edition}</span>}
              {season && <span className={styles.seasonLine}>{season}</span>}
            </div>
          )}
        </div>
      </InView>

      {/* EN: The collection's message, under the photo (the cover keeps its own lettering clear). PT: A mensagem da
          colecção, por baixo da foto (a capa fica com as suas letras livres). */}
      {intro.body && (
        <InView className={`page-x ${styles.message}`}>
          <p>
            <Words text={intro.body} start={0} />
          </p>
        </InView>
      )}
      {lines.length > 0 && (
        <div className={`page-x ${styles.lines}`}>
          {lines.map((line, i) => {
            const photo = (
              <>
                <SiteImage src={line.image} phone={line.imagePhone} alt={line.eyebrow} fill sizes="(min-width: 768px) 45vw, 100vw" style={{ objectPosition: line.position }} />
                <span className={styles.lineShade} aria-hidden="true" />
                {/* EN: The line's name inside the arch, at the bottom, over the darker shade (owner 2026-12-19).
                    PT: O nome da linha dentro do arco, em baixo, sobre o degradê mais escuro (dona 19-12-2026). */}
                <span className={styles.lineName}>{line.eyebrow}</span>
              </>
            );
            return (
              <InView key={line.eyebrow} className={styles.line}>
                <div className={styles.lineFrame} style={{ "--n": i } as CSSProperties}>
                  {line.href ? (
                    <Link href={resolveHref(line.href, locale)} className={styles.lineArch} aria-label={line.label ? `${line.label} · ${line.eyebrow}` : line.eyebrow}>
                      {photo}
                    </Link>
                  ) : (
                    <div className={styles.lineArch}>{photo}</div>
                  )}
                  {/* EN: The gold thread that traces the arch, a little wider and longer than the photo; drawn with CSS so
                      it follows the arch's exact curve. PT: O fio dourado que desenha o arco, um pouco mais largo e
                      comprido do que a foto; feito com CSS para seguir a curva exacta do arco. */}
                  <span className={styles.thread} aria-hidden="true" />
                </div>
                <div className={styles.lineText}>
                  <span className={styles.lineTitle}>{line.title}</span>
                  {line.products.length > 0 && (
                    <ul className={styles.thumbs}>
                      {line.products.slice(0, 3).map((p, k) => {
                        const src = photoOf(p);
                        return (
                          <li key={p.id} style={{ "--k": k } as CSSProperties}>
                            <Link href={productHref(p.slug, locale)} className={styles.thumb} aria-label={p.name}>
                              {src && <Image src={src} alt="" fill sizes="96px" />}
                            </Link>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                  {line.href && line.label && (
                    <Link href={resolveHref(line.href, locale)} className={styles.lineLink}>
                      {line.label}
                    </Link>
                  )}
                </div>
              </InView>
            );
          })}
        </div>
      )}

      {/* EN: The door: the button comes last, once the section has been seen; on hover the cover rises inside the arch.
          PT: A porta: o botão vem no fim, depois de ver a secção; ao passar o rato a capa sobe dentro do arco. */}
      <InView className={`page-x ${styles.finale}`}>
        <Link href={resolveHref(intro.cta.href, locale)} className={styles.door}>
          {collection.imageUrl && (
            <span className={styles.doorPhoto} aria-hidden="true">
              <Image src={collection.imageUrl} alt="" fill sizes="(min-width: 768px) 440px, 90vw" style={{ objectPosition: "center 42%" }} />
            </span>
          )}
          <span className={styles.doorThread} aria-hidden="true" />
          <span className={styles.doorText}>
            {edition && <span className={styles.doorEyebrow}>{edition}</span>}
            <span className={styles.doorName}>{collection.name}</span>
            {pieces > 0 && <span className={styles.doorCount}>{pieces === 1 ? t.seasonPiece : t.seasonPieces.replace("{n}", String(pieces))}</span>}
            <span className={styles.cta}>{intro.cta.label}</span>
          </span>
        </Link>
      </InView>
    </section>
  );
}
