"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Icon } from "@/components/ui/Icon";
import { t } from "@/i18n";
import { useI18n } from "@/i18n/I18nProvider";
import { findSize, sizeParts, usOf, type Measure } from "@/lib/sizes";
import type { ProductVariantDTO } from "@/types";
import styles from "./SizeFinder.module.css";

/**
 * EN: "Não sei o meu tamanho" (owner 2026-12-17): instead of reading a chart, the customer gives bust, waist and hips
 *     in three short steps and gets her size; between two sizes the larger is suggested. It checks the size against the
 *     piece in the chosen colour and can pick it. The measurements stay on this device, so the next piece opens
 *     straight on her size.
 * PT: «Não sei o meu tamanho» (dona 17-12-2026): em vez de ler uma tabela, a cliente dá busto, cintura e anca em três
 *     passos curtos e recebe o tamanho; entre dois tamanhos sugere-se o maior. Confere o tamanho com a peça na cor
 *     escolhida e pode escolhê-lo. As medidas ficam neste aparelho, por isso a próxima peça abre já no tamanho dela.
 */

const STORE = "eterna.medidas";
const STEPS: { key: Measure; min: number; max: number; start: number }[] = [
  { key: "bust", min: 72, max: 136, start: 92 },
  { key: "waist", min: 52, max: 120, start: 73 },
  { key: "hips", min: 82, max: 146, start: 102 },
];
type Values = Partial<Record<Measure, number>>;

function readSaved(): Values | null {
  try {
    const v = JSON.parse(localStorage.getItem(STORE) ?? "null") as Values | null;
    return v && findSize(v) ? v : null;
  } catch {
    return null;
  }
}

/**
 * EN: On a piece: `variants` + `onPick` choose the size found. In a list (owner 2026-12-17): `onSize` sets the size filter.
 * PT: Na peça: `variants` + `onPick` escolhem o tamanho. Numa lista (dona 17-12-2026): `onSize` aplica o filtro.
 */
export function SizeFinder({ variants = [], onPick, onSize }: { variants?: ProductVariantDTO[]; onPick?: (variantId: string) => void; onSize?: (letter: string) => void }) {
  const { dict, href } = useI18n();
  const f = dict.product.finder;
  const dialog = useRef<HTMLDialogElement>(null);
  const [step, setStep] = useState(0); // EN: 0–2 measurements, 3 result. PT: 0–2 medidas, 3 resultado.
  const [dir, setDir] = useState(1);
  const [values, setValues] = useState<Values>({});
  const [draft, setDraft] = useState<number>(STEPS[0].start);
  const [saved, setSaved] = useState<Values | null>(null);

  useEffect(() => setSaved(readSaved()), []);

  const found = findSize(step === 3 ? values : (saved ?? {}));
  const savedSize = saved ? findSize(saved)?.step.letter : null;

  function open() {
    const s = readSaved();
    if (s) {
      setValues(s);
      setStep(3);
    } else {
      setValues({});
      setStep(0);
      setDraft(STEPS[0].start);
    }
    setDir(1);
    dialog.current?.showModal();
  }

  function close() {
    dialog.current?.close();
  }

  function go(to: number, next: Values) {
    setDir(to > step ? 1 : -1);
    setValues(next);
    if (to < 3) setDraft(next[STEPS[to].key] ?? STEPS[to].start);
    if (to === 3) {
      try {
        localStorage.setItem(STORE, JSON.stringify(next));
      } catch {
        /* EN: private mode. PT: modo privado. */
      }
      setSaved(next);
    }
    setStep(to);
  }

  const current = STEPS[Math.min(step, 2)];
  const result = step === 3 ? found : null;
  // EN: The same US size in stock in this colour, else the same letter. PT: O mesmo US em stock nesta cor, senão a mesma letra.
  const match = result
    ? (variants.find((v) => v.stock > 0 && usOf(v.size) === result.step.us) ?? variants.find((v) => v.stock > 0 && sizeParts(v.size).letter === result.step.letter))
    : undefined;
  const sizeName = result ? result.step.letter : "";
  const reason = !result
    ? ""
    : result.over
      ? f.over
      : result.between
        ? t(f.between, { from: result.between.from, to: result.between.to })
        : new Set(Object.values(result.by).map((s) => s?.letter)).size > 1
          ? t(f.mixed, { size: sizeName })
          : t(f.exact, { size: sizeName });

  return (
    <>
      <button type="button" className={styles.trigger} onClick={open} aria-haspopup="dialog">
        <Icon name="ruler" size={14} />
        {savedSize ? t(f.yours, { size: savedSize }) : f.open}
      </button>

      <dialog ref={dialog} className={styles.dialog} aria-labelledby="size-finder-title" onClick={(e) => e.target === e.currentTarget && close()}>
        <div className={styles.inner}>
          <header className={styles.head}>
            <div>
              <h2 id="size-finder-title" className={styles.title}>
                {f.title}
              </h2>
              {step < 3 && <p className={styles.lead}>{f.lead}</p>}
            </div>
            <button type="button" className={styles.close} onClick={close} aria-label={f.close}>
              <Icon name="close" size={18} />
            </button>
          </header>

          <div className={styles.progress} aria-hidden="true">
            {STEPS.map((s, i) => (
              <span key={s.key} className={styles.segment}>
                <span className={styles.fill} data-on={i < step || step === 3 || undefined} />
              </span>
            ))}
          </div>

          {step < 3 ? (
            <div key={step} className={styles.panel} style={{ "--from": `${dir * 16}px` } as CSSProperties}>
              <Figure active={current.key} />
              <div className={styles.measure}>
                <span className={styles.eyebrow}>{t(f.step, { n: step + 1 })}</span>
                <h3 className={styles.measureName}>{f[current.key]}</h3>
                <p className={styles.how}>{f[`${current.key}How` as const]}</p>
                <div className={styles.value}>
                  <button type="button" className={styles.stepBtn} aria-label={f.less} onClick={() => setDraft((d) => Math.max(current.min, d - 1))}>
                    −
                  </button>
                  <output className={styles.number} aria-live="polite">
                    {draft}
                    <small> cm</small>
                  </output>
                  <button type="button" className={styles.stepBtn} aria-label={f.more} onClick={() => setDraft((d) => Math.min(current.max, d + 1))}>
                    +
                  </button>
                </div>
                <input
                  type="range"
                  className={styles.range}
                  min={current.min}
                  max={current.max}
                  value={draft}
                  aria-label={f[current.key]}
                  onChange={(e) => setDraft(Number(e.target.value))}
                  style={{ "--pct": `${((draft - current.min) / (current.max - current.min)) * 100}%` } as CSSProperties}
                />
                <button
                  type="button"
                  className={styles.skip}
                  onClick={() => {
                    const next = { ...values };
                    delete next[current.key];
                    go(step + 1, next);
                  }}
                  disabled={step === 2 && !findSize(values)}
                >
                  {f.skip}
                </button>
              </div>
              <div className={styles.actions}>
                {step > 0 ? (
                  <button type="button" className={styles.ghost} onClick={() => go(step - 1, values)}>
                    {f.back}
                  </button>
                ) : (
                  <span />
                )}
                <button type="button" className={styles.primary} onClick={() => go(step + 1, { ...values, [current.key]: draft })}>
                  {step === 2 ? f.see : f.next}
                  <Icon name="arrowRight" size={16} />
                </button>
              </div>
            </div>
          ) : result ? (
            <div key="result" className={`${styles.panel} ${styles.result}`} style={{ "--from": "16px" } as CSSProperties}>
              <span className={styles.eyebrow}>{f.result}</span>
              <p className={styles.letter}>{result.step.letter}</p>
              <p className={styles.detail}>
                {result.step.us} US · {result.eu} EU
              </p>
              <p className={styles.reason}>{reason}</p>
              <dl className={styles.mine}>
                {STEPS.filter((s) => values[s.key] != null).map((s) => (
                  <div key={s.key}>
                    <dt>{f[s.key]}</dt>
                    <dd>{values[s.key]} cm</dd>
                  </div>
                ))}
              </dl>
              {onSize ? (
                <div className={styles.stock}>
                  <button
                    type="button"
                    className={styles.primary}
                    onClick={() => {
                      onSize(sizeName);
                      close();
                    }}
                  >
                    {t(f.showSize, { size: sizeName })}
                  </button>
                </div>
              ) : match ? (
                <div className={styles.stock}>
                  <span>
                    <Icon name="check" size={16} />
                    {f.inStock}
                  </span>
                  <button
                    type="button"
                    className={styles.primary}
                    onClick={() => {
                      onPick?.(match.id);
                      close();
                    }}
                  >
                    {t(f.choose, { size: sizeParts(match.size).letter })}
                  </button>
                </div>
              ) : (
                !result.over && <p className={styles.missing}>{t(f.notInStock, { size: sizeName })}</p>
              )}
              <div className={styles.actions}>
                <button type="button" className={styles.ghost} onClick={() => go(0, {})}>
                  {f.again}
                </button>
                <Link href={href("/info/tamanhos")} className={styles.link} onClick={close}>
                  {f.table}
                </Link>
              </div>
            </div>
          ) : (
            <div className={styles.panel}>
              <p className={styles.reason}>{f.none}</p>
              <div className={styles.actions}>
                <button type="button" className={styles.ghost} onClick={() => go(0, {})}>
                  {f.again}
                </button>
              </div>
            </div>
          )}
        </div>
      </dialog>
    </>
  );
}

/**
 * EN: A dress form with the three tape lines; the one being measured is drawn in gold.
 * PT: Um manequim com as três linhas da fita; a que se está a medir desenha-se a dourado.
 */
function Figure({ active }: { active: Measure }) {
  const lines: Record<Measure, { y: number; rx: number }> = { bust: { y: 62, rx: 34 }, waist: { y: 98, rx: 25 }, hips: { y: 134, rx: 38 } };
  return (
    <svg className={styles.figure} viewBox="0 0 120 200" aria-hidden="true">
      <path
        className={styles.form}
        d="M60 8c-7 0-11 5-11 11v8c-12 3-22 9-24 18-2 9 3 18 6 26 3 9-2 17-1 27 2 12 5 22 3 36-1 10-6 20-6 30h66c0-10-5-20-6-30-2-14 1-24 3-36 1-10-4-18-1-27 3-8 8-17 6-26-2-9-12-15-24-18v-8c0-6-4-11-11-11z"
      />
      <line className={styles.stand} x1="60" y1="164" x2="60" y2="194" />
      <line className={styles.stand} x1="44" y1="194" x2="76" y2="194" />
      {(Object.keys(lines) as Measure[]).map((m) => (
        <ellipse key={m} cx="60" cy={lines[m].y} rx={lines[m].rx} ry="5" className={m === active ? styles.tapeOn : styles.tape} pathLength={1} />
      ))}
    </svg>
  );
}
