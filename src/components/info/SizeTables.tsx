import { getDictionary } from "@/i18n";
import { SHOES, SIZE_CHART, WAIST } from "@/lib/sizes";
import type { Locale } from "@/types";
import styles from "./SizeTables.module.css";

/**
 * EN: Size guide tables (owner 2026-11-30: "a tabela certa"): clothing with body measurements, trousers in W and shoes.
 *     The values come from src/lib/sizes.ts, the same ones shown under each size on the pieces. Each table scrolls
 *     sideways on narrow phones instead of squeezing.
 * PT: Tabelas do guia de tamanhos: roupa com as medidas do corpo, calças em W e sapatos. Os valores vêm de
 *     src/lib/sizes.ts, os mesmos que aparecem em cada tamanho das peças. Em telemóveis estreitos cada tabela desliza
 *     para o lado em vez de apertar.
 */
export function SizeTables({ locale }: { locale: Locale }) {
  const s = getDictionary(locale).sizeGuide;
  const num = (n: number) => n.toLocaleString(locale === "pt" ? "pt-PT" : "en-GB");
  return (
    <div className={styles.tables}>
      <section className={styles.block}>
        <h2 className={styles.title}>{s.clothes}</h2>
        <p className={styles.note}>{s.clothesNote}</p>
        <div className={styles.scroll}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">{s.size}</th>
                <th scope="col">{s.us}</th>
                <th scope="col">{s.eu}</th>
                <th scope="col">{s.bust}</th>
                <th scope="col">{s.waist}</th>
                <th scope="col">{s.hips}</th>
              </tr>
            </thead>
            <tbody>
              {SIZE_CHART.map((r) => (
                <tr key={r.letter}>
                  <th scope="row">{r.letter}</th>
                  <td>{r.us}</td>
                  <td>{r.eu}</td>
                  <td>{r.bust}</td>
                  <td>{r.waist}</td>
                  <td>{r.hips}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className={styles.block}>
        <h2 className={styles.title}>{s.trousers}</h2>
        <p className={styles.note}>{s.trousersNote}</p>
        <div className={styles.scroll}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">{s.size}</th>
                <th scope="col">{s.waistCm}</th>
                <th scope="col">{s.eu}</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(WAIST).map(([w, [cm, eu]]) => (
                <tr key={w}>
                  <th scope="row">{w}</th>
                  <td>{cm}</td>
                  <td>{eu}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className={styles.block}>
        <h2 className={styles.title}>{s.shoes}</h2>
        <p className={styles.note}>{s.shoesNote}</p>
        <div className={styles.scroll}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col">{s.us}</th>
                <th scope="col">{s.eu}</th>
                <th scope="col">{s.foot}</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(SHOES).map(([us, [eu, cm]]) => (
                <tr key={us}>
                  <th scope="row">{num(Number(us))}</th>
                  <td>{num(eu)}</td>
                  <td>{num(cm)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
