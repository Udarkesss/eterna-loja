import type { ReactNode } from "react";
import { ProductGrid } from "@/components/product/ProductGrid";
import { ButtonLink } from "@/components/ui/Button";
import { getDictionary, t } from "@/i18n";
import { PRICE_RANGES, SIZE_LETTERS, type PriceRange } from "@/lib/filters";
import { bestsellerCounts, findCategory, listProducts, type ProductFilter, type ProductSort } from "@/server/catalog";
import { reservedProductIds } from "@/server/reservations";
import { cardPriceVisible } from "@/server/content";
import { COLOR_FAMILIES, type CategoryDTO, type CategoryListing, type ColorFamily, type Locale, type ProductDTO } from "@/types";
import { CategoryEmpty } from "./CategoryControls";
import type { TypeTile } from "./TypeBar";
import styles from "./Category.module.css";

export type Query = Record<string, string | string[] | undefined>;

/** EN: What a listing shows and where its links go. PT: O que uma listagem mostra e para onde vão as ligações. */
export interface ListingSource {
  filter: Pick<ProductFilter, "category" | "search">; // EN: a category (with sub-categories) or a search. PT: categoria ou pesquisa.
  path: string; // EN: page address without parameters. PT: endereço da página sem parâmetros.
  keep?: string[]; // EN: parameters the type links keep (?linha=, ?q=). PT: parâmetros mantidos nas ligações dos tipos.
  types?: string[]; // EN: only these types (one line of a collection). PT: só estes tipos (linha de uma colecção).
  settings?: CategoryListing | null; // EN: Gestão · Categorias e filtros. PT: Gestão · Categorias e filtros.
  defaultSort?: CategoryListing["sort"]; // EN: order when Gestão chose none. PT: ordem quando a gestão não escolheu nenhuma.
}

/**
 * EN: Default order of a page when Gestão · Categorias e filtros has none (owner 2026-12-17): Saldos from the lowest
 *     price, the other collections from the smallest size; occasions and lines keep the featured order.
 * PT: Ordem por defeito quando a gestão não escolheu nenhuma (dona 17-12-2026): Saldos do preço mais baixo, as outras
 *     colecções do tamanho mais pequeno; ocasiões e linhas ficam em destaque.
 */
export function defaultSortFor(category: Pick<CategoryDTO, "kind" | "details" | "slug" | "parent">): CategoryListing["sort"] | undefined {
  // EN: Wedding dresses by size too (owner 2026-12-17). PT: Vestidos de noiva também por tamanho.
  if (category.slug === "noivas" || category.parent?.slug === "noivas") return "size";
  if (category.kind !== "collection") return undefined;
  return category.details?.collectionType === "sale" ? "price_asc" : "size";
}

const PAGE_SIZE = 12;
const SORTS: ProductSort[] = ["recommended", "newest", "price_asc", "price_desc", "size_asc"];

const list = (v: string | string[] | undefined) => (typeof v === "string" ? v.split(",").filter(Boolean) : []);

/**
 * EN: Orders the database cannot give directly (Gestão · Categorias e filtros): featured pieces first (manual order),
 *     best sellers, name, size, piece type.
 * PT: Ordens que a base de dados não dá directamente: peças em destaque primeiro (ordem manual), mais vendidos, nome,
 *     tamanho, tipo de peça.
 */
function arrange(list: ProductDTO[], sort: CategoryListing["sort"], featured: string[], sold: Map<string, number> | null): ProductDTO[] {
  let out = [...list];
  if (sort === "bestsellers" && sold) out.sort((a, b) => (sold.get(b.id) ?? 0) - (sold.get(a.id) ?? 0));
  else if (sort === "name") out.sort((a, b) => a.name.localeCompare(b.name, "pt"));
  else if (sort === "type") out.sort((a, b) => (a.type?.name ?? "").localeCompare(b.type?.name ?? "", "pt"));
  if (featured.length && (!sort || sort === "featured")) {
    const rank = (id: string) => (featured.indexOf(id) + 1 || 9999);
    out = out.map((p, i) => ({ p, i })).sort((a, b) => rank(a.p.id) - rank(b.p.id) || a.i - b.i).map((x) => x.p);
  }
  return out;
}

/** EN: Price checkboxes are OR-ed together. PT: As caixas de preço combinam-se com "ou". */
function inPriceRanges(product: ProductDTO, ranges: PriceRange[]): boolean {
  if (!ranges.length) return true;
  const price = product.salePrice ?? product.price;
  return ranges.some((r) => (r === "upTo15" ? price <= 15000 : r === "from15to30" ? price > 15000 && price <= 30000 : price > 30000));
}

/**
 * EN: Products of a category or a search with the filters from the address, and the type bar ("Todos" + the types
 *     that have pieces here). Used by the category, collection and search pages.
 * PT: Produtos de uma categoria ou de uma pesquisa com os filtros do endereço, e a barra de tipos ("Todos" + os tipos
 *     com peças aqui). Usado nas páginas de categoria, colecção e pesquisa.
 */
export async function loadListing(source: ListingSource, query: Query, locale: Locale) {
  const allowedTypes = source.types;
  const sizeLetters = list(query.size).filter((s) => (SIZE_LETTERS as readonly string[]).includes(s));
  const colors = list(query.color).filter((c): c is ColorFamily => (COLOR_FAMILIES as readonly string[]).includes(c));
  const prices = list(query.price).filter((p): p is PriceRange => (PRICE_RANGES as readonly string[]).includes(p));
  const onSale = query.sale === "1";
  const type = typeof query.type === "string" && (!allowedTypes || allowedTypes.includes(query.type)) ? query.type : undefined;
  // EN: The category's default order (Gestão · Categorias e filtros) when the customer did not choose one.
  // PT: A ordem por defeito da categoria quando a cliente não escolheu outra.
  const chosen = SORTS.find((s) => s === query.sort);
  const pageSort = source.settings?.sort ?? source.defaultSort;
  const own = !chosen ? pageSort : undefined;
  const asSort = (s: CategoryListing["sort"]): ProductSort => (s === "newest" || s === "price_asc" || s === "price_desc" ? s : s === "size" ? "size_asc" : "recommended");
  const sort: ProductSort = chosen ?? asSort(own);
  const shown = Math.max(PAGE_SIZE, Number(query.n) || PAGE_SIZE);
  const types = type ? [type] : allowedTypes;

  const [all, showPrice] = await Promise.all([listProducts({ ...source.filter, types: allowedTypes }, locale), cardPriceVisible()]);
  // EN: Without filters the list is the same: no second read. PT: Sem filtros a lista é a mesma: sem segunda leitura.
  const plain = !type && !sizeLetters.length && !colors.length && !onSale && sort === "recommended";
  const hideReserved = source.settings?.filters?.reserved === false || query.reservadas === "0";
  const reserved = hideReserved ? await reservedProductIds() : new Set<string>();
  const arranged = arrange(
    (plain ? all : await listProducts({ ...source.filter, types, sizeLetters, colors, onSale, sort }, locale)).filter(
      (p) => inPriceRanges(p, prices) && !(hideReserved && p.stock === 0 && reserved.has(p.id)),
    ),
    chosen ? undefined : own,
    source.settings?.featured ?? [],
    own === "bestsellers" && !chosen ? await bestsellerCounts() : null,
  );
  // EN: Pieces still without a photo at the end, unless the customer chose an order. PT: Peças ainda sem foto no fim,
  //     a não ser que a cliente escolha a ordem.
  const filtered = chosen ? arranged : [...arranged.filter((p) => p.images.length), ...arranged.filter((p) => !p.images.length)];

  const link = (q: URLSearchParams) => `${source.path}${q.size ? `?${q}` : ""}`;
  const typeLink = (s?: string) => {
    const q = new URLSearchParams();
    for (const k of source.keep ?? []) if (typeof query[k] === "string") q.set(k, query[k] as string);
    if (s) q.set("type", s);
    return link(q);
  };
  const byType = new Map<string, string | undefined>();
  for (const p of all) if (p.type && !byType.has(p.type.slug)) byType.set(p.type.slug, p.images[0]?.url);
  const typeCats = await Promise.all([...byType.keys()].map((s) => findCategory(s, locale)));
  // EN: No "Todos" (owner 2026-11-23): the chosen type links back to the list without it. PT: Sem "Todos": o tipo
  //     escolhido liga de volta à lista sem ele.
  const tiles: TypeTile[] = [...byType.entries()].map(([s, image], i) => {
    const c = typeCats[i];
    const photo = c?.imageUrl ?? image;
    return { href: typeLink(type === s ? undefined : s), label: c?.name ?? s, images: photo ? [photo] : [], current: type === s };
  });
  // EN: The types with pieces here, for the side filter "Tipo de peça". PT: Os tipos com peças aqui, para o filtro lateral.
  const typeOptions = [...byType.keys()].map((s, i) => ({ slug: s, label: typeCats[i]?.name ?? s }));
  const moreLink = () => {
    const q = new URLSearchParams(Object.entries(query).filter((e): e is [string, string] => typeof e[1] === "string"));
    q.set("n", String(shown + PAGE_SIZE));
    return link(q);
  };
  return { all, filtered, shown, tiles, types: typeOptions, moreLink, showPrice, defaultSort: asSort(pageSort) };
}

/**
 * EN: The grid, "A ver 12 de 51 peças" with its progress line and "Mostrar mais peças". `empty` replaces the default
 *     text when there are no pieces at all (not just none with the chosen filters).
 * PT: A grelha, "A ver 12 de 51 peças" com a linha de progresso e "Mostrar mais peças". `empty` substitui o texto
 *     quando não há peças nenhumas (e não só com os filtros escolhidos).
 */
export function Results({
  listing,
  locale,
  columns,
  empty,
}: {
  listing: Awaited<ReturnType<typeof loadListing>>;
  locale: Locale;
  columns: 3 | 4;
  empty?: ReactNode;
}) {
  const dict = getDictionary(locale);
  const { all, filtered, shown, moreLink, showPrice } = listing;
  if (filtered.length === 0) return all.length === 0 ? (empty ?? <p className={styles.description}>{dict.catalog.noProducts}</p>) : <CategoryEmpty />;
  return (
    <>
      <ProductGrid products={filtered.slice(0, shown)} locale={locale} columns={columns} showPrice={showPrice} />
      <div className={styles.more}>
        <span className={styles.count}>{t(dict.catalog.showing, { shown: Math.min(shown, filtered.length), total: filtered.length })}</span>
        <span className={styles.progress} aria-hidden="true">
          <span style={{ width: `${Math.round((Math.min(shown, filtered.length) / filtered.length) * 100)}%` }} />
        </span>
        {shown < filtered.length && (
          <ButtonLink href={moreLink()} variant="outline" scroll={false}>
            {dict.catalog.showMore}
          </ButtonLink>
        )}
      </div>
    </>
  );
}
