"use client";

import { useEffect, useState } from "react";
import { useBackToClose } from "@/lib/useBackToClose";
import { Icon } from "@/components/ui/Icon";
import { whatsappLink } from "@/data/site";
import { PRICE_RANGES, SIZE_LETTERS, type PriceRange } from "@/lib/filters";
import { plural, t } from "@/i18n";
import { useI18n } from "@/i18n/I18nProvider";
import { SizeFinder } from "@/components/product/SizeFinder";
import { COLOR_FAMILIES, type ColorFamily } from "@/types";
import { useFilterParams } from "./useFilterParams";
import styles from "./Category.module.css";

/** EN: Swatch colours of the colour filter (design V3). PT: Cores das amostras do filtro de cor. */
export const SWATCHES: Record<ColorFamily, string> = {
  black: "#111111",
  off_white: "#FFFFFF",
  beige: "#E9D9B6",
  fuchsia: "#E58FA8",
  red: "#B3202A",
  blue: "#2F5BB7",
  green: "#2E7D4F",
  gold: "#C8A24A",
};
const COLOR_ORDER: ColorFamily[] = ["black", "off_white", "beige", "fuchsia", "red", "blue", "green", "gold"];


const SORT_KEYS = ["recommended", "newest", "price_asc", "price_desc", "size_asc"] as const;

/** EN: A garment type with pieces in this list. PT: Um tipo de peça com peças nesta lista. */
export interface TypeOption {
  slug: string;
  label: string;
}

const CLEAR = { size: null, color: null, price: null, sale: null, type: null };

/**
 * EN: Bar above the grid (design V3): "Filtros" + active filters + "Limpar tudo" · count · "Ordenar". On phones:
 *     "Filtrar" (opens the filters as a full-screen panel) and the sort button.
 * PT: Barra por cima da grelha: "Filtros" + filtros activos · contagem · "Ordenar". No telemóvel: "Filtrar" (abre os
 *     filtros em ecrã inteiro) e o botão de ordenar.
 */
export function CategoryToolbar({ total, types = [], defaultSort = "recommended" }: { total: number; types?: TypeOption[]; defaultSort?: string }) {
  const { dict } = useI18n();
  const { values, update, toggle, params } = useFilterParams();
  const [open, setOpen] = useState(false);
  // EN: Phone "back" closes the filters first. PT: O "voltar" do telemóvel fecha primeiro os filtros.
  const dismiss = useBackToClose(open, () => setOpen(false));
  const sizes = values("size");
  const colors = values("color") as ColorFamily[];
  const prices = values("price") as PriceRange[];
  const sale = params.get("sale") === "1";
  const type = types.find((x) => x.slug === params.get("type"));
  const chips = [
    ...(type ? [{ key: "type", value: type.slug, label: type.label }] : []),
    ...sizes.map((s) => ({ key: "size", value: s, label: s })),
    ...colors.map((c) => ({ key: "color", value: c, label: dict.catalog.colors[c] ?? c })),
    ...prices.map((p) => ({ key: "price", value: p, label: dict.catalog.priceRanges[p] ?? p })),
    ...(sale ? [{ key: "sale", value: "1", label: dict.catalog.onSale }] : []),
  ];

  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && dismiss();
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previous;
      document.removeEventListener("keydown", onKey);
    };
  }, [open, dismiss]);

  const sort = (
    <select
      className={styles.select}
      aria-label={dict.catalog.sort}
      value={params.get("sort") ?? defaultSort}
      onChange={(e) => update({ sort: e.target.value === defaultSort ? null : e.target.value })}
    >
      {SORT_KEYS.map((key) => (
        <option key={key} value={key}>
          {dict.catalog.sortOptions[key]}
        </option>
      ))}
    </select>
  );

  // EN: Phone: a short label in the button's own letter; the real field (16px, so the iPhone does not zoom) lies
  //     transparent on top of it. PT: Telemóvel: um nome curto com a letra do botão; o campo verdadeiro (16px, para o
  //     iPhone não ampliar) fica transparente por cima.
  const sortKey = params.get("sort") ?? defaultSort;
  const sortName = (dict.catalog.sortOptions[sortKey as keyof typeof dict.catalog.sortOptions] ?? dict.catalog.sort).split(":")[0];
  const sortShort = sortKey === "price_asc" ? `${sortName} ↑` : sortKey === "price_desc" ? `${sortName} ↓` : sortName;

  return (
    <>
      <div className={`page-x ${styles.toolbar}`}>
        <div className={styles.chips}>
          <span className={styles.label}>{dict.catalog.filters}</span>
          {chips.map((c) => (
            <button
              key={`${c.key}-${c.value}`}
              type="button"
              className={styles.activeChip}
              onClick={() => (c.key === "sale" || c.key === "type" ? update({ [c.key]: null }) : toggle(c.key, c.value))}
              aria-label={t(dict.catalog.removeFilter, { name: c.label })}
            >
              {c.label}
              <Icon name="close" size={14} />
            </button>
          ))}
          {chips.length > 0 && (
            <button type="button" className={styles.clear} onClick={() => update(CLEAR)}>
              {dict.catalog.clearAll}
            </button>
          )}
        </div>
        <div className={styles.toolbarRight}>
          <span className={styles.count}>{plural(dict.catalog.count, total)}</span>
          <label className={styles.sortLabel}>
            <span className={styles.label}>{dict.catalog.sort}</span>
            {sort}
          </label>
        </div>
      </div>

      {/* EN: Phone bar. PT: Barra do telemóvel. */}
      <div className={`page-x ${styles.phoneBar}`}>
        <button type="button" className={styles.phoneButton} onClick={() => setOpen(true)} aria-expanded={open}>
          <Icon name="filter" size={18} />
          {dict.catalog.filterButton}
          {chips.length > 0 && <span className={styles.phoneCount}>{chips.length}</span>}
        </button>
        <label className={styles.phoneButton}>
          <Icon name="sort" size={18} />
          <span aria-hidden="true">{sortShort}</span>
          {sort}
        </label>
      </div>
      <p className={`page-x ${styles.phoneTotal}`}>{plural(dict.catalog.count, total)}</p>

      {open && (
        <div className={styles.sheet} role="dialog" aria-modal="true" aria-label={dict.catalog.filters}>
          <div className={styles.sheetTop}>
            <span className={styles.label}>{dict.catalog.filters}</span>
            <button type="button" className={styles.sheetClose} aria-label={dict.common.close} onClick={dismiss}>
              <Icon name="close" size={22} />
            </button>
          </div>
          <CategoryFilters inSheet types={types} />
          <div className={styles.sheetBottom}>
            <button type="button" className={styles.clear} onClick={() => update(CLEAR)}>
              {dict.catalog.clearAll}
            </button>
            <button type="button" className={styles.sheetApply} onClick={dismiss}>
              {plural(dict.catalog.seeResults, total)}
            </button>
          </div>
        </div>
      )}
    </>
  );
}

/**
 * EN: Side filters of design V3: Tipo de peça (when there are 2 or more types) · Tamanho (letters + size guide) · Cor (8 swatches with names) · Preço · Disponibilidade
 *     ("em campanha") · "Não encontra o que procura?" with WhatsApp.
 * PT: Filtros laterais do V3: Tamanho (letras + guia) · Cor (8 amostras com nome) · Preço · Disponibilidade · "Não
 *     encontra o que procura?" com WhatsApp.
 */
export function CategoryFilters({
  inSheet = false,
  types = [],
  color = true,
  price = true,
  reserved = true,
}: {
  inSheet?: boolean;
  types?: TypeOption[];
  color?: boolean;
  price?: boolean;
  reserved?: boolean;
}) {
  const { dict } = useI18n();
  return (
    <aside aria-label={dict.catalog.filters} className={inSheet ? styles.sheetBody : styles.aside}>
      {types.length > 1 && <TypeFilter types={types} />}
      <SizeFilter />
      {color && <ColorFilter />}
      {price && <PriceFilter />}
      <SaleFilter reserved={reserved} />
      {!inSheet && <HelpBox />}
    </aside>
  );
}

/** EN: One garment type at a time (same as the round type bar). PT: Um tipo de cada vez (igual à barra redonda de tipos). */
export function TypeFilter({ types }: { types: TypeOption[] }) {
  const { dict } = useI18n();
  const { update, params } = useFilterParams();
  const current = params.get("type");
  return (
    <fieldset className={styles.fieldset}>
      <legend className={styles.legend}>{dict.catalog.types}</legend>
      {types.map((x) => (
        <label key={x.slug} className={styles.check}>
          <input type="checkbox" checked={current === x.slug} onChange={() => update({ type: current === x.slug ? null : x.slug })} />
          {x.label}
        </label>
      ))}
    </fieldset>
  );
}

/** EN: Size letters + size guide. PT: Letras dos tamanhos + guia. */
export function SizeFilter({ legend = true }: { legend?: boolean }) {
  const { dict } = useI18n();
  const { values, toggle, update } = useFilterParams();
  const sizes = values("size");
  return (
    <fieldset className={styles.fieldset}>
      <legend className={legend ? styles.legend : "visually-hidden"}>{dict.catalog.size}</legend>
      <div className={styles.sizes}>
        {SIZE_LETTERS.map((size) => (
          <button key={size} type="button" className={styles.sizeChip} aria-pressed={sizes.includes(size)} onClick={() => toggle("size", size)}>
            {size}
          </button>
        ))}
      </div>
      {/* EN: "Não sei o meu tamanho" also here: the size found becomes the filter (owner 2026-12-17).
          PT: «Não sei o meu tamanho» também aqui: o tamanho encontrado fica no filtro (dona 17-12-2026). */}
      <div>
        <SizeFinder onSize={(letter) => update({ size: [letter] })} />
      </div>
    </fieldset>
  );
}

/** EN: The 8 colour swatches with names. PT: As 8 amostras de cor com nome. */
export function ColorFilter({ legend = true }: { legend?: boolean }) {
  const { dict } = useI18n();
  const { values, toggle } = useFilterParams();
  const colors = values("color");
  return (
    <fieldset className={styles.fieldset}>
      <legend className={legend ? styles.legend : "visually-hidden"}>{dict.catalog.color}</legend>
      <div className={styles.colors}>
        {COLOR_ORDER.filter((f) => COLOR_FAMILIES.includes(f)).map((family) => (
          <button key={family} type="button" className={styles.color} aria-pressed={colors.includes(family)} onClick={() => toggle("color", family)}>
            <span className={styles.swatch} style={{ background: SWATCHES[family] }} />
            <span>{dict.catalog.colors[family]}</span>
          </button>
        ))}
      </div>
    </fieldset>
  );
}

/** EN: Price ranges (OR). PT: Intervalos de preço. */
export function PriceFilter({ legend = true }: { legend?: boolean }) {
  const { dict } = useI18n();
  const { values, toggle } = useFilterParams();
  const prices = values("price");
  return (
    <fieldset className={styles.fieldset}>
      <legend className={legend ? styles.legend : "visually-hidden"}>{dict.catalog.price}</legend>
      {PRICE_RANGES.map((range) => (
        <label key={range} className={styles.check}>
          <input type="checkbox" checked={prices.includes(range)} onChange={() => toggle("price", range)} />
          {dict.catalog.priceRanges[range]}
        </label>
      ))}
    </fieldset>
  );
}

/** EN: "Em campanha". PT: "Em campanha". */
export function SaleFilter({ legend = true, reserved = false }: { legend?: boolean; reserved?: boolean }) {
  const { dict } = useI18n();
  const { update, params } = useFilterParams();
  const sale = params.get("sale") === "1";
  // EN: "Mostrar peças reservadas" (design V3), on by default; only when Gestão lets them show. PT: Ligado por defeito.
  const showReserved = params.get("reservadas") !== "0";
  return (
    <fieldset className={styles.fieldset}>
      <legend className={legend ? styles.legend : "visually-hidden"}>{dict.catalog.availability}</legend>
      <label className={styles.check}>
        <input type="checkbox" checked={sale} onChange={() => update({ sale: sale ? null : "1" })} />
        {dict.catalog.onSale}
      </label>
      {reserved && (
        <label className={styles.check}>
          <input type="checkbox" checked={showReserved} onChange={() => update({ reservadas: showReserved ? "0" : null })} />
          {dict.catalog.showReserved}
        </label>
      )}
    </fieldset>
  );
}

/** EN: "Não encontra o que procura?" (also at the end of the list). PT: Também no fim da lista. */
export function HelpBox() {
  const { dict } = useI18n();
  return (
    <div className={styles.help}>
      <span className={styles.helpTitle}>{dict.catalog.helpTitle}</span>
      <span className={styles.helpBody}>{dict.catalog.helpBody}</span>
      <a href={whatsappLink()} target="_blank" rel="noopener noreferrer" className={styles.helpLink}>
        <Icon name="whatsapp" size={16} />
        {dict.common.whatsapp}
      </a>
    </div>
  );
}

/** EN: Empty state + "Limpar filtros". PT: Estado vazio + "Limpar filtros". */
export function CategoryEmpty() {
  const { dict } = useI18n();
  const { update } = useFilterParams();
  return (
    <div role="status" className={styles.empty}>
      <span className={styles.emptyTitle}>{dict.catalog.emptyTitle}</span>
      <span className={styles.emptyBody}>{dict.catalog.emptyBody}</span>
      <button type="button" className={styles.emptyButton} onClick={() => update(CLEAR)}>
        {dict.catalog.clearFilters}
      </button>
    </div>
  );
}
