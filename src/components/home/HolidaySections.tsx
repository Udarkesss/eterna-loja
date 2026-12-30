import Image from "next/image";
import Link from "next/link";
import type { CSSProperties } from "react";
import { ProductCard } from "@/components/product/ProductCard";
import { getDictionary } from "@/i18n";
import { categoryHref, festiveAccessoriesHref, productHref } from "@/lib/links";
import type { CardPrice, CategoryDTO, Locale, ProductDTO } from "@/types";
import { CountUp, InView, NightCount, NightStage, SaleEnds } from "./HolidayInteractive";
import styles from "./Holiday.module.css";

/**
 * EN: Home sections of the two holiday collection types (Gestão → Colecções, owner 2026-12-13), at the level of the
 *     seasonal collection: "Natal & Réveillon" is two nights side by side (Christmas velvet and gold snow, New Year's
 *     midnight and champagne bubbles) with a golden seam that moves towards the night being looked at; "Saldos" keeps
 *     Festa and Executiva, with a running band, the "até −60%" count, swinging price tags and the countdown.
 * PT: Secções do Início dos dois tipos de colecção de época (dona 13-12-2026), ao nível da colecção sazonal:
 *     «Natal & Réveillon» são duas noites lado a lado (veludo e neve dourada; meia-noite e bolhas de champanhe) com uma
 *     costura dourada que se desloca para a noite que se está a ver; «Saldos» mantém Festa e Executiva, com a faixa
 *     corrida, o «até −60%», etiquetas de preço a baloiçar e a contagem.
 */

const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ""));
const photoOf = (p: ProductDTO | undefined) => p?.images[0]?.url ?? null;

// EN: Deterministic "random" spread for the particles (same on server and browser). PT: Espalhado fixo para as partículas.
const spread = (i: number, salt: number) => ((Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453) % 1 + 1) % 1;

function Particles({ kind, count }: { kind: "snow" | "bubbles"; count: number }) {
  return (
    <span className={styles.particles} data-kind={kind} aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <i
          key={i}
          style={
            {
              "--x": `${(spread(i, 1) * 100).toFixed(1)}%`,
              "--s": `${(kind === "snow" ? 2 + spread(i, 2) * 4 : 4 + spread(i, 2) * 9).toFixed(1)}px`,
              "--d": `${(kind === "snow" ? 9 + spread(i, 3) * 9 : 7 + spread(i, 3) * 7).toFixed(1)}s`,
              "--delay": `${(-spread(i, 4) * 16).toFixed(1)}s`,
              "--sway": `${((spread(i, 5) - 0.5) * 60).toFixed(0)}px`,
              "--o": (0.35 + spread(i, 6) * 0.55).toFixed(2),
            } as CSSProperties
          }
        />
      ))}
    </span>
  );
}

/** EN: Four accessories, taking the types in turn (bag, fascinator…). PT: Quatro acessórios, alternando os tipos. */
function pickAccessories(list: ProductDTO[]): ProductDTO[] {
  const byType = new Map<string, ProductDTO[]>();
  for (const p of list) if (p.stock > 0 && p.images.length) byType.set(p.type?.slug ?? "", [...(byType.get(p.type?.slug ?? "") ?? []), p]);
  const groups = [...byType.values()].sort((a, b) => b.length - a.length);
  const out: ProductDTO[] = [];
  for (let i = 0; out.length < 4 && groups.some((g) => g[i]); i++) for (const g of groups) if (g[i] && out.length < 4) out.push(g[i]);
  return out;
}

export function FestiveSection({
  collection,
  partProducts,
  accessories,
  locale,
}: {
  collection: CategoryDTO;
  partProducts: ProductDTO[][];
  accessories: { key: string; name: string; products: ProductDTO[] }[];
  locale: Locale;
}) {
  const t = getDictionary(locale).holiday;
  const parts = collection.details?.parts ?? [];
  if (parts.length < 2) return null;
  const href = categoryHref(collection.slug, locale);
  const dates = [t.natalDate, t.newYearDate];
  const trays = accessories.map((a) => ({ ...a, products: pickAccessories(a.products) })).filter((a) => a.products.length);
  return (
    <section id="natal-reveillon" data-see-through="" className={styles.festive} aria-label={collection.name}>
      <InView className={`page-x ${styles.fHead}`}>
        <span className={styles.fEyebrow}>{collection.details?.edition || t.festiveEyebrow}</span>
        <h2 className={styles.fTitle}>
          <span className={styles.fWord}>{parts[0].name}</span> <span className={styles.fAmp}>&amp;</span> <span className={styles.fWord}>{parts[1].name}</span>
        </h2>
        {collection.description && <p className={styles.fLead}>{collection.description}</p>}
        <NightCount names={[parts[0].name, parts[1].name]} />
      </InView>

      <InView className={styles.stageWrap}>
        <NightStage className={styles.stage}>
          {parts.slice(0, 2).map((p, i) => {
            const products = (partProducts[i] ?? []).filter((x) => x.images.length);
            const image = p.imageUrl ?? photoOf(products[0]) ?? collection.imageUrl;
            return (
              <article key={p.key} className={styles.night} data-night={p.key} data-side={i ? "right" : "left"}>
                <div className={styles.nightPhoto}>{image && <Image src={image} alt="" fill sizes="(max-width: 767px) 100vw, 70vw" style={{ objectFit: "cover", objectPosition: "center 30%" }} />}</div>
                <span className={styles.nightScrim} aria-hidden="true" />
                {i === 0 ? <Particles kind="snow" count={26} /> : <Particles kind="bubbles" count={22} />}
                {i === 1 && <span className={styles.midnight} aria-hidden="true">00:00</span>}
                <div className={styles.nightText}>
                  <span className={styles.nightDate}>{dates[i] ?? ""}</span>
                  <h3 className={styles.nightName}>{p.name}</h3>
                  {p.text && <p className={styles.nightBody}>{p.text}</p>}
                  {products.length > 0 && (
                    <ul className={styles.thumbs}>
                      {products.slice(0, 3).map((x) => (
                        <li key={x.id}>
                          <Link href={productHref(x.slug, locale)} className={styles.thumb} aria-label={`${x.name} · ${x.code}`}>
                            <Image src={x.images[0].url} alt="" fill sizes="96px" style={{ objectFit: "cover" }} />
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                  <Link href={`${href}?parte=${p.key}`} className={styles.nightCta}>
                    {fill(t.seePart, { name: p.name })}
                  </Link>
                </div>
              </article>
            );
          })}
          <span className={styles.seam} aria-hidden="true" />
        </NightStage>
      </InView>

      <div className={trays.length > 0 ? styles.trayScreen : undefined}>
        {/* EN: The accessories of each night, under it, with the same gold frames (owner 2026-12-30).
            PT: Os acessórios de cada noite, por baixo dela, com as mesmas molduras douradas (dona 30-12-2026). */}
        {trays.length > 0 && (
          <InView className={`page-x ${styles.trays}`}>
            {trays.map((a) => (
              <div key={a.key} className={styles.tray} data-tray={a.key}>
                <h3 className={styles.trayName}>
                  {t.accessories} <em>{a.name}</em>
                </h3>
                <ul className={styles.trayList}>
                  {a.products.map((x) => (
                    <li key={x.id}>
                      <Link href={productHref(x.slug, locale)} className={styles.trayItem} aria-label={`${x.name} · ${x.code}`}>
                        <Image src={x.images[0].url} alt="" fill sizes="(max-width: 767px) 22vw, 11vw" style={{ objectFit: "cover" }} />
                      </Link>
                    </li>
                  ))}
                </ul>
                <Link href={festiveAccessoriesHref(collection.slug, a.key, locale)} className={styles.ulinkLight}>
                  {fill(t.seeAccessories, { name: a.name })}
                </Link>
              </div>
            ))}
          </InView>
        )}
        <div className={`page-x ${styles.fFoot}`}>
          <Link href={href} className={styles.ulinkLight}>
            {t.seeAll}
          </Link>
        </div>
      </div>
    </section>
  );
}

export function SaleSection({
  collection,
  lines,
  showPrice,
  locale,
}: {
  collection: CategoryDTO;
  lines: { slug: string; name: string; products: ProductDTO[]; count: number; percent: number }[];
  showPrice: CardPrice;
  locale: Locale;
}) {
  const t = getDictionary(locale).holiday;
  const max = collection.details?.maxPercent ?? 0;
  const href = categoryHref(collection.slug, locale);
  const endsAt = collection.details?.endsOn ? `${collection.details.endsOn}T23:59:59+02:00` : null;
  const band = [collection.name, max ? `${t.saleUpTo} −${max}%` : null, ...lines.map((l) => l.name)].filter(Boolean) as string[];
  return (
    <section id="saldos" className={styles.sale} aria-label={collection.name}>
      <div className={styles.marquee} aria-hidden="true">
        <div className={styles.marqueeTrack}>
          {[0, 1].map((copy) => (
            <span key={copy} className={styles.marqueeGroup}>
              {Array.from({ length: 3 }, () => band)
                .flat()
                .map((w, i) => (
                  <span key={i} className={styles.marqueeItem}>
                    {w}
                    <span className={styles.marqueeDot}>✦</span>
                  </span>
                ))}
            </span>
          ))}
        </div>
      </div>

      <InView className={`page-x ${styles.saleHead}`}>
        <div className={styles.saleTitles}>
          <span className={styles.saleEyebrow}>{collection.details?.edition || collection.details?.season || collection.name}</span>
          <h2 className={styles.saleTitle}>{collection.name}</h2>
          {max > 0 && (
            <p className={styles.saleUpTo}>
              <span className={styles.saleUpToWord}>{t.saleUpTo}</span>
              <CountUp to={max} className={styles.salePct} />
            </p>
          )}
        </div>
        <div className={styles.saleSide}>
          {collection.description && <p className={styles.saleLead}>{collection.description}</p>}
          {endsAt && <SaleEnds endsAt={endsAt} />}
          <Link href={href} className={styles.saleBtn}>
            {t.saleSeeAll}
          </Link>
        </div>
      </InView>

      <div className={`page-x ${styles.saleLines}`}>
        {lines.map((l, i) => {
          // EN: The line's own cover (Gestão → Colecções → Capas das linhas), else its first piece. PT: Capa da linha, senão a 1.ª peça.
          const image = collection.details?.lineCovers[l.slug] ?? photoOf(l.products[0]) ?? collection.imageUrl;
          // EN: A third line (Acessórios) runs the full width under Festa and Executiva: cover left, four pieces right.
          // PT: Uma terceira linha (Acessórios) ocupa a largura toda por baixo de Festa e Executiva: capa e quatro peças.
          const wide = i === 2 && lines.length === 3;
          return (
            <InView key={l.slug} className={styles.saleLine} data-wide={wide || undefined}>
              <Link href={`${href}?linha=${l.slug}`} className={styles.saleCover}>
                {image && <Image src={image} alt="" fill sizes="(max-width: 767px) 100vw, 50vw" style={{ objectFit: "cover", objectPosition: "center 25%" }} />}
                <span className={styles.saleScrim} aria-hidden="true" />
                {l.percent > 0 && (
                  <span className={styles.tag} aria-hidden="true">
                    <span className={styles.tagString} />
                    <span className={styles.tagBody}>
                      <span className={styles.tagHole} />
                      <span className={styles.tagUpTo}>{t.saleUpTo}</span>
                      <b>−{l.percent}%</b>
                    </span>
                  </span>
                )}
                <span className={styles.saleLineText}>
                  <span className={styles.saleLineName}>{l.name}</span>
                  <span className={styles.saleLineMeta}>
                    {fill(t.salePieces, { n: l.count })} · {fill(t.saleSeeLine, { name: l.name })}
                  </span>
                </span>
              </Link>
              {l.products.length > 0 && (
                <div className={styles.saleCards}>
                  {l.products.slice(0, 4).map((p) => (
                    <ProductCard key={p.id} product={p} locale={locale} showPrice={showPrice || "sale"} sizes={wide ? "(max-width: 767px) 50vw, 17vw" : "(max-width: 767px) 50vw, 25vw"} />
                  ))}
                </div>
              )}
            </InView>
          );
        })}
      </div>
      <p className={`page-x ${styles.saleNote}`}>{t.saleNote}</p>
    </section>
  );
}
