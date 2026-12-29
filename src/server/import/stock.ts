import "server-only";
import { and, asc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { buildName, toColor, toSize } from "@/lib/import/shopify";
import type { ProductColor } from "@/types";
import { audit } from "../audit";
import { getDb } from "../db";
import { categories, productCategories, productVariants, products, stores } from "../db/schema";
import { AppError } from "../errors";
import { accessOf, type StaffContext } from "../staff/access";
import { readZip } from "../xlsx";

/**
 * EN: "Produtos → Importar → Stock Total (Word)". The owner's Word "Stock Total" is the store's reality (owner
 *     2026-12-12): the site must match it in pieces, quantities, prices, categories and what is visible.
 *     - One table row = one piece (code · brand/description · size · colour · price), grouped under a section title
 *       ("VESTIDOS LONGOS (391)") that gives the piece type (and the bridal collection).
 *     - Shapewear: the row has its own MD code; the store code is the model number written above the rows ("011967").
 *     - Orange rows ("devolvidos à dona") are left out; yellow rows (photo not edited yet) count like the others.
 *     - Products in the Word are published (the store shows them once they have a photo); products not in the Word go back to draft
 *       ("armazém": not visible, kept with their data). Sale prices are not touched here.
 *     Step 1 shows what changes (nothing is written); step 2 applies it in small batches (safe to repeat).
 * PT: "Produtos → Importar → Stock Total (Word)". O Word "Stock Total" da dona é a realidade da loja (dona 12-12-2026):
 *     o site tem de ficar igual em peças, quantidades, preços, categorias e no que está visível.
 *     - Uma linha da tabela = uma peça (código · marca/descrição · tamanho · cor · preço), debaixo de um título de secção
 *       ("VESTIDOS LONGOS (391)") que dá o tipo de peça (e a colecção das noivas).
 *     - Modeladores: a linha tem um código MD próprio; o código da loja é o número do modelo escrito por cima ("011967").
 *     - As linhas a laranja ("devolvidos à dona") ficam de fora; as amarelas (foto ainda não editada) contam como as outras.
 *     - O que está no Word fica publicado (a loja mostra-o quando tiver foto); o que não está volta a rascunho ("armazém": não aparece,
 *       os dados ficam). Os preços de saldo não mudam aqui.
 *     Passo 1 mostra o que muda (nada é gravado); passo 2 aplica aos poucos (pode repetir-se sem estragar).
 */

export interface StockLine {
  code: string;
  desc: string;
  size: string;
  color: string;
  price: number | null;
  section: string;
  group: string | null;
  yellow: boolean;
  returned: boolean;
}

const CODE = /^[A-Z0-9][A-Z0-9-]{0,39}$/;
const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, " ")
    .trim();
const plainCode = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "");

const xmlText = (xml: string) =>
  (xml.match(/<w:t(?: [^>]*)?>[\s\S]*?<\/w:t>/g) ?? [])
    .map((t) => t.replace(/<[^>]+>/g, ""))
    .join("")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/\s+/g, " ")
    .trim();

/**
 * EN: Section title of the Word → piece types allowed (the first is used when the product has none of them), the
 *     bridal collection, and whether the rows are shapewear (store code = model number above the rows).
 * PT: Título de secção do Word → tipos de peça aceites (usa-se o primeiro quando o produto não tem nenhum), a colecção
 *     das noivas, e se as linhas são modeladores (código da loja = número do modelo por cima das linhas).
 */
const SECTIONS: Record<string, { types: string[]; collection?: string; shapewear?: boolean; shoe?: boolean }> = {
  "VESTIDOS LONGOS": { types: ["vestidos-longos"] },
  "VESTIDOS COCKTAIL": { types: ["vestidos-cocktail"] },
  BIJOUTERIA: { types: ["bijuteria"] },
  BIJUTERIA: { types: ["bijuteria"] },
  POCHETTES: { types: ["pochettes", "pochettes-de-noiva"] },
  "FATOS EXECUTIVOS": { types: ["fatos-executivos"] },
  "VESTIDOS EXECUTIVOS": { types: ["vestidos-executivos"] },
  BLUSAS: { types: ["blusas"] },
  CALCAS: { types: ["calcas"] },
  BLAZERS: { types: ["blazers-casacos"] },
  FASCINATORS: { types: ["fascinators"] },
  "SAPATOS DE CERIMONIA": { types: ["sapatos-cerimonia"], shoe: true },
  "SAPATOS EXECUTIVOS": { types: ["sapatos-executivos"], shoe: true },
  "SAPATOS DE NOIVA": { types: ["sapatos-noiva"], shoe: true },
  "MACACOES DE FESTA": { types: ["macaoes-festa"] },
  "MACACOES EXECUTIVOS": { types: ["macaoes-executivos"] },
  "FATOS DE CERIMONIA": { types: ["fatos-cerimonia"] },
  CASAQUINHOS: { types: ["casaquinhos"] },
  CARTEIRAS: { types: ["carteiras"] },
  SAIAS: { types: ["saias"] },
  ECHARPES: { types: ["echarpes"] },
  LENCOS: { types: ["echarpes"] },
  "ETERNA PRIVEE": { types: ["vestidos-de-noiva"], collection: "eterna-privee" },
  "THE WHITE COLLECTION": { types: ["vestidos-de-noiva"], collection: "white-collection" },
  "VEUS NOIVA": { types: ["veus-noiva"] },
  "TIARAS DE NOIVA": { types: ["tiaras-noiva"] },
  "CAPAS DE NOIVA": { types: ["capas-noiva"] },
  "CINTOS DE NOIVA": { types: ["cintos-noiva"] },
  SOUTIENS: { types: ["soutiens"], shapewear: true },
  CALCINHAS: { types: ["calcinhas-modeladoras"], shapewear: true },
  "CALCOES MODELADORES": { types: ["calcoes-modeladores"], shapewear: true },
  "BODYS MODELADORES": { types: ["bodys-modeladores"], shapewear: true },
  "MODELADORES DE BRACOS": { types: ["modeladores-bracos"], shapewear: true },
  "SAIAS MODELADORAS": { types: ["saias-modeladoras"], shapewear: true },
  "MACACOES MODELADORES": { types: ["macaoes-modeladores"], shapewear: true },
};
const sectionOf = (title: string) => SECTIONS[fold(title)];

/**
 * EN: Reads every piece row of the Word, in order, with the section title above its table and the group row above it.
 * PT: Lê todas as linhas de peças do Word, por ordem, com o título de secção por cima da tabela e a linha de grupo.
 */
export function readStockTotal(docx: Buffer): StockLine[] {
  const entry = readZip(docx).find((e) => e.name === "word/document.xml");
  if (!entry) throw new AppError("VALIDATION_ERROR", "Este ficheiro não é um documento Word.", 400);
  const xml = entry.data().toString("utf8");
  const out: StockLine[] = [];
  let section = "";
  // EN: A table that continues the one before has no header row: the last header is kept. PT: Tabela que continua a
  //     anterior não tem cabeçalho: fica o último.
  let header: string[] | null = null;
  // EN: Empty paragraphs are self-closing ("<w:p w14:paraId=… />"): matched alone, so they do not swallow the next table.
  // PT: Parágrafos vazios fecham-se sozinhos: apanhados à parte, para não engolirem a tabela seguinte.
  for (const [block] of xml.matchAll(/<w:tbl>[\s\S]*?<\/w:tbl>|<w:p\b[^>]*\/>|<w:p(?:\s[^>]*)?>[\s\S]*?<\/w:p>/g)) {
    if (block.endsWith("/>")) continue;
    if (!block.startsWith("<w:tbl>")) {
      const t = xmlText(block);
      if (t) section = t.replace(/\s*\(\d+\)\s*$/, "").trim();
      continue;
    }
    // EN: The Saldos list at the end of the Word repeats pieces already counted above. PT: A lista dos Saldos no fim do
    //     Word repete peças que já foram contadas acima.
    if (/^SALDOS\b/i.test(section)) continue;
    let group: string | null = null;
    for (const row of block.match(/<w:tr[ >][\s\S]*?<\/w:tr>/g) ?? []) {
      const cells = (row.match(/<w:tc(?: [^>]*)?>[\s\S]*?<\/w:tc>/g) ?? []).map(xmlText);
      if (cells.some((c) => /^REF\.?$/i.test(c))) {
        header = cells.map((c) => c.toUpperCase().replace(/\.$/, ""));
        continue;
      }
      const filled = cells.filter(Boolean);
      if (filled.length <= 1) {
        if (filled[0]) group = filled[0];
        continue;
      }
      // EN: Without a header of the same width, the usual order: (n.º) · REF · MARCA · [TAM] · [COR] · PREÇO.
      // PT: Sem cabeçalho da mesma largura, a ordem habitual.
      const cols =
        header && header.length === cells.length
          ? header
          : ["", "REF", "MARCA", ...(cells.length >= 6 ? ["TAM", "COR"] : cells.length === 5 ? ["COR"] : []), "PREÇO"];
      const get = (...names: string[]) => cells[cols.findIndex((h) => names.includes(h))] ?? "";
      const code = plainCode(get("REF"));
      if (!CODE.test(code)) continue;
      const price = get("PREÇO").replace(/\D/g, "");
      out.push({
        code,
        desc: get("MARCA", "DESCRIÇÃO").slice(0, 120),
        size: get("TAM").slice(0, 20),
        color: get("COR", "CÔR").slice(0, 60),
        price: price ? Number(price) : null,
        section,
        group,
        yellow: /w:fill="(FFF2CC|FFFF00)"/i.test(row) || /<w:highlight w:val="yellow"/.test(row),
        returned: /w:fill="F4B083"/i.test(row),
      });
      if (out.length > 20_000) return out;
    }
  }
  return out;
}

// ── Plan / Plano ──────────────────────────────────────────────────────

export interface StockCreate {
  key: string;
  code: string;
  name: string;
  section: string;
  type: string | null;
  price: number;
  pieces: number;
  variants: string;
  yellow: boolean;
}
export interface StockUpdate {
  key: string;
  code: string;
  name: string;
  section: string;
  changes: string[];
}
export interface StockDraft {
  key: string;
  code: string;
  name: string;
  type: string | null;
  stock: number;
}
export interface StockPlan {
  lines: number;
  returned: string[];
  unknownSections: string[];
  creates: StockCreate[];
  updates: StockUpdate[];
  drafts: StockDraft[];
  unchanged: number;
}

interface Target {
  key: string;
  code: string;
  productId: string | null;
  lines: StockLine[];
  section: string;
}

const mt = (n: number) => `${n.toLocaleString("pt-PT")} MT`;

/** EN: Most frequent price (ties → the higher). PT: O preço que mais aparece (empate → o maior). */
function priceOf(lines: StockLine[]): number {
  const count = new Map<number, number>();
  for (const l of lines) if (l.price) count.set(l.price, (count.get(l.price) ?? 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]?.[0] ?? 0;
}

async function load() {
  const db = await getDb();
  const [rows, variantRows, cats, storeRows] = await Promise.all([
    db
      .select({ id: products.id, code: products.code, name: products.name, price: products.price, salePrice: products.salePrice, status: products.status, typeId: products.typeId, collectionId: products.collectionId, colors: products.colors, model: products.model })
      .from(products),
    db.select().from(productVariants).orderBy(asc(productVariants.position)),
    db.select({ id: categories.id, slug: categories.slug, kind: categories.kind, name: categories.name }).from(categories),
    db.select({ id: stores.id, code: stores.code }).from(stores).orderBy(asc(stores.position)),
  ]);
  return { rows, variantRows, cats, storeRows };
}
type Loaded = Awaited<ReturnType<typeof load>>;

// EN: Words of the MARCA column that say what the piece is or how it looks, not its model or brand.
// PT: Palavras da coluna MARCA que dizem o que a peça é ou como é, não o modelo nem a marca.
const PIECE_WORDS = new Set(
  "vestido vestidos de da do noiva noivas fato fatos blazer blazers blusa blusas calca calcas macacao macacoes carteira carteiras brinco brincos sapato sapatos sandalia sandalias fascinator fascinators body bodys bodies calcinha calcinhas saia saias casaco casacos casaquinho top colar colares pulseira pulseiras pochette pochettes echarpe echarpes lenco lencos tiara tiaras veu veus cinto cintos capa capas soutien soutiens calcao calcoes modelador modeladora modeladores modeladoras conjunto fio dental cinta".split(" "),
);
const LOOK_WORDS = new Set(
  "dourado dourada prata prateado prateada perola perolas preto preta branco branca azul vermelho vermelha verde castanho castanha rosa bege nude vinho cinza amarelo laranja lilas roxo roxa rectangular retangular folha flor pequena pequeno grande longo longa curto curta mini e com sem cintura alta baixo baixa braco bracos esponja renda alca alcas costas aberto aberta reforco push up invisivel".split(" "),
);

/**
 * EN: Model or brand of a Word row: "VESTIDO ALEXANDRA" → "Alexandra", "vestido mac duggall" → "Mac Duggall",
 *     "BRINCO DOURADO AZUL" → none (only how it looks), "Calcinha modeladora 012903" → none.
 * PT: Modelo ou marca de uma linha do Word: "VESTIDO ALEXANDRA" → "Alexandra"; "BRINCO DOURADO AZUL" → nenhum.
 */
export function modelOf(desc: string): string | null {
  const clean = desc
    .replace(/&amp;/g, "&")
    .replace(/\([^)]*\)/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const words = clean.split(" ");
  let i = 0;
  while (i < words.length && PIECE_WORDS.has(fold(words[i]).toLowerCase())) i++;
  const rest = words.slice(i).filter((w) => w && !/\d/.test(w));
  if (!rest.length || rest.every((w) => LOOK_WORDS.has(fold(w).toLowerCase()) || PIECE_WORDS.has(fold(w).toLowerCase()) || w === "&")) return null;
  return rest
    .map((w) => (w === "&" ? w : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()))
    .join(" ")
    .slice(0, 60);
}

/**
 * EN: Suits written "FATO KASPER (SAIA)": the part goes in the name ("Fato executivo preto com saia"), so the site
 *     and the assistant can tell a suit with a skirt from one with trousers (owner 2026-12-12).
 * PT: Fatos escritos "FATO KASPER (SAIA)": a parte vai para o nome, para distinguir fato com saia de fato com calça.
 */
const PARTS: Record<string, { pt: string; en: string }> = {
  SAIA: { pt: "com saia", en: "with skirt" },
  CALCA: { pt: "com calça", en: "with trousers" },
  CALCAS: { pt: "com calça", en: "with trousers" },
  VESTIDO: { pt: "com vestido", en: "with dress" },
  CALCAO: { pt: "com calção", en: "with shorts" },
  CALCOES: { pt: "com calção", en: "with shorts" },
};
function partOf(lines: StockLine[]) {
  for (const l of lines) {
    const m = l.desc.match(/\(([^)]+)\)/);
    const part = m ? PARTS[fold(m[1])] : undefined;
    if (part) return part;
  }
  return null;
}
const withPart = (name: { pt: string; en: string }, part: { pt: string; en: string } | null) =>
  part && !fold(name.pt).includes(fold(part.pt)) ? { pt: `${name.pt} ${part.pt}`, en: `${name.en} ${part.en}` } : name;

/**
 * EN: What the Word fills in on a product that already exists (owner 2026-12-14):
 *     - the colour, when the product has none and the Word gives one ("8J1J9 … LILÁS" was a "Vestido longo" without colour);
 *     - the name, when it is still only the type or a shorter generic name ("Vestido longo" → "Vestido longo lilás",
 *       "Bijuteria" → "Brinco preto dourado"). A name edited by hand that says more is kept.
 * PT: O que o Word completa num produto que já existe (dona 14-12-2026): a cor, quando o produto não tem nenhuma e o Word
 *     dá uma; o nome, quando ainda é só o tipo ou um nome genérico mais curto. Um nome escrito à mão que diz mais fica.
 */
function fillIn(p: Loaded["rows"][number], t: Target, want: ReturnType<typeof wanted>, typeSlug: string | null, bySize: boolean) {
  const newColor = bySize && p.colors.length === 0 && want.colors.length === 1 ? want.colors[0] : null;
  const part = partOf(t.lines);
  const named = withPart(p.name, part);
  if (!typeSlug) return { newColor, name: named };
  const built = withPart(buildName(typeSlug, t.lines[0].desc, newColor ? [newColor] : p.colors), part);
  const bare = fold(buildName(typeSlug, "", []).pt);
  const generic = fold(named.pt).startsWith(bare) && fold(built.pt) !== fold(named.pt) && built.pt.length > named.pt.length;
  return { newColor, name: generic ? built : named };
}

/** EN: The most frequent model of a product's rows. PT: O modelo mais frequente das linhas do produto. */
function modelOfLines(lines: StockLine[]) {
  const count = new Map<string, number>();
  for (const l of lines) {
    const m = modelOf(l.desc);
    if (m) count.set(m, (count.get(m) ?? 0) + 1);
  }
  return [...count].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

/** EN: Word rows → one target per store product (existing or new). PT: Linhas do Word → um alvo por produto da loja. */
function targetsOf(lines: StockLine[], rows: Loaded["rows"]) {
  const byCode = new Map(rows.map((r) => [plainCode(r.code), r]));
  const inWord = new Set(lines.map((l) => l.code));
  const resolve = (l: StockLine): string => {
    const sec = sectionOf(l.section);
    if (sec?.shapewear && l.group && /\d/.test(l.group)) return plainCode(l.group);
    const c = l.code;
    if (byCode.has(c)) return c;
    const noZeros = c.replace(/^0+/, "");
    if (noZeros !== c && byCode.has(noZeros)) return noZeros;
    if (byCode.has(`0${c}`)) return `0${c}`;
    // EN: "11291B" → "11291" (another way of writing the same piece), unless "11291" is its own row in the Word.
    // PT: "11291B" → "11291" (a mesma peça escrita de outra forma), a não ser que "11291" seja outra linha do Word.
    const base = c.replace(/[A-Z]{1,2}$/, "");
    if (base !== c && base.length >= 3 && byCode.has(base) && !inWord.has(base)) return base;
    return c;
  };
  const targets = new Map<string, Target>();
  for (const l of lines) {
    if (l.returned) continue;
    const code = resolve(l);
    const t = targets.get(code) ?? { key: code, code, productId: byCode.get(code)?.id ?? null, lines: [], section: l.section };
    t.lines.push(l);
    targets.set(code, t);
  }
  return { targets, byCode };
}

/** EN: What the Word says for one product: price, colours, pieces per colour + size. PT: O que o Word diz de um produto. */
function wanted(t: Target) {
  const sec = sectionOf(t.section);
  const shoe = !!sec?.shoe;
  const colors = new Map<string, ProductColor>();
  const pieces = new Map<string, { color: string | null; size: string; n: number }>();
  for (const l of t.lines) {
    const color = l.color.trim() ? toColor(l.color, new Set()) : null;
    if (color && !colors.has(color.key)) colors.set(color.key, color);
    const size = toSize(l.size, shoe);
    const k = `${color?.key ?? ""}|${size}`;
    const cur = pieces.get(k);
    pieces.set(k, { color: color?.key ?? null, size, n: (cur?.n ?? 0) + 1 });
  }
  return { price: priceOf(t.lines), colors: [...colors.values()], pieces: [...pieces.values()], sec };
}

/**
 * EN: Existing variants ↔ Word pieces. A product with one colour is matched by size only (the Word may write the
 *     colour another way); otherwise by colour + size. Returns the new stock of each variant and the variants to add.
 * PT: Variantes actuais ↔ peças do Word. Um produto de uma só cor é comparado só pelo tamanho (o Word pode escrever a
 *     cor de outra forma); senão por cor + tamanho. Dá o stock novo de cada variante e as variantes a acrescentar.
 */
function matchVariants(current: Loaded["variantRows"], productColors: ProductColor[], want: ReturnType<typeof wanted>) {
  const wordColors = new Set(want.pieces.map((p) => p.color));
  const bySize = productColors.length <= 1 && wordColors.size <= 1;
  const stock = new Map<string, number>(current.map((v) => [v.id, 0]));
  const resize = new Map<string, string>();
  const add: { color: string | null; size: string; n: number }[] = [];
  const used = new Set<string>();
  // EN: "18US/50EUR/XL" = "18US/50EUR/XXL" = "18"; "6P" = "6P/36EUR/S"; "M" = "8US/40EUR/M" (the Word writes only the
  //     letter). PT: O mesmo tamanho escrito de outra forma (o Word às vezes só tem a letra).
  const head = (s: string) => s.toUpperCase().split("/")[0].replace(/US$/, "");
  const exact = (v: Loaded["variantRows"][number], size: string) => v.size.toUpperCase() === size.toUpperCase();
  const sameSize = (v: Loaded["variantRows"][number], size: string) => {
    const a = v.size.toUpperCase();
    const b = size.toUpperCase();
    return a === b || head(a) === head(b) || (!b.includes("/") && a.split("/").pop() === b);
  };
  const sameColor = (v: Loaded["variantRows"][number], color: string | null) => bySize || !v.color || !color || v.color === color;
  // EN: 1) same size and colour; 2) same size, the colour written another way; 3) a "Único" variant gets the Word's
  //     size. Only then a new variant. PT: 1) mesmo tamanho e cor; 2) mesmo tamanho, cor escrita de outra forma;
  //     3) uma variante "Único" passa ao tamanho do Word. Só depois uma variante nova.
  const passes: ((v: Loaded["variantRows"][number], p: (typeof want.pieces)[number]) => boolean)[] = [
    (v, p) => exact(v, p.size) && sameColor(v, p.color),
    (v, p) => sameSize(v, p.size) && sameColor(v, p.color),
    (v, p) => exact(v, p.size),
    (v, p) => sameSize(v, p.size),
    (v) => v.size === "Único",
  ];
  let rest = want.pieces;
  for (const [i, pass] of passes.entries()) {
    const left: typeof rest = [];
    for (const p of rest) {
      const v = current.find((x) => !used.has(x.id) && pass(x, p));
      if (!v) {
        left.push(p);
        continue;
      }
      used.add(v.id);
      stock.set(v.id, p.n);
      if (i === passes.length - 1) resize.set(v.id, p.size);
    }
    rest = left;
  }
  for (const p of rest) add.push(bySize && current[0] ? { ...p, color: current[0].color } : p);
  return { stock, add, resize, bySize };
}

/**
 * EN: Codes of the products the Word has (for `npm run transfer:export -- --word`: only these go online).
 * PT: Códigos dos produtos que estão no Word (para `npm run transfer:export -- --word`: só estes vão para o site online).
 */
export async function wordProductCodes(lines: StockLine[]): Promise<string[]> {
  const data = await load();
  const { targets } = targetsOf(lines.filter((l) => !l.returned), data.rows);
  return data.rows.filter((r) => targets.has(plainCode(r.code))).map((r) => r.code);
}

export async function planStockSync(lines: StockLine[]): Promise<StockPlan> {
  const data = await load();
  return buildPlan(lines, data).plan;
}

function buildPlan(lines: StockLine[], data: Loaded) {
  const { rows, variantRows, cats } = data;
  const { targets, byCode } = targetsOf(lines, rows);
  const catById = new Map(cats.map((c) => [c.id, c]));
  const catBySlug = new Map(cats.map((c) => [`${c.kind}:${c.slug}`, c]));
  const variantsOf = new Map<string, Loaded["variantRows"]>();
  for (const v of variantRows) variantsOf.set(v.productId, [...(variantsOf.get(v.productId) ?? []), v]);

  const plan: StockPlan = { lines: lines.length, returned: [], unknownSections: [], creates: [], updates: [], drafts: [], unchanged: 0 };
  plan.returned = [...new Set(lines.filter((l) => l.returned).map((l) => l.code))];
  plan.unknownSections = [...new Set(lines.filter((l) => !sectionOf(l.section)).map((l) => l.section || "(sem título)"))];

  for (const t of targets.values()) {
    const want = wanted(t);
    const type = want.sec ? catBySlug.get(`type:${want.sec.types[0]}`) : undefined;
    const p = t.productId ? byCode.get(t.code) : undefined;
    if (!p) {
      const name = withPart(buildName(type?.slug ?? null, t.lines[0].desc, want.colors), partOf(t.lines));
      plan.creates.push({
        key: t.key,
        code: t.code,
        name: name.pt,
        section: t.section,
        type: type?.name.pt ?? null,
        price: want.price,
        pieces: t.lines.length,
        variants: want.pieces.map((x) => `${x.size}${x.color ? ` ${want.colors.find((c) => c.key === x.color)?.name.pt ?? ""}` : ""} ×${x.n}`).join(", "),
        yellow: t.lines.every((l) => l.yellow),
      });
      continue;
    }
    const changes: string[] = [];
    if (want.price && p.price !== want.price) changes.push(`Preço ${mt(p.price)} → ${mt(want.price)}${p.salePrice && p.salePrice >= want.price ? " (o saldo deixa de valer)" : ""}`);
    if (want.price && p.status !== "published" && p.status !== "scheduled") changes.push("Publicar (está no Word)");
    const current = variantsOf.get(p.id) ?? [];
    const before = current.reduce((n, v) => n + v.stock, 0);
    const m = matchVariants(current, p.colors, want);
    const after = [...m.stock.values()].reduce((n, v) => n + v, 0) + m.add.reduce((n, a) => n + a.n, 0);
    const moved = current.filter((v) => (m.stock.get(v.id) ?? 0) !== v.stock || m.resize.has(v.id));
    if (before !== after || moved.length || m.add.length) {
      const detail = [
        ...moved.map((v) => `${v.size}${m.resize.has(v.id) ? ` passa a ${m.resize.get(v.id)}` : ""} ${v.stock}→${m.stock.get(v.id) ?? 0}`),
        ...m.add.map((a) => `${a.size} novo ×${a.n}`),
      ].slice(0, 6);
      changes.push(`Quantidade ${before} → ${after}${detail.length ? ` (${detail.join(", ")})` : ""}`);
    }
    if (want.sec && type) {
      const currentType = p.typeId ? catById.get(p.typeId) : undefined;
      if (!currentType || !want.sec.types.includes(currentType.slug)) changes.push(`Tipo ${currentType?.name.pt ?? "—"} → ${type.name.pt}`);
      const coll = want.sec.collection ? catBySlug.get(`collection:${want.sec.collection}`) : undefined;
      if (coll && p.collectionId !== coll.id) changes.push(`Colecção ${p.collectionId ? (catById.get(p.collectionId)?.name.pt ?? "—") : "—"} → ${coll.name.pt}`);
    }
    const model = modelOfLines(t.lines);
    if (model && p.model !== model) changes.push(`Modelo/marca ${p.model ?? "—"} → ${model}`);
    const fill = fillIn(p, t, want, type?.slug ?? null, m.bySize);
    if (fill.newColor) changes.push(`Cor — → ${fill.newColor.name.pt}`);
    if (fill.name.pt !== p.name.pt) changes.push(`Nome ${p.name.pt} → ${fill.name.pt}`);
    if (changes.length) plan.updates.push({ key: t.key, code: t.code, name: p.name.pt, section: t.section, changes });
    else plan.unchanged++;
  }

  for (const r of rows) {
    if (targets.has(plainCode(r.code)) || (r.status !== "published" && r.status !== "scheduled")) continue;
    const stock = (variantsOf.get(r.id) ?? []).reduce((n, v) => n + v.stock, 0);
    plan.drafts.push({ key: `draft:${r.code}`, code: r.code, name: r.name.pt, type: r.typeId ? (catById.get(r.typeId)?.name.pt ?? null) : null, stock });
  }
  const byCodeSort = <T extends { code: string }>(a: T, b: T) => a.code.localeCompare(b.code);
  plan.creates.sort(byCodeSort);
  plan.updates.sort(byCodeSort);
  plan.drafts.sort(byCodeSort);
  return { plan, targets, byCode, catById, catBySlug, variantsOf };
}

// ── Apply / Aplicar ───────────────────────────────────────────────────

export const applySchema = z.object({ keys: z.array(z.string().min(1).max(60)).min(1).max(200) });

/** EN: The rows come back from the page (read once from the Word). PT: As linhas voltam da página (lidas uma vez do Word). */
export const linesSchema = z
  .array(
    z.object({
      code: z.string().regex(CODE),
      desc: z.string().max(120),
      size: z.string().max(20),
      color: z.string().max(60),
      price: z.number().int().min(0).max(10_000_000).nullable(),
      section: z.string().max(120),
      group: z.string().max(120).nullable(),
      yellow: z.boolean(),
      returned: z.boolean(),
    }),
  )
  .min(1)
  .max(20_000);

const slugOf = (code: string) => code.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/**
 * EN: Applies the plan for the given keys only (the page sends them in batches). The plan is computed again here, so
 *     a repeated batch changes nothing. Needs "publish" rights (it publishes and unpublishes products).
 * PT: Aplica o plano só às chaves dadas (a página envia-as aos poucos). O plano é calculado outra vez aqui, por isso um
 *     lote repetido não muda nada. Precisa do direito de publicar (publica e despublica produtos).
 */
export async function applyStockSync(staff: StaffContext, lines: StockLine[], input: z.infer<typeof applySchema>) {
  if (accessOf(staff, "products.publish") !== "T") throw new AppError("FORBIDDEN", "NO_ACCESS", 403);
  const { keys } = applySchema.parse(input);
  const data = await load();
  const { plan, targets, byCode, catById, catBySlug, variantsOf } = buildPlan(lines, data);
  const wantKeys = new Set(keys);
  const db = await getDb();
  const skus = new Set(data.variantRows.map((v) => v.sku));
  const skuOf = (code: string, color: string | null, size: string, store: string) => {
    const base = `${code}-${color ?? "U"}-${size}-${store}`.toUpperCase().replace(/[^A-Z0-9-]/g, "");
    let sku = base;
    for (let i = 2; skus.has(sku); i++) sku = `${base}-${i}`;
    skus.add(sku);
    return sku;
  };
  // EN: Store of new pieces = where most products of that type are. PT: Loja das peças novas = a da maioria desse tipo.
  const storeOfType = new Map<string, string>();
  {
    const typeOf = new Map(data.rows.map((r) => [r.id, r.typeId]));
    const count = new Map<string, Map<string, number>>();
    for (const v of data.variantRows) {
      const t = typeOf.get(v.productId);
      if (!t || !v.storeId) continue;
      const m = count.get(t) ?? new Map<string, number>();
      m.set(v.storeId, (m.get(v.storeId) ?? 0) + 1);
      count.set(t, m);
    }
    for (const [t, m] of count) storeOfType.set(t, [...m].sort((a, b) => b[1] - a[1])[0][0]);
  }
  const fallbackStore = data.storeRows[0]?.id ?? null;
  const storeCode = new Map(data.storeRows.map((s) => [s.id, s.code]));
  const done = { created: 0, updated: 0, drafted: 0 };

  for (const c of plan.creates.filter((x) => wantKeys.has(x.key))) {
    const t = targets.get(c.key)!;
    const want = wanted(t);
    const type = want.sec ? catBySlug.get(`type:${want.sec.types[0]}`) : undefined;
    const coll = want.sec?.collection ? catBySlug.get(`collection:${want.sec.collection}`) : undefined;
    const storeId = (type && storeOfType.get(type.id)) || fallbackStore;
    const name = withPart(buildName(type?.slug ?? null, t.lines[0].desc, want.colors), partOf(t.lines));
    const single = want.colors.length === 1 ? want.colors[0].key : null;
    await db.transaction(async (tx) => {
      const [p] = await tx
        .insert(products)
        .values({
          code: t.code,
          slug: slugOf(t.code),
          name,
          description: { pt: "", en: "" },
          price: want.price,
          colors: want.colors,
          typeId: type?.id ?? null,
          collectionId: coll?.id ?? null,
          status: want.price > 0 && type ? "published" : "draft",
          model: modelOfLines(t.lines),
          sourceId: `stock:${t.code}`,
        })
        .onConflictDoNothing()
        .returning({ id: products.id });
      if (!p) return;
      const catIds = [type?.id, coll?.id].filter((x): x is string => !!x);
      if (catIds.length) await tx.insert(productCategories).values(catIds.map((categoryId) => ({ productId: p.id, categoryId }))).onConflictDoNothing();
      if (want.pieces.length) {
        await tx.insert(productVariants).values(
          want.pieces.map((x, position) => ({
            productId: p.id,
            sku: skuOf(t.code, x.color ?? single, x.size, (storeId && storeCode.get(storeId)) || "00"),
            color: x.color ?? single,
            size: x.size,
            storeId,
            stock: x.n,
            position,
          })),
        );
      }
      done.created++;
    });
  }

  for (const u of plan.updates.filter((x) => wantKeys.has(x.key))) {
    const t = targets.get(u.key)!;
    const p = byCode.get(t.code)!;
    const want = wanted(t);
    const current = variantsOf.get(p.id) ?? [];
    const m = matchVariants(current, p.colors, want);
    const type = want.sec ? catBySlug.get(`type:${want.sec.types[0]}`) : undefined;
    const currentType = p.typeId ? catById.get(p.typeId) : undefined;
    const newType = want.sec && type && (!currentType || !want.sec.types.includes(currentType.slug)) ? type : null;
    const coll = want.sec?.collection ? catBySlug.get(`collection:${want.sec.collection}`) : undefined;
    const newColl = coll && p.collectionId !== coll.id ? coll : null;
    const colors = [...p.colors];
    if (!m.bySize) for (const c of want.colors) if (!colors.some((x) => x.key === c.key)) colors.push(c);
    const storeId = current[0]?.storeId ?? (type && storeOfType.get(type.id)) ?? fallbackStore;
    await db.transaction(async (tx) => {
      const set: Partial<typeof products.$inferInsert> = {};
      if (want.price && p.price !== want.price) {
        set.price = want.price;
        if (p.salePrice && p.salePrice >= want.price) set.salePrice = null;
      }
      if (want.price && p.status !== "published" && p.status !== "scheduled") set.status = "published";
      if (newType) set.typeId = newType.id;
      if (newColl) set.collectionId = newColl.id;
      if (colors.length !== p.colors.length) set.colors = colors;
      const model = modelOfLines(t.lines);
      if (model && p.model !== model) set.model = model;
      const fill = fillIn(p, t, want, type?.slug ?? null, m.bySize);
      if (fill.newColor) set.colors = [fill.newColor];
      if (fill.name.pt !== p.name.pt) set.name = fill.name;
      if (Object.keys(set).length) await tx.update(products).set(set).where(eq(products.id, p.id));
      if (newType) {
        if (currentType) await tx.delete(productCategories).where(and(eq(productCategories.productId, p.id), eq(productCategories.categoryId, currentType.id)));
        await tx.insert(productCategories).values({ productId: p.id, categoryId: newType.id }).onConflictDoNothing();
      }
      if (newColl) await tx.insert(productCategories).values({ productId: p.id, categoryId: newColl.id }).onConflictDoNothing();
      for (const v of current) {
        const n = m.stock.get(v.id) ?? 0;
        const size = m.resize.get(v.id);
        const color = fill.newColor && !v.color ? fill.newColor.key : undefined;
        if (n !== v.stock || size || color) await tx.update(productVariants).set({ stock: n, ...(size ? { size } : {}), ...(color ? { color } : {}) }).where(eq(productVariants.id, v.id));
      }
      if (m.add.length) {
        await tx.insert(productVariants).values(
          m.add.map((a, i) => ({
            productId: p.id,
            sku: skuOf(p.code, a.color ?? fill.newColor?.key ?? null, a.size, (storeId && storeCode.get(storeId)) || "00"),
            color: a.color ?? fill.newColor?.key ?? null,
            size: a.size,
            storeId,
            stock: a.n,
            position: current.length + i,
          })),
        );
      }
    });
    done.updated++;
  }

  const draftCodes = plan.drafts.filter((x) => wantKeys.has(x.key)).map((x) => x.code);
  if (draftCodes.length) {
    await db.update(products).set({ status: "draft" }).where(inArray(products.code, draftCodes));
    done.drafted = draftCodes.length;
  }
  return done;
}

export async function auditStockSync(staff: StaffContext, summary: string) {
  await audit({ actor: { type: "staff", id: staff.id, name: staff.name, role: staff.roleName }, action: "Sincronização com o Stock Total", detail: summary.slice(0, 300) });
}
