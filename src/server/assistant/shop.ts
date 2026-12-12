import "server-only";
import { norm, type ChatCard } from "@/data/assistant";
import { formatMZN } from "@/lib/format";
import { categoryHref, productHref } from "@/lib/links";
import { sizeParts } from "@/lib/sizes";
import { localizePath } from "@/i18n/config";
import type { ColorFamily, Locale, ProductDTO } from "@/types";
import { findProduct, listProducts, loadCategories, type CategoryRow, type ProductFilter } from "../catalog";

/**
 * EN: The assistant looks in the shop (owner 2026-12-12, "mais esperto, sem IA"): from what the customer writes it
 *     reads the kind of piece (the live categories of the site, so a type created in the back-office is understood at
 *     once), the occasion, colour, size, price and model names, and answers with a few pieces and a link to the
 *     filtered list. Nothing is sent outside the site.
 * PT: O assistente procura na loja (dona 12-12-2026, "mais esperto, sem IA"): do que a cliente escreve lê o tipo de
 *     peça (as categorias do site, por isso um tipo novo da gestão é logo percebido), a ocasião, a cor, o tamanho,
 *     o preço e o nome dos modelos, e responde com algumas peças e a ligação para a lista filtrada. Nada sai do site.
 */

export interface ShopAnswer {
  text: string;
  cards: ChatCard[];
  more: { label: string; href: string } | null;
  chips: string[];
  /** EN: Nothing found at all. PT: Nada encontrado. */
  empty: boolean;
}

/** EN: What was understood. PT: O que foi percebido. */
export interface ShopQuery {
  types: CategoryRow[];
  place: CategoryRow | null; // EN: department, occasion or collection. PT: departamento, ocasião ou colecção.
  colors: ColorFamily[];
  colorWords: string[];
  letters: string[];
  numbers: string[];
  priceMin?: number;
  priceMax?: number;
  names: string[];
  /** EN: Names written with a capital ("Alexandra"): surely a model name. PT: Nomes com maiúscula: nome de modelo. */
  proper: string[];
  /** EN: "fato com saia" → "saia": a detail of the piece's name, not a type. PT: Um detalhe do nome, não um tipo. */
  detail?: string;
  /** EN: How each name was written ("Verónica"). PT: Como cada nome foi escrito. */
  written: Record<string, string>;
  asksPrice: boolean;
}

const L = (locale: Locale, pt: string, en: string) => (locale === "pt" ? pt : en);

// EN: Colour words → colour family of the site filter. PT: Palavras de cor → família de cor do filtro.
const COLORS: [ColorFamily, string[]][] = [
  ["red", ["vermelh", "encarnad", "red", "bordo", "bordeaux", "vinho", "burgundy", "coral"]],
  ["black", ["pret", "black", "negr"]],
  ["blue", ["azul", "azuis", "blue", "navy", "marinho", "turquesa", "celeste"]],
  ["off_white", ["branc", "white", "off white", "off-white", "marfim", "ivory", "creme", "perola", "cream"]],
  ["beige", ["bege", "beige", "nude", "camel", "castanh", "brown", "caramelo", "champanhe", "champagne"]],
  ["fuchsia", ["fucsia", "fuchsia", "rosa", "pink", "magenta", "lilas", "roxo", "roxa", "purple", "lavanda"]],
  ["green", ["verde", "green", "esmeralda", "emerald", "oliva"]],
  ["gold", ["dourad", "ouro", "gold", "prata", "prateado", "silver", "metalizad"]],
];

const COLOR_NAMES: Record<ColorFamily, [string, string]> = {
  red: ["vermelho", "red"],
  black: ["preto", "black"],
  blue: ["azul", "blue"],
  off_white: ["branco / off-white", "white / off-white"],
  beige: ["bege / nude", "beige / nude"],
  fuchsia: ["rosa / fúcsia", "pink / fuchsia"],
  green: ["verde", "green"],
  gold: ["dourado / prateado", "gold / silver"],
};

/** EN: "Vestidos longos", "Vestidos cocktail" → "vestidos". PT: A palavra comum dos tipos. */
function typeWord(types: CategoryRow[], locale: Locale) {
  if (types.length === 1) return types[0].name[locale].toLowerCase();
  const first = [...new Set(types.map((t) => (locale === "pt" ? t.name[locale].split(/\s+/)[0] : (t.name[locale].split(/\s+/).pop() ?? "")).toLowerCase()))];
  return first.length === 1 ? first[0] : null;
}

// EN: Words that point to a category of the site, by slug (used only when that slug exists).
// PT: Palavras que apontam para uma categoria do site, pelo slug (só se o slug existir).
const ALIASES: Record<string, string[]> = {
  "roupa-de-festa": ["noite", "festa", "cerimonia", "evening", "party"],
  "roupa-executiva": ["trabalho", "escritorio", "executiv", "office", "work"],
  convidada: ["convidad", "guest"],
  gala: ["gala", "baile"],
  "madrinha-mae-noiva": ["madrinha", "mae da noiva", "mae do noivo", "mae dos noivos", "bridesmaid"],
  "noivado-lobolo": ["noivado", "lobolo", "engagement"],
  "finalistas-debutantes": ["finalista", "debutante", "formatura", "graduation", "prom"],
  "evento-corporativo": ["corporativ", "empresa", "conferencia"],
  "vestidos-de-noiva": ["vestido de noiva", "vestidos de noiva", "wedding dress", "bridal dress"],
  noivas: ["noiva", "bride", "bridal", "casar"],
  "bodys-modeladores": ["body", "bodies"],
  "blazers-casacos": ["casaco", "jacket", "blazer"],
  modeladores: ["modelador", "cinta", "shapewear"],
  "vestidos-cocktail": ["cocktail", "curto", "curta", "short dress"],
  "vestidos-longos": ["longo", "comprido", "long dress", "gown"],
  "macaoes-festa": ["macacao", "macacoes", "jumpsuit"],
  "fatos-executivos": ["fato", "fatos", "suit"],
  "sapatos-cerimonia": ["sapato", "sapatos", "salto", "sandalia", "shoe", "heels"],
  pochettes: ["pochette", "clutch", "bolsa de festa"],
  carteiras: ["carteira", "mala", "bolsa", "bag"],
  bijuteria: ["brinco", "colar", "pulseira", "joia", "bijut", "jewel", "earring", "necklace"],
};

// EN: Words that are never a model name. PT: Palavras que nunca são nome de modelo.
const STOP = new Set(
  "ola bom boa dia tarde noite obrigada obrigado quero queria gostaria saber tem tens temos teem tenho voces voce vcs pode podem posso para pra por com sem uma umas uns algum alguma algo alguns algumas qual quais quanto quanta quantos custa custam preco precos valor sim nao mais menos muito muita esse essa este esta isso aquele aquela ainda existe existem disponivel disponiveis loja site cor cores tamanho tamanhos numero modelo modelos peca pecas roupa roupas favor please have do you want would like how much what which price size colour color looking for need show me also and the with any some como onde quando porque sobre cada muito vosso vossa vossos nossa nosso vendem vende ver mostrar procuro procurar estou".split(" "),
);

/** EN: Plural and accents out: "macacões" → "macacao". PT: Sem plural nem acentos. */
const stem = (w: string) => w.replace(/(oes|aes|ais)$/, "ao").replace(/(ns)$/, "m").replace(/(es|s)$/, "");
const tokens = (n: string) => n.split(/[^a-z0-9]+/).filter(Boolean);

function lev1(a: string, b: string) {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return a.slice(i + 1) === b.slice(i + 1) || a.slice(i) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i);
}

/** EN: A word of the text is this word (plural, accents and one typo forgiven). PT: Plural, acentos e um erro perdoados. */
export function sameWord(text: string, word: string) {
  const w = stem(word);
  if (!w) return false;
  return tokens(text).some((t) => {
    const s = stem(t);
    return s === w || (w.length >= 5 && s.length >= 5 && lev1(s, w)) || (w.length >= 4 && s.startsWith(w) && s.length - w.length <= 3);
  });
}

/** EN: A phrase of the text ("mae da noiva") or a word start ("vermelh"). PT: Frase do texto ou início de palavra. */
function hasPhrase(n: string, phrase: string) {
  const p = norm(phrase).trim();
  if (p.includes(" ")) return ` ${n} `.includes(` ${p} `) || ` ${n} `.includes(` ${p}`);
  return sameWord(n, p) || tokens(n).some((t) => p.length >= 4 && t.startsWith(p));
}

const DISTINCT = (name: string) => tokens(norm(name)).filter((w) => !["de", "da", "do", "e", "roupa", "the"].includes(w));

function parseNumber(raw: string) {
  const m = raw.replace(/\s+(?=\d{3}\b)/g, "").replace(/(\d)[.,](?=\d{3}\b)/g, "$1");
  const n = Number(m.match(/\d+(?:[.,]\d+)?/)?.[0]?.replace(",", "."));
  if (!Number.isFinite(n)) return undefined;
  return /mil\b|k\b/.test(raw) ? n * 1000 : n;
}

/** EN: Read what the customer is looking for. PT: Ler o que a cliente procura. */
export async function readShopQuery(text: string, locale: Locale): Promise<ShopQuery> {
  const whole = norm(text);
  // EN: "fato com saia": the skirt is part of the suit, not the type "Saias". PT: A saia faz parte do fato.
  const withPart = whole.match(/\bcom (saia|calca|calcas|vestido|calcao|calcoes)\b/);
  const detail = withPart ? stem(withPart[1]) : undefined;
  const n = withPart ? whole.replace(withPart[0], " ") : whole;
  const rows = await loadCategories();
  const under = (r: CategoryRow, root: CategoryRow) => {
    for (let p: CategoryRow | undefined = r; p; p = p.parentId ? rows.find((x) => x.id === p!.parentId) : undefined) if (p.id === root.id) return true;
    return false;
  };

  // EN: Types: all distinctive words of the name (or an alias) → full; only the first word → partial ("vestido").
  // PT: Tipos: todas as palavras do nome (ou um sinónimo) → completo; só a primeira palavra → parcial ("vestido").
  const full: CategoryRow[] = [];
  const partial: CategoryRow[] = [];
  for (const r of rows.filter((x) => x.kind === "type")) {
    const words = [...new Set([...DISTINCT(r.name.pt), ...DISTINCT(r.singular?.pt ?? "")])];
    const en = DISTINCT(r.name.en);
    const all = (ws: string[]) => ws.length > 0 && ws.every((w) => sameWord(n, w));
    const alias = (ALIASES[r.slug] ?? []).some((a) => hasPhrase(n, a));
    if (all(DISTINCT(r.name.pt)) || all(DISTINCT(r.singular?.pt ?? "")) || all(en)) full.push(r);
    else if (alias || (words[0] && sameWord(n, words[0])) || (en.length && sameWord(n, en[en.length - 1]))) partial.push(r);
  }
  // EN: "vestido de noiva" also matches "Vestidos longos" partially: full matches win. PT: Os completos ganham.
  let types = full.length ? full : partial;

  // EN: Department, occasion or collection. PT: Departamento, ocasião ou colecção.
  const places = rows
    .filter((r) => r.kind !== "type")
    .map((r) => {
      const words = DISTINCT(r.name.pt);
      const en = DISTINCT(r.name.en);
      const hit =
        (words.length && words.every((w) => sameWord(n, w))) ||
        (en.length && en.every((w) => sameWord(n, w))) ||
        (r.kind === "occasion" && words[0] && sameWord(n, words[0])) ||
        (ALIASES[r.slug] ?? []).some((a) => hasPhrase(n, a));
      return hit ? { r, score: words.length + (r.kind === "occasion" || r.kind === "collection" ? 10 : 0) } : null;
    })
    .filter((x): x is { r: CategoryRow; score: number } => !!x)
    .sort((a, b) => b.score - a.score);
  let place: CategoryRow | null = places[0]?.r ?? null;

  // EN: "Modeladores" is the department, not "Modeladores de braços". PT: "Modeladores" é o departamento.
  if (place && !full.length && types.length && types.every((t) => DISTINCT(place!.name.pt).includes(DISTINCT(t.name.pt)[0]))) types = [];
  // EN: "vestido de festa" → the dress types under Roupa de Festa. PT: Os tipos de vestido dentro de Roupa de Festa.
  if (place && types.length) {
    const inside = types.filter((t) => under(t, place!));
    if (inside.length) {
      types = inside;
      if (place.kind === "department") place = null;
    } else if (place.kind === "department") {
      // EN: A dress "for a wedding" (bridal words) with other types: keep the types. PT: Manter os tipos.
      place = null;
    }
  }
  // EN: Bridal words without "noiva" dresses asked: a party dress for a wedding guest is not a bridal dress.
  // PT: Um vestido para um casamento (convidada) não é vestido de noiva.
  if (types.length > 1 && !hasPhrase(n, "noiva") && !hasPhrase(n, "bride")) types = types.filter((t) => !t.slug.includes("noiva") || types.length === 1);

  const colorWords: string[] = [];
  const colors = COLORS.filter(([, words]) => words.some((w) => hasPhrase(n, w) && colorWords.push(w))).map(([f]) => f);

  // EN: Sizes: letters after "tamanho"/"size" or written in capitals; numbers after "tamanho"/"número".
  // PT: Tamanhos: letras depois de "tamanho" ou em maiúsculas; números depois de "tamanho"/"número".
  const letters = new Set<string>();
  for (const m of text.matchAll(/\b(XXXL|XXL|XL|XS|S|M|L)\b/g)) letters.add(m[1]);
  for (const m of n.matchAll(/\b(?:tamanho|tam|size|tamanhos)\s+(xxxl|xxl|xl|xs|s|m|l)\b/g)) letters.add(m[1].toUpperCase());
  const numbers = [...n.matchAll(/\b(?:tamanho|tam|size|numero|n|no|calco|calcado)\.?\s*(\d{2}(?:[.,]5)?)\b/g)].map((m) => m[1].replace(",", "."));

  let priceMin: number | undefined;
  let priceMax: number | undefined;
  const between = n.match(/entre\s+([\d.,\s]+(?:mil|k)?)\s*(?:mt|meticais)?\s*e\s+([\d.,\s]+(?:mil|k)?)/);
  if (between) {
    priceMin = parseNumber(between[1]);
    priceMax = parseNumber(between[2]);
  } else {
    const max = n.match(/(?:abaixo de|ate|menos de|maximo|max|no maximo|inferior a|under|below|less than|up to)\s+([\d.,\s]+(?:mil|k)?)/);
    const min = n.match(/(?:acima de|mais de|a partir de|superior a|over|above|from)\s+([\d.,\s]+(?:mil|k)?)/);
    if (max) priceMax = parseNumber(max[1]);
    if (min) priceMin = parseNumber(min[1]);
  }

  // EN: Model names ("vestido Alexandra"): the words nothing else explained. PT: As palavras que nada explicou.
  const used = new Set<string>([...colorWords.map(norm), ...[...letters].map((x) => x.toLowerCase()), ...numbers]);
  for (const r of [...types, ...(place ? [place] : [])]) for (const w of [...DISTINCT(r.name.pt), ...DISTINCT(r.name.en), ...(ALIASES[r.slug] ?? [])]) used.add(stem(norm(w)));
  const names = tokens(n).filter((t) => t.length >= 4 && !/\d/.test(t) && !STOP.has(t) && ![...used].some((u) => stem(t).startsWith(stem(u)) || stem(u).startsWith(stem(t))) && !rows.some((r) => DISTINCT(r.name.pt).some((w) => sameWord(t, w))));

  const proper = text
    .split(/\s+/)
    .slice(1)
    .filter((w) => /^[A-ZÀ-Ý][a-zà-ÿ]{3,}/.test(w))
    .map((w) => norm(w).replace(/[^a-z]/g, ""))
    .filter((w) => names.includes(w));

  const asksPrice = /\b(quanto|preco|precos|custa|custam|valor|price|cost|how much)\b/.test(n);
  void locale;
  const written: Record<string, string> = {};
  // EN: "Rosa Clará": a capitalised word before the name belongs to it. PT: Palavra com maiúscula antes do nome.
  const raw = text.split(/[^\p{L}\p{N}&]+/u).filter(Boolean);
  raw.forEach((w, i) => {
    if (!names.includes(norm(w))) return;
    const before = i > 1 && /^\p{Lu}/u.test(raw[i - 1]) && /^\p{Lu}/u.test(w) ? `${raw[i - 1]} ` : "";
    written[norm(w)] = `${before}${w}`;
  });
  return { types, place, colors, colorWords, letters: [...letters], numbers, priceMin, priceMax, names: names.slice(0, 3), proper, written, asksPrice, ...(detail ? { detail } : {}) };
}

/** EN: Did the customer ask for pieces at all? PT: A cliente pediu peças? */
export const isShopQuery = (q: ShopQuery) => q.types.length > 0 || !!q.place || q.colors.length > 0;

function sizeFits(p: ProductDTO, q: Pick<ShopQuery, "letters" | "numbers">) {
  if (!q.letters.length && !q.numbers.length) return true;
  return p.variants.some((v) => {
    if (v.stock <= 0) return false;
    const parts = sizeParts(v.size);
    const segs = v.size.toUpperCase().split("/").map((s) => s.replace(/(EUR|US)$/, ""));
    return q.letters.includes(parts.letter) || q.numbers.some((x) => segs.includes(x) || parts.letter === `${x} EU` || v.size === x);
  });
}

function card(p: ProductDTO, locale: Locale): ChatCard {
  const sale = p.salePrice != null && p.salePrice < p.price;
  return {
    slug: p.slug,
    href: productHref(p.slug, locale),
    title: p.type?.name ? `${p.type.name} ${p.code}` : p.name,
    price: formatMZN(sale ? p.salePrice! : p.price, locale).replace(",00", ""),
    was: sale ? formatMZN(p.price, locale).replace(",00", "") : null,
    image: p.images[0]?.url ?? null,
  };
}

async function find(q: ShopQuery, locale: Locale) {
  const base: ProductFilter = {
    ...(q.types.length ? { types: q.types.map((t) => t.slug) } : {}),
    ...(q.place ? { category: q.place.slug } : {}),
    ...(q.colors.length ? { colors: q.colors } : {}),
    ...(q.priceMin !== undefined ? { priceMin: q.priceMin } : {}),
    ...(q.priceMax !== undefined ? { priceMax: q.priceMax } : {}),
  };
  const list = await listProducts(base, locale);
  return list.filter((p) => p.stock > 0 && sizeFits(p, q) && (!q.detail || norm(p.name).includes(` com ${q.detail}`)));
}

/** EN: Words for what was asked: "vestidos longos pretos, tamanho M". PT: Palavras para o que foi pedido. */
function describe(q: ShopQuery, locale: Locale) {
  const what = typeWord(q.types, locale) ?? (q.place ? "" : L(locale, "peças", "pieces"));
  const where = q.place ? `${what ? " · " : ""}${q.place.name[locale]}` : "";
  const color = q.colors.length ? `, ${q.colors.map((c) => COLOR_NAMES[c][locale === "pt" ? 0 : 1]).join(L(locale, " ou ", " or "))}` : "";
  const part = q.detail ? ` ${L(locale, "com", "with")} ${q.detail.replace("calca", "calça")}` : "";
  const size = [...q.letters, ...q.numbers].length ? `, ${L(locale, "tamanho", "size")} ${[...q.letters, ...q.numbers].join("/")}` : "";
  const price =
    q.priceMax !== undefined
      ? `, ${L(locale, "até", "up to")} ${formatMZN(q.priceMax, locale).replace(",00", "")}`
      : q.priceMin !== undefined
        ? `, ${L(locale, "a partir de", "from")} ${formatMZN(q.priceMin, locale).replace(",00", "")}`
        : "";
  return `${what}${part}${where}${color}${size}${price}`;
}

/** EN: Link "Ver todas" with the site filters. PT: Ligação "Ver todas" com os filtros do site. */
function listHref(q: ShopQuery, locale: Locale, rows: CategoryRow[]) {
  // EN: "fato com saia preto": the search page finds the name. PT: A pesquisa encontra pelo nome.
  if (q.detail && q.types.length) {
    const piece = stem(norm(typeWord(q.types, "pt") ?? "").trim().split(" ")[0] ?? "");
    const words = [piece, "com", q.detail.replace("calca", "calça").replace("calcao", "calção"), ...q.colors.map((c) => COLOR_NAMES[c][0].split(" ")[0])];
    return `${localizePath(locale, "/search")}?${new URLSearchParams({ q: words.join(" ") })}`;
  }
  const params = new URLSearchParams();
  for (const c of q.colors) params.append("color", c);
  for (const l of q.letters) params.append("size", l);
  let slug = q.place?.slug ?? null;
  if (q.types.length) {
    const parents = [...new Set(q.types.map((t) => t.parentId))];
    if (!slug && parents.length === 1) slug = rows.find((r) => r.id === parents[0])?.slug ?? null;
    if (q.types.length === 1 && slug !== q.types[0].slug) params.set("type", q.types[0].slug);
    if (!slug && q.types.length === 1) slug = q.types[0].slug;
  }
  if (!slug) {
    // EN: Types of different departments ("vestidos"): the search page. PT: Tipos de vários departamentos: a pesquisa.
    const word = typeWord(q.types, "pt");
    if (!word) return null;
    const search = new URLSearchParams({ q: [word, ...q.colors.map((c) => COLOR_NAMES[c][0].split(" ")[0])].join(" ") });
    return `${localizePath(locale, "/search")}?${search}`;
  }
  const qs = params.toString();
  return `${categoryHref(slug, locale)}${qs ? `?${qs}` : ""}`;
}

const SIZE_ORDER = ["XXS", "XS", "S", "M", "L", "XL", "XXL", "XXXL"];
const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);

/**
 * EN: Next choices for a list (owner 2026-12-12): the colours it has, then its sizes, as buttons ("Vermelho",
 *     "Tamanho M"); each one narrows the conversation's pieces.
 * PT: As escolhas seguintes de uma lista: as cores que tem, depois os tamanhos, como botões; cada uma reduz.
 */
function refineChips(q: ShopQuery, list: ProductDTO[], locale: Locale): string[] {
  if (!q.colors.length) {
    const counts = new Map<ColorFamily, number>();
    for (const p of list) for (const f of new Set(p.colors.map((c) => c.family).filter((f): f is ColorFamily => !!f))) counts.set(f, (counts.get(f) ?? 0) + 1);
    if (counts.size >= 2)
      return [...counts]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 7)
        .map(([f]) => cap(COLOR_NAMES[f][locale === "pt" ? 0 : 1].split(" / ")[0]));
  }
  if (!q.letters.length && !q.numbers.length) {
    const sizes = new Set<string>();
    for (const p of list) for (const v of p.variants) if (v.stock > 0) sizes.add(sizeParts(v.size).letter);
    const letters = [...sizes].filter((x) => SIZE_ORDER.includes(x)).sort((a, b) => SIZE_ORDER.indexOf(a) - SIZE_ORDER.indexOf(b));
    const shoes = [...sizes]
      .filter((x) => / EU$/.test(x))
      .map((x) => x.replace(" EU", ""))
      .sort((a, b) => Number(a) - Number(b));
    const chips = [...letters.map((x) => L(locale, `Tamanho ${x}`, `Size ${x}`)), ...shoes.map((x) => L(locale, `Número ${x}`, `Size ${x}`))];
    if (chips.length >= 2) return chips.slice(0, 8);
  }
  return [];
}

/** EN: Chat cards of chosen pieces (team reply). PT: Cartões das peças escolhidas (resposta da equipa). */
export async function cardsFor(slugs: string[], locale: Locale): Promise<ChatCard[]> {
  const out: ChatCard[] = [];
  for (const slug of slugs.slice(0, 8)) {
    const p = await findProduct(slug, locale);
    if (p) out.push(card(p, locale));
  }
  return out;
}

/**
 * EN: Gestão → reply → "Sugerir peças": browse from the top (collections, occasions, departments) to the pieces,
 *     narrowing by type, colour and size with a click. PT: Navegar do topo até às peças, com um clique de cada vez.
 */
export async function browse(search: string, locale: Locale) {
  const rows = await loadCategories();
  if (!search.trim()) return { text: "", cards: [] as ChatCard[], chips: rows.filter((r) => !r.parentId).map((r) => r.name[locale]), total: 0 };
  const q = await readShopQuery(search, locale);
  if (!isShopQuery(q)) return { text: "", cards: [] as ChatCard[], chips: [] as string[], total: 0 };
  const list = await find(q, locale);
  const children = q.place && !q.types.length ? rows.filter((r) => r.parentId === q.place!.id).map((r) => r.name[locale]) : [];
  return {
    text: list.length
      ? L(locale, `${list.length} peças: ${describe(q, locale)}.`, `${list.length} pieces: ${describe(q, locale)}.`)
      : L(locale, `Nenhuma peça: ${describe(q, locale)}.`, `No pieces: ${describe(q, locale)}.`),
    cards: list.slice(0, 12).map((p) => card(p, locale)),
    chips: children.length ? children : refineChips(q, list, locale),
    total: list.length,
  };
}

/** EN: The answer with pieces. PT: A resposta com peças. */
export async function shopAnswer(q: ShopQuery, locale: Locale): Promise<ShopAnswer> {
  const rows = await loadCategories();
  let list = await find(q, locale);
  let note = "";
  let shown = q;
  // EN: Nothing: let go of the size, then the price, then the colour, and say so. PT: Largar tamanho, preço, cor.
  if (!list.length) {
    const tries: [Partial<ShopQuery>, string][] = [
      [{ place: null }, L(locale, "para essa ocasião", "for that occasion")],
      [{ detail: undefined }, L(locale, "com esse detalhe", "with that detail")],
      [{ detail: undefined, letters: [], numbers: [] }, L(locale, "nesse tamanho", "in that size")],
      [{ detail: undefined, letters: [], numbers: [], priceMin: undefined, priceMax: undefined }, L(locale, "nesse tamanho e preço", "in that size and price")],
      [{ detail: undefined, letters: [], numbers: [], priceMin: undefined, priceMax: undefined, colors: [], colorWords: [] }, L(locale, "com essas características", "with those details")],
      [{ detail: undefined, place: null }, L(locale, "para essa ocasião", "for that occasion")],
      [{ detail: undefined, letters: [], numbers: [], priceMin: undefined, priceMax: undefined, colors: [], colorWords: [], place: null }, L(locale, "com essas características", "with those details")],
    ];
    for (const [change, why] of tries) {
      const next = { ...q, ...change };
      if (JSON.stringify(next) === JSON.stringify(shown)) continue;
      const found = await find(next, locale);
      if (found.length) {
        list = found;
        note = L(
          locale,
          `Neste momento não tenho ${describe(q, locale)} no site (${why}). Mas temos ${describe(next, locale)}:`,
          `Right now I don't have ${describe(q, locale)} on the site (${why}). But we have ${describe(next, locale)}:`,
        );
        shown = next;
        break;
      }
    }
  }
  const children = q.place && !q.types.length ? rows.filter((r) => r.parentId === q.place!.id && (r.kind === "type" || r.kind === "department")).map((r) => r.name[locale]) : [];
  if (!list.length)
    return {
      text: L(
        locale,
        `Neste momento não encontro ${describe(q, locale)} no site. As nossas peças são únicas e chegam novidades com frequência: a equipa pode confirmar o que está na loja.`,
        `I can't find ${describe(q, locale)} on the site right now. Our pieces are unique and new ones arrive often: the team can check what is in store.`,
      ),
      cards: [],
      more: null,
      chips: children.slice(0, 8),
      empty: true,
    };
  const prices = list.map((p) => (p.salePrice != null && p.salePrice < p.price ? p.salePrice : p.price)).filter((x) => x > 0);
  const range =
    prices.length > 1 && Math.min(...prices) !== Math.max(...prices)
      ? L(locale, ` Os preços vão de ${formatMZN(Math.min(...prices), locale).replace(",00", "")} a ${formatMZN(Math.max(...prices), locale).replace(",00", "")}.`, ` Prices go from ${formatMZN(Math.min(...prices), locale).replace(",00", "")} to ${formatMZN(Math.max(...prices), locale).replace(",00", "")}.`)
      : "";
  const count = list.length;
  const head =
    note ||
    L(
      locale,
      `${count === 1 ? "Temos 1 peça" : `Temos ${count} peças`} no site: ${describe(shown, locale)}.${q.asksPrice || q.priceMax !== undefined || q.priceMin !== undefined ? range : ""}`,
      `${count === 1 ? "We have 1 piece" : `We have ${count} pieces`} on the site: ${describe(shown, locale)}.${q.asksPrice || q.priceMax !== undefined || q.priceMin !== undefined ? range : ""}`,
    );
  const href = listHref(shown, locale, rows);
  return {
    text: `${head.trim()} ${L(locale, "Como as peças são únicas, a disponibilidade pode mudar.", "As pieces are unique, availability can change.")}${count > 4 ? L(locale, " Aqui estão algumas:", " Here are some:") : ""}`,
    cards: list.slice(0, 4).map((p) => card(p, locale)),
    more: href ? { label: L(locale, `Ver todas (${count})`, `See all (${count})`), href } : null,
    chips: children.length ? children.slice(0, 8) : refineChips(shown, list, locale),
    empty: false,
  };
}

/** EN: Pieces by model name ("Alexandra"). PT: Peças pelo nome do modelo. */
export async function namedPieces(q: ShopQuery, locale: Locale): Promise<ShopAnswer | null> {
  for (const name of q.names) {
    // EN: The name is not a type, colour or common word, so what the search finds is by code, name or model/brand.
    //     Colour, size and type asked with it narrow the list when something is left ("Xscape pretos").
    // PT: O nome não é tipo, cor nem palavra comum: a pesquisa encontra-o pelo código, nome ou modelo/marca. A cor, o
    //     tamanho e o tipo pedidos com ele reduzem a lista, se sobrar alguma peça.
    const all = (await listProducts({ search: name }, locale)).filter((p) => p.stock > 0);
    const narrow = all.filter(
      (p) =>
        (!q.colors.length || p.colors.some((c) => c.family && q.colors.includes(c.family))) &&
        (!q.types.length || q.types.some((t) => t.slug === p.type?.slug)) &&
        sizeFits(p, q),
    );
    const list = narrow.length ? narrow : all;
    if (!list.length) continue;
    const one = list.length === 1 ? list[0] : null;
    const sizes = one ? [...new Set(one.variants.filter((v) => v.stock > 0).map((v) => sizeParts(v.size).letter))] : [];
    const c = one ? card(one, locale) : null;
    const written = q.written[name] ?? name;
    const shown = written.charAt(0).toUpperCase() + written.slice(1);
    return {
      text: one
        ? L(
            locale,
            `«${shown}»: ${c!.title}, ${c!.price}${c!.was ? ` (antes ${c!.was})` : ""}.${sizes.length ? ` Tamanhos em stock: ${sizes.join(", ")}.` : " Neste momento está esgotado."}`,
            `"${shown}": ${c!.title}, ${c!.price}${c!.was ? ` (was ${c!.was})` : ""}.${sizes.length ? ` Sizes in stock: ${sizes.join(", ")}.` : " It is sold out right now."}`,
          )
        : L(locale, `Encontrei ${list.length} peças «${shown}»:`, `I found ${list.length} "${shown}" pieces:`),
      cards: list.slice(0, 4).map((p) => card(p, locale)),
      more: list.length > 4 ? { label: L(locale, `Ver todas (${list.length})`, `See all (${list.length})`), href: `${localizePath(locale, "/search")}?q=${encodeURIComponent(name)}` } : null,
      chips: [],
      empty: false,
    };
  }
  return null;
}
