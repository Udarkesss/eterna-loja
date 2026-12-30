import "server-only";
import { and, asc, desc, eq, inArray, isNull, lte, notInArray, or, sql, type SQL } from "drizzle-orm";
import { unstable_cache } from "next/cache";
import { cache } from "react";
import { sizeParts, sizeRank } from "@/lib/sizes";
import type { CategoryDTO, CategorySummary, ColorFamily, Locale, ProductDTO, SearchSuggestionsDTO } from "@/types";
import { CATALOG_SECONDS, CATALOG_TAG } from "./catalogCache";
import { getDb } from "./db";
import { livePricing } from "./campaigns";
import { applySchedule } from "./collectionSchedule";
import { currentPreview, isActiveIn, type CollectionPreview } from "./preview";
import { categories, orderLines, orders, productCategories, productImages, products, productVariants } from "./db/schema";

/**
 * EN: Catalog reads. Pages and the API only use the functions here, never the tables directly,
 *     so caching or a search engine can be added later without touching the pages.
 * PT: Leituras do catálogo. As páginas e a API só usam estas funções, nunca as tabelas,
 *     por isso uma cache ou um motor de pesquisa podem ser juntados mais tarde sem mexer nas páginas.
 */

export type CategoryRow = typeof categories.$inferSelect;

// ── Categories / Categorias ──────────────────────────────────────────

/**
 * EN: All categories, read once per request and kept in the catalog cache (see catalogCache.ts).
 * PT: Todas as categorias, lidas uma vez por pedido e guardadas na cache do catálogo (ver catalogCache.ts).
 */
const storedCategories = cache(
  unstable_cache(
    async (): Promise<CategoryRow[]> => {
      const db = await getDb();
      return applySchedule(await db.select().from(categories).orderBy(asc(categories.position)));
    },
    ["catalog-categories"],
    { tags: [CATALOG_TAG], revalidate: CATALOG_SECONDS },
  ),
);

/**
 * EN: The same, as the site shows them: a staff preview (Gestão → Colecções → "Ver no site") sees its collection active.
 * PT: As mesmas, como o site as mostra: na pré-visualização da equipa, a colecção escolhida aparece activa.
 */
export const loadCategories = cache(async (): Promise<CategoryRow[]> => {
  const [rows, preview] = await Promise.all([storedCategories(), currentPreview()]);
  if (!preview) return rows;
  const now = new Date().toISOString();
  return rows.map((r) => (r.kind !== "collection" || !r.details ? r : { ...r, details: { ...r.details, active: isActiveIn(r, preview), ...(r.id === preview.id ? { activatedAt: now, status: "active" as const } : {}) } }));
});

function toCategoryDTO(row: CategoryRow, rows: CategoryRow[], locale: Locale): CategoryDTO {
  const parent = row.parentId ? rows.find((r) => r.id === row.parentId) : undefined;
  return {
    slug: row.slug,
    kind: row.kind,
    name: row.name[locale],
    description: row.description?.[locale] ?? null,
    imageUrl: row.imageUrl,
    details: row.details
      ? {
          edition: row.details.edition?.[locale] ?? null,
          season: row.details.season?.[locale] ?? null,
          lines: row.details.lines ?? [],
          active: row.details.active ?? false,
          status: row.details.status ?? null,
          startsOn: row.details.startsOn ?? null,
          endsOn: row.details.endsOn ?? null,
          history: row.details.history ?? false,
          buttonText: row.details.buttonText?.[locale] ?? null,
          collectionType: row.details.collectionType ?? "seasonal",
          parts: (row.details.parts ?? []).map((p) => ({ key: p.key, name: p.name[locale], text: p.text[locale], imageUrl: p.imageUrl, ids: p.ids })),
          salePercent: row.details.salePercent ?? null,
          lineCovers: row.details.lineCovers ?? {},
          maxPercent: row.details.collectionType === "sale" ? Math.max(row.details.salePercent ?? 0, ...Object.values(row.details.saleItems ?? {})) || null : null,
          message: row.details.message?.[locale] ?? null,
        }
      : null,
    listing: row.details?.listing ?? null,
    parent: parent ? { slug: parent.slug, name: parent.name[locale] } : null,
    children: rows.filter((r) => r.parentId === row.id).map((child) => toCategoryDTO(child, rows, locale)),
  };
}

/**
 * EN: Piece types under a category at any depth (Acessórios → Acessórios de Festa → Brincos).
 * PT: Tipos de peça debaixo de uma categoria, a qualquer nível (Acessórios → Acessórios de Festa → Brincos).
 */
export function typeSlugsUnder(category: Pick<CategoryDTO, "children">): string[] {
  return category.children.flatMap((c) => (c.kind === "type" ? [c.slug, ...typeSlugsUnder(c)] : typeSlugsUnder(c)));
}

/**
 * EN: Accessories of each night of a Natal & Réveillon collection (owner 2026-12-30): the pieces of the part whose type
 *     is an accessory (Acessórios or Acessórios de noiva). The team adds them to the part in Gestão → Colecções.
 * PT: Acessórios de cada noite da colecção Natal & Réveillon (dona 30-12-2026): as peças da parte cujo tipo é acessório
 *     (Acessórios ou Acessórios de noiva). A equipa junta-as à parte em Gestão → Colecções.
 */
export async function festiveAccessories(collection: CategoryDTO, locale: Locale): Promise<{ key: string; name: string; products: ProductDTO[] }[]> {
  const cats = await Promise.all(["acessorios", "acessorios-noiva"].map((s) => findCategory(s, locale)));
  const types = [...new Set(cats.flatMap((c) => (c ? typeSlugsUnder(c) : [])))];
  return Promise.all(
    (collection.details?.parts ?? []).map(async (p) => ({
      key: p.key,
      name: p.name,
      products: types.length && p.ids.length ? await listProducts({ category: collection.slug, ids: p.ids, types }, locale) : [],
    })),
  );
}

export async function getCategoryTree(locale: Locale): Promise<CategoryDTO[]> {
  const rows = await loadCategories();
  return rows.filter((r) => !r.parentId).map((r) => toCategoryDTO(r, rows, locale));
}

/**
 * EN: A main collection that is not active is not on the site at all: no page, not found by name (owner 2026-12-29:
 *     Essenza stays in the back-office, linked to its pieces, never online). Staff see it with "Pré-visualizar".
 * PT: Uma colecção principal que não está activa não existe no site: sem página e sem se encontrar pelo nome (dona
 *     29-12-2026: a Essenza fica na gestão, ligada às peças, nunca online). A equipa vê-a em «Pré-visualizar».
 */
const isOffSite = (r: CategoryRow) => r.kind === "collection" && !r.parentId && !r.details?.active && r.details?.collectionType !== "special";

export async function findCategory(slug: string, locale: Locale): Promise<CategoryDTO | null> {
  const rows = await loadCategories();
  const row = rows.find((r) => r.slug === slug);
  return row && !isOffSite(row) ? toCategoryDTO(row, rows, locale) : null;
}

/** EN: Occasion categories (footer, product editor). PT: Categorias de ocasião (rodapé, editor de produto). */
export async function listOccasions(locale: Locale): Promise<CategorySummary[]> {
  const rows = await loadCategories();
  return rows.filter((r) => r.kind === "occasion").map((r) => ({ slug: r.slug, name: r.name[locale] }));
}

/**
 * EN: A category and everything under it. Bridal accessory types follow "onde aparecem" (Gestão · Tipos de peça):
 *     only in Noivas (default), only in Acessórios, or in both.
 * PT: Uma categoria e tudo o que está por baixo. Os acessórios de noiva seguem "onde aparecem": só Noivas (por
 *     defeito), só Acessórios, ou nos dois.
 */
function withDescendants(rootId: string, rows: CategoryRow[]): string[] {
  const root = rows.find((r) => r.id === rootId);
  const ids = [rootId];
  for (let i = 0; i < ids.length; i++)
    for (const r of rows) if (r.parentId === ids[i] && !(r.kind === "type" && r.details?.showIn === "acessorios" && root?.slug !== r.slug)) ids.push(r.id);
  if (root?.slug === "acessorios") {
    for (const r of rows) if (r.kind === "type" && (r.details?.showIn === "acessorios" || r.details?.showIn === "both") && !ids.includes(r.id)) ids.push(r.id);
  }
  return ids;
}

// ── Products / Produtos ──────────────────────────────────────────────

export type ProductSort = "recommended" | "newest" | "price_asc" | "price_desc" | "size_asc";

export interface ProductFilter {
  category?: string; // EN: includes sub-categories. PT: inclui subcategorias.
  /** EN: In any of these categories (with sub-categories), e.g. Roupas = Festa + Executiva. PT: Em qualquer destas. */
  anyCategory?: string[];
  types?: string[]; // EN: type slugs (chips "Vestidos longos", "Cocktail"). PT: slugs de tipo.
  sizes?: string[];
  sizeLetters?: string[]; // EN: "S", "M"… of sizes in stock (design V3 filter). PT: letras dos tamanhos em stock.
  onSale?: boolean; // EN: "Em campanha": with a sale price. PT: com preço de saldo/campanha.
  colors?: ColorFamily[];
  priceMax?: number;
  priceMin?: number;
  slugs?: string[];
  ids?: string[]; // EN: campaign pieces. PT: peças da campanha.
  isNew?: boolean;
  /** EN: Only pieces that can go to a bridal fitting (Gestão · Editar produto). PT: Só peças que podem ir a prova. */
  fitting?: boolean;
  search?: string;
  sort?: ProductSort;
  limit?: number;
  offset?: number;
}

/**
 * EN: Published (or scheduled with the date reached) and with at least one photo. A piece without one stays in the
 *     shop and in its collection, and shows up by itself with its first photo (owner 2026-12-30).
 * PT: Publicado (ou agendado com a data atingida) e com pelo menos uma fotografia. Sem foto, a peça fica na
 *     loja e na sua colecção, e aparece sozinha com a primeira foto (dona 30-12-2026).
 */
function visibleCondition(): SQL {
  return and(
    or(eq(products.status, "published"), and(eq(products.status, "scheduled"), lte(products.publishAt, new Date()))),
    sql`exists (select 1 from product_images pi where pi.product_id = ${products.id})`,
  )!;
}

// ── Search / Pesquisa ────────────────────────────────────────────────

// EN: Lower case without accents, in SQL and in JS, so "cerimonia" finds "Cerimónia" and "8g1" finds "8G1".
// PT: Minúsculas sem acentos, em SQL e em JS, para "cerimonia" encontrar "Cerimónia" e "8g1" encontrar "8G1".
const ACCENTED = "áàâãäéèêëíìîïóòôõöúùûüçÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇ";
const PLAIN = "aaaaaeeeeiiiiooooouuuuc".repeat(2);
const fold = (value: SQL) => sql`translate(lower(${value}), ${ACCENTED}, ${PLAIN})`;
const foldText = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const STOP_WORDS = new Set(["a", "o", "as", "os", "e", "de", "da", "do", "das", "dos", "em", "com", "para", "the", "and", "of", "for", "with"]);

/** EN: Words of a search, without small linking words, at most five. PT: Palavras de uma pesquisa, até cinco. */
function searchWords(search: string): string[] {
  const words = foldText(search.slice(0, 60)).split(/[\s,;/]+/).filter(Boolean);
  const kept = words.filter((w) => !STOP_WORDS.has(w));
  return (kept.length ? kept : words).slice(0, 5);
}

/**
 * EN: Search of design V3 ("Código, nome, cor ou ocasião"): every word must be in the code, the name, a colour, the
 *     type or a category of the piece (collection, occasion, department, with their sub-categories), in either
 *     language and ignoring accents. Undefined when there is nothing to look for.
 * PT: Pesquisa do V3: cada palavra tem de estar no código, no nome, numa cor, no tipo ou numa categoria da peça (com as
 *     subcategorias), em qualquer idioma e sem contar acentos. Indefinido quando não há nada para procurar.
 */
function searchCondition(search: string, rows: CategoryRow[]): SQL | undefined {
  const words = searchWords(search);
  if (!words.length) return undefined;
  const named = (r: CategoryRow) => foldText(`${r.name.pt} ${r.name.en} ${r.singular?.pt ?? ""} ${r.singular?.en ?? ""}`);
  return and(
    ...words.map((word) => {
      const like = `%${word.replace(/[%_\\]/g, "\\$&")}%`;
      const ids = [...new Set(rows.filter((r) => !isOffSite(r) && named(r).includes(word)).flatMap((r) => withDescendants(r.id, rows)))];
      const idList = sql.join(
        ids.map((id) => sql`${id}`),
        sql`, `,
      );
      const inName = (lang: "pt" | "en") => sql`${fold(sql`${products.name}->>${sql.raw(`'${lang}'`)}`)} like ${like}`;
      const inColor = sql`exists (select 1 from jsonb_array_elements(${products.colors}) c where ${fold(sql`c->'name'->>'pt'`)} like ${like} or ${fold(sql`c->'name'->>'en'`)} like ${like})`;
      return or(
        sql`${fold(sql`${products.code}`)} like ${like}`,
        inName("pt"),
        inName("en"),
        // EN: Model or brand of the Word ("Alexandra", "Jovani"). PT: Modelo ou marca do Word.
        sql`${fold(sql`coalesce(${products.model}, '')`)} like ${like}`,
        inColor,
        ...(ids.length
          ? [
              inArray(products.typeId, ids),
              sql`exists (select 1 from product_categories pc where pc.product_id = ${products.id} and pc.category_id in (${idList}))`,
            ]
          : []),
      )!;
    }),
  );
}

/** EN: The piece with that exact code first, then codes that start with it. PT: O código exacto primeiro. */
function byRelevance<T extends { code: string }>(list: T[], search: string): T[] {
  const q = foldText(search.trim());
  const score = (p: T) => (foldText(p.code) === q ? 0 : foldText(p.code).startsWith(q) ? 1 : 2);
  return list.map((p, i) => ({ p, i, s: score(p) })).sort((a, b) => a.s - b.s || a.i - b.i).map((x) => x.p);
}

async function queryProducts(where: SQL | undefined, sort: ProductSort = "recommended", limit?: number, offset?: number, preview: CollectionPreview | null = null) {
  const db = await getDb();
  const orderBy =
    sort === "price_asc"
      ? [asc(products.price)]
      : sort === "price_desc"
        ? [desc(products.price)]
        : sort === "newest"
          ? [desc(products.createdAt)]
          : [desc(products.isNew), desc(products.createdAt)];
  const rows = await db.query.products.findMany({
    where,
    limit,
    offset,
    orderBy,
    with: {
      type: true,
      collection: true,
      categories: { with: { category: true } },
      variants: { orderBy: (v, o) => [o.asc(v.position)], with: { store: true } },
      images: { orderBy: (i, o) => [o.asc(i.position)] },
    },
  });
  // EN: "Saldo numa peça" switched off (Gestão · Descontos): no struck-through prices. PT: Saldo desligado: sem preço riscado.
  // EN: Running campaigns: the larger discount of sale and campaign. PT: Campanhas a decorrer: o maior entre saldo e campanha.
  // EN: …and active Saldos collections (Gestão → Colecções). PT: …e colecções Saldos activas.
  const priceOf = await livePricing(preview);
  // EN: Piece types under Acessórios (any depth). PT: Tipos de peça debaixo de Acessórios (a qualquer nível).
  const cats = await storedCategories();
  const accRoot = cats.find((c) => c.slug === "acessorios");
  // EN: They get square photos, except the bridal ones worn by the model (veils, capes, belts): upright, whole.
  // PT: Ficam com foto quadrada, menos os de noiva vestidos pela modelo (véus, capas, cintos): ao alto, inteiros.
  const upright = new Set(cats.filter((c) => ["veus-noiva", "capas-noiva", "cintos-noiva"].includes(c.slug)).map((c) => c.id));
  const accTypes = new Set(accRoot ? withDescendants(accRoot.id, cats).filter((id) => !upright.has(id)) : []);
  return rows.map((r) => {
    const best = priceOf(r);
    const accessory = !!r.typeId && accTypes.has(r.typeId);
    return { ...r, salePrice: best === r.salePrice ? r.salePrice : best, accessory };
  });
}

type ProductRow = Awaited<ReturnType<typeof queryProducts>>[number];

export function toProductDTO(row: ProductRow, locale: Locale): ProductDTO {
  const name = row.name[locale];
  return {
    id: row.id,
    slug: row.slug,
    code: row.code,
    name,
    description: row.description[locale],
    composition: row.composition?.[locale] ?? null,
    price: row.price,
    salePrice: row.salePrice,
    isNew: row.isNew,
    bridal: !!row.fitting,
    // EN: "BELLA" / "bella" → "Bella". PT: «BELLA» / «bella» → «Bella».
    modelName: row.model?.trim() ? row.model.trim().toLocaleLowerCase("pt").replace(/(^|[\s-])\p{L}/gu, (c) => c.toLocaleUpperCase("pt")) : null,
    accessory: row.accessory,
    type: row.type ? { slug: row.type.slug, name: (row.type.singular ?? row.type.name)[locale] } : null,
    collection: row.collection ? { slug: row.collection.slug, name: row.collection.name[locale] } : null,
    occasions: row.categories
      .filter((pc) => pc.category.kind === "occasion")
      .map((pc) => ({ slug: pc.category.slug, name: pc.category.name[locale] })),
    colors: row.colors.map((c) => ({ key: c.key, name: c.name[locale], hex: c.hex, family: c.family })),
    images: row.images.map((img) => ({ url: img.url, alt: img.alt?.[locale] ?? name, color: img.color })),
    variants: row.variants.map((v) => ({
      id: v.id,
      sku: v.sku,
      color: v.color,
      size: v.size,
      stock: v.stock,
      store: v.store ? { code: v.store.code, name: v.store.name } : null,
    })),
    stock: row.variants.reduce((sum, v) => sum + v.stock, 0),
  };
}

/**
 * EN: Shop lists, from the catalog cache. Checkout and the gestão use listProductsLive (always the database).
 * PT: Listas da loja, da cache do catálogo. O checkout e a gestão usam listProductsLive (sempre a base).
 * EN: Change the number in the key when the list rules change. PT: Mudar o número da chave quando mudam as regras.
 */
const storedProducts = unstable_cache((filter: ProductFilter, locale: Locale) => listProductsLive(filter, locale), ["catalog-products-4"], { tags: [CATALOG_TAG], revalidate: CATALOG_SECONDS });
export const listProducts = cache(async (filter: ProductFilter, locale: Locale) => {
  // EN: A staff preview never reads or fills the customers' cache. PT: A pré-visualização nunca lê nem enche a cache das clientes.
  const preview = await currentPreview();
  return preview ? listProductsLive(filter, locale, preview) : storedProducts(filter, locale);
});

export async function listProductsLive(filter: ProductFilter, locale: Locale, preview: CollectionPreview | null = null): Promise<ProductDTO[]> {
  const db = await getDb();
  const rows = await storedCategories();
  const conditions: SQL[] = [visibleCondition()];

  const inCategories = (ids: string[]) =>
    inArray(
      products.id,
      db.select({ id: productCategories.productId }).from(productCategories).where(inArray(productCategories.categoryId, ids)),
    );

  if (filter.category) {
    const root = rows.find((r) => r.slug === filter.category);
    if (!root) return [];
    conditions.push(inCategories(withDescendants(root.id, rows)));
    // EN: Bridal accessory types set to "Só Acessórios" leave the bridal pages (also pieces linked there directly).
    // PT: Acessórios de noiva em "Só Acessórios" saem das páginas de noivas (também peças ligadas lá directamente).
    const under = (r: CategoryRow) => {
      for (let p = r.parentId; p; p = rows.find((x) => x.id === p)?.parentId ?? null) if (p === root.id) return true;
      return false;
    };
    const away = rows.filter((r) => r.kind === "type" && r.details?.showIn === "acessorios" && r.id !== root.id && under(r)).map((r) => r.id);
    if (away.length) conditions.push(or(isNull(products.typeId), notInArray(products.typeId, away))!);
  }
  if (filter.anyCategory) {
    const roots = rows.filter((r) => filter.anyCategory!.includes(r.slug));
    if (!roots.length) return [];
    conditions.push(inCategories(roots.flatMap((r) => withDescendants(r.id, rows))));
  }
  // EN: Clothing pages and the Roupas tab show clothes only: the old site also linked some handbags to Executiva; they
  //     stay in Acessórios (owner 2026-12-30). PT: As páginas de roupa e o separador Roupas só mostram roupa: o site
  //     antigo ligava algumas carteiras também à Executiva; ficam só em Acessórios (dona 30-12-2026).
  if ([filter.category, ...(filter.anyCategory ?? [])].some((slug) => slug === "roupa-de-festa" || slug === "roupa-executiva")) {
    const accessories = rows.find((r) => r.slug === "acessorios");
    const ids = accessories ? withDescendants(accessories.id, rows) : [];
    if (ids.length) conditions.push(or(isNull(products.typeId), notInArray(products.typeId, ids))!);
  }
  if (filter.fitting) conditions.push(eq(products.fitting, true));
  if (filter.types?.length) {
    const ids = rows.filter((r) => filter.types!.includes(r.slug)).map((r) => r.id);
    if (!ids.length) return [];
    conditions.push(inArray(products.typeId, ids));
  }
  if (filter.sizes?.length) {
    conditions.push(
      inArray(products.id, db.select({ id: productVariants.productId }).from(productVariants).where(inArray(productVariants.size, filter.sizes))),
    );
  }
  if (filter.ids) {
    if (!filter.ids.length) return [];
    conditions.push(inArray(products.id, filter.ids));
  }
  if (filter.slugs) {
    if (!filter.slugs.length) return [];
    conditions.push(inArray(products.slug, filter.slugs));
  }
  if (filter.isNew !== undefined) conditions.push(eq(products.isNew, filter.isNew));
  if (filter.search !== undefined) {
    const found = searchCondition(filter.search, rows);
    if (!found) return [];
    conditions.push(found);
  }

  let list = (await queryProducts(and(...conditions), filter.sort, filter.limit, filter.offset, preview)).map((r) =>
    toProductDTO(r, locale),
  );
  if (filter.search && (filter.sort ?? "recommended") === "recommended") list = byRelevance(list, filter.search);

  // EN: Filters on jsonb/derived values are applied here. PT: Filtros sobre jsonb/valores derivados aplicados aqui.
  if (filter.colors?.length) list = list.filter((p) => p.colors.some((c) => c.family && filter.colors!.includes(c.family)));
  if (filter.sizeLetters?.length) {
    list = list.filter((p) => p.variants.some((v) => v.stock > 0 && filter.sizeLetters!.includes(sizeParts(v.size).letter)));
  }
  if (filter.onSale) list = list.filter((p) => p.salePrice != null && p.salePrice < p.price);
  if (filter.priceMin !== undefined) list = list.filter((p) => (p.salePrice ?? p.price) >= filter.priceMin!);
  if (filter.priceMax !== undefined) list = list.filter((p) => (p.salePrice ?? p.price) <= filter.priceMax!);
  // EN: Price order on the price she pays (sale included), size order from the smallest size in stock.
  // PT: Ordem de preço pelo preço que paga (com o saldo); ordem de tamanho pelo tamanho mais pequeno em stock.
  const paid = (p: ProductDTO) => p.salePrice ?? p.price;
  if (filter.sort === "price_asc") list = list.map((p, i) => ({ p, i })).sort((a, b) => paid(a.p) - paid(b.p) || a.i - b.i).map((x) => x.p);
  else if (filter.sort === "price_desc") list = list.map((p, i) => ({ p, i })).sort((a, b) => paid(b.p) - paid(a.p) || a.i - b.i).map((x) => x.p);
  else if (filter.sort === "size_asc") {
    const smallest = (p: ProductDTO) => {
      const sizes = p.variants.filter((v) => v.stock > 0).map((v) => v.size);
      return Math.min(...(sizes.length ? sizes : p.variants.map((v) => v.size)).map(sizeRank), 99999);
    };
    list = list.map((p, i) => ({ p, i, k: smallest(p) })).sort((a, b) => a.k - b.k || a.i - b.i).map((x) => x.p);
  }
  return list;
}

/**
 * EN: Suggestions while typing (design V3 "Pesquisa"): collections and occasions, piece types with how many pieces and
 *     the first three pieces, from the same search as the results page but without loading every piece.
 * PT: Sugestões enquanto escreve: colecções e ocasiões, tipos de peça com o número de peças e as três primeiras peças,
 *     com a mesma pesquisa da página de resultados mas sem carregar as peças todas.
 */
export async function searchSuggestions(search: string, locale: Locale): Promise<SearchSuggestionsDTO> {
  const rows = (await loadCategories()).filter((r) => !isOffSite(r));
  const where = searchCondition(search, rows);
  if (!where) return { total: 0, places: [], types: [], products: [] };
  const db = await getDb();
  const priceOf = await livePricing(await currentPreview());
  const found = byRelevance(
    await db
      .select({
        id: products.id,
        slug: products.slug,
        code: products.code,
        typeId: products.typeId,
        collectionId: products.collectionId,
        price: products.price,
        salePrice: products.salePrice,
      })
      .from(products)
      .where(and(visibleCondition(), where))
      .orderBy(desc(products.isNew), desc(products.createdAt)),
    search,
  );
  const byId = new Map(rows.map((r) => [r.id, r]));
  const ranked = (counts: Map<string, number>) => [...counts].sort((a, b) => b[1] - a[1]);
  const add = (counts: Map<string, number>, id: string | null) => id && counts.set(id, (counts.get(id) ?? 0) + 1);

  const typeCounts = new Map<string, number>();
  for (const p of found) add(typeCounts, p.typeId);
  const types = ranked(typeCounts)
    .slice(0, 4)
    .flatMap(([id, count]) => {
      const r = byId.get(id);
      return r ? [{ slug: r.slug, name: r.name[locale], count }] : [];
    });

  // EN: Collections and occasions of the pieces; categories named like the search come first.
  // PT: Colecções e ocasiões das peças; as categorias com o nome pesquisado vêm primeiro.
  const links = found.length
    ? await db
        .select({ productId: productCategories.productId, categoryId: productCategories.categoryId })
        .from(productCategories)
        .where(inArray(productCategories.productId, found.map((p) => p.id)))
    : [];
  const placeCounts = new Map<string, number>();
  for (const p of found) {
    const ids = new Set([p.collectionId, ...links.filter((l) => l.productId === p.id).map((l) => l.categoryId)]);
    for (const id of ids) add(placeCounts, id);
  }
  const words = searchWords(search);
  const named = rows.filter((r) => r.kind !== "type" && words.every((w) => foldText(`${r.name.pt} ${r.name.en}`).includes(w)));
  const counted = ranked(placeCounts).flatMap(([id]) => {
    const r = byId.get(id);
    return r && (r.kind === "collection" || r.kind === "occasion") ? [r] : [];
  });
  const places = [...new Map([...named, ...counted].map((r) => [r.id, r])).values()]
    .slice(0, 4)
    .map((r) => ({ slug: r.slug, name: r.name[locale] }));

  const first = found.slice(0, 3);
  const images = first.length
    ? await db
        .select({ productId: productImages.productId, url: productImages.url })
        .from(productImages)
        .where(inArray(productImages.productId, first.map((p) => p.id)))
        .orderBy(asc(productImages.position))
    : [];

  return {
    total: found.length,
    places,
    types,
    products: first.map((p) => {
      const type = p.typeId ? byId.get(p.typeId) : undefined;
      return {
        slug: p.slug,
        code: p.code,
        type: type ? (type.singular ?? type.name)[locale] : null,
        price: p.price,
        salePrice: priceOf(p),
        image: images.find((i) => i.productId === p.id)?.url ?? null,
      };
    }),
  };
}

/** EN: Slugs are lower-case codes; "8G1L7" and "8g1l7" find the same product. PT: O mesmo produto nos dois casos. */
const storedProduct = unstable_cache((slug: string, locale: Locale) => findProductLive(slug, locale), ["catalog-product-3"], { tags: [CATALOG_TAG], revalidate: CATALOG_SECONDS });
export const findProduct = cache(async (slug: string, locale: Locale) => {
  const preview = await currentPreview();
  return preview ? findProductLive(slug, locale, preview) : storedProduct(slug, locale);
});

async function findProductLive(slug: string, locale: Locale, preview: CollectionPreview | null = null): Promise<ProductDTO | null> {
  const [row] = await queryProducts(and(eq(products.slug, slug.toLowerCase()), visibleCondition()), "recommended", 1, undefined, preview);
  return row ? toProductDTO(row, locale) : null;
}

/**
 * EN: "Complete o look" (design V3): other pieces of the same line (the type's group), same collection first and other
 *     types before the same type, so the suggestions complete the outfit.
 * PT: "Complete o look": outras peças da mesma linha, primeiro da mesma colecção e de outros tipos.
 */
export async function relatedProducts(product: ProductDTO, locale: Locale, limit = 4): Promise<ProductDTO[]> {
  const rows = await loadCategories();
  const type = product.type ? rows.find((r) => r.slug === product.type!.slug) : undefined;
  const line = type?.parentId ? rows.find((r) => r.id === type.parentId)?.slug : undefined;
  const pool = (await listProducts({ category: line ?? product.occasions[0]?.slug }, locale)).filter((p) => p.id !== product.id);
  const score = (p: ProductDTO) => (p.collection?.slug === product.collection?.slug ? 0 : 2) + (p.type?.slug === product.type?.slug ? 1 : 0);
  return pool.sort((a, b) => score(a) - score(b)).slice(0, limit);
}

export function effectivePrice(product: Pick<ProductDTO, "price" | "salePrice">): number {
  return product.salePrice ?? product.price;
}

/**
 * EN: The active seasonal collection (Gestão → Colecções → "Activar"): menu label, hero button, home "Colecção"
 *     section and its message follow it.
 * PT: A colecção sazonal activa (Gestão → Colecções → "Activar"): o menu, o botão do hero, a secção "Colecção" e a
 *     mensagem da entrada seguem-na.
 */
export async function activeCollection(locale: Locale): Promise<(CategoryDTO & { message: string | null; buttonText: string | null; buttonLink: string | null }) | null> {
  const rows = await loadCategories();
  // EN: With several active (rule switched off on activation), the seasonal one leads the menu; otherwise the newest.
  // PT: Com várias activas (regra desligada ao activar), a sazonal vai ao menu; senão a mais recente.
  const row = activeRows(rows).sort((a, b) => Number(isMain(b)) - Number(isMain(a)))[0];
  if (!row) return null;
  return {
    ...toCategoryDTO(row, rows, locale),
    message: row.details?.message?.[locale] ?? null,
    buttonText: row.details?.buttonText?.[locale] ?? null,
    buttonLink: row.details?.buttonLink && row.details.buttonLink !== "auto" ? row.details.buttonLink : null,
  };
}

const isMain = (r: CategoryRow) => !r.details?.collectionType || r.details.collectionType === "seasonal";
const activeRows = (rows: CategoryRow[]) =>
  rows
    .filter((r) => r.kind === "collection" && !r.parentId && r.details?.active && !r.details?.history && r.details?.collectionType !== "special")
    .sort((a, b) => (b.details?.activatedAt ?? "").localeCompare(a.details?.activatedAt ?? ""));

/**
 * EN: Every active collection, newest first: the home draws a section for each (seasonal, Natal & Réveillon, Saldos).
 * PT: Todas as colecções activas, a mais recente primeiro: o Início desenha uma secção para cada uma.
 */
export async function activeCollections(locale: Locale): Promise<CategoryDTO[]> {
  const rows = await loadCategories();
  return activeRows(rows).map((r) => toCategoryDTO(r, rows, locale));
}

/** EN: Every seasonal collection slug (to swap old links for the active one). PT: Slugs das colecções sazonais. */
export async function seasonalSlugs(): Promise<string[]> {
  const rows = await loadCategories();
  return rows.filter((r) => r.kind === "collection" && (!r.parentId || rows.find((x) => x.id === r.parentId)?.kind === "collection")).map((r) => r.slug);
}

/** EN: Units sold per product (paid, not cancelled orders). PT: Unidades vendidas por peça. */
export async function bestsellerCounts(): Promise<Map<string, number>> {
  const db = await getDb();
  const rows = await db
    .select({ id: orderLines.productId, n: sql<number>`sum(${orderLines.quantity})` })
    .from(orderLines)
    .innerJoin(orders, eq(orders.id, orderLines.orderId))
    .where(and(eq(orders.paymentStatus, "paid"), eq(orders.kind, "purchase")))
    .groupBy(orderLines.productId);
  return new Map(rows.filter((r) => r.id).map((r) => [r.id!, Number(r.n)]));
}
