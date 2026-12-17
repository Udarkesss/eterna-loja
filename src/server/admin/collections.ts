import "server-only";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { toMaputo } from "@/lib/time";
import type { CategoryDetails, CollectionPart, Localized } from "@/types";
import { audit } from "../audit";
import { getDb } from "../db";
import { categories, productCategories, productImages, products, productVariants } from "../db/schema";
import { AppError } from "../errors";
import type { StaffContext } from "../staff/access";
import { readXlsx, readZip } from "../xlsx";
import { savePublicUpload } from "../uploads";
import { collectionPieceIds, fixedProductIds, putInStore, sendToWarehouse } from "./warehouse";

/**
 * EN: "Gestão · Colecções" of design V3: seasonal collections (one active at a time), special editions (inside a
 *     collection) and the archive of old collections (covers only, never on the site). Activating a collection replaces
 *     the previous one in the menu, the hero button, the home "Colecção" section and the "entrada" message; the previous
 *     one goes to the archive with its pieces kept. Price campaigns live in src/server/admin/campaigns.ts.
 * PT: Colecções do V3: colecções sazonais (uma activa de cada vez), edições especiais (dentro de uma colecção) e o
 *     arquivo das colecções antigas (só capas, nunca no site). Activar uma colecção substitui a anterior no menu, no
 *     botão do hero, na secção "Colecção" e na mensagem da entrada; a anterior passa ao arquivo com as peças guardadas.
 */

type Row = typeof categories.$inferSelect;
const actor = (s: StaffContext) => ({ type: "staff" as const, id: s.id, name: s.name, role: s.roleName });
const MONTHS_PT = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const MONTHS_EN = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const SHORT = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

/** EN: Seasonal and special-edition collections (not the bridal ones). PT: Sazonais e edições especiais (não as de noivas). */
export const isSeasonalTree = (r: Row, rows: Row[]) => r.kind === "collection" && (!r.parentId || rows.find((x) => x.id === r.parentId)?.kind === "collection");
export const statusOf = (r: Row): "draft" | "active" | "archived" =>
  r.details?.active ? "active" : r.details?.history || r.details?.status === "archived" ? "archived" : "draft";

export function plannedDates(d: CategoryDetails | null) {
  if (!d?.startsOn || !d?.endsOn) return "[datas]";
  const [, m1, d1] = d.startsOn.split("-").map(Number);
  const [, m2, d2] = d.endsOn.split("-").map(Number);
  return m1 === m2 ? `${d1} – ${d2} ${SHORT[m2 - 1]}` : `${d1} ${SHORT[m1 - 1]} – ${d2} ${SHORT[m2 - 1]}`;
}

export async function listCollectionsAdmin() {
  const db = await getDb();
  const rows = await db.select().from(categories).orderBy(asc(categories.position));
  const lines = rows.filter((r) => r.slug === "roupa-de-festa" || r.slug === "roupa-executiva");
  const accessories = rows.find((r) => r.slug === "acessorios");
  const typeLine = new Map<string, string>();
  for (const t of rows.filter((r) => r.kind === "type")) {
    const line = lines.find((l) => l.id === t.parentId);
    const parent = rows.find((r) => r.id === t.parentId);
    if (line) typeLine.set(t.id, line.slug);
    else if (accessories && parent?.parentId === accessories.id) typeLine.set(t.id, "acessorios");
  }
  const seasonal = rows.filter((r) => isSeasonalTree(r, rows));
  const ids = seasonal.map((r) => r.id);
  const linked = ids.length
    ? await db
        .select({ categoryId: productCategories.categoryId, typeId: products.typeId, status: products.status, productId: products.id })
        .from(productCategories)
        .innerJoin(products, eq(products.id, productCategories.productId))
        .where(inArray(productCategories.categoryId, ids))
    : [];
  const main = ids.length ? await db.select({ id: products.id, collectionId: products.collectionId, typeId: products.typeId }).from(products).where(inArray(products.collectionId, ids)) : [];
  const piecesOf = (id: string) => {
    const set = new Map<string, string | null>();
    for (const l of linked) if (l.categoryId === id) set.set(l.productId, l.typeId);
    for (const m of main) if (m.collectionId === id) set.set(m.id, m.typeId);
    const festa = [...set.values()].filter((t) => t && typeLine.get(t) === "roupa-de-festa").length;
    const exec = [...set.values()].filter((t) => t && typeLine.get(t) === "roupa-executiva").length;
    const acc = [...set.values()].filter((t) => t && typeLine.get(t) === "acessorios").length;
    return { total: set.size, festa, exec, acc };
  };
  const list = seasonal.map((r) => {
    const d = r.details ?? {};
    const parent = r.parentId ? rows.find((x) => x.id === r.parentId) : null;
    const n = piecesOf(r.id);
    return {
      id: r.id,
      slug: r.slug,
      name: r.name.pt,
      label: d.number ? `Colecção ${d.number} · ${r.name.pt}` : r.name.pt,
      kind: d.history ? "Colecção sazonal" : d.collectionType === "special" || parent ? "Edição especial" : d.collectionType === "festive" ? "Natal & Réveillon" : d.collectionType === "sale" ? "Saldos" : "Colecção sazonal",
      inside: parent ? parent.name.pt : null,
      year: d.year ?? (d.startsOn ? Number(d.startsOn.slice(0, 4)) : null),
      dates: plannedDates(d),
      startsOn: d.startsOn ?? null,
      endsOn: d.endsOn ?? null,
      pieces: d.history ? "só capas" : r.parentId ? `${n.total} / —` : d.collectionType === "festive" ? (d.parts ?? []).map((p) => p.ids.length).join(" / ") || "0 / 0" : d.collectionType === "sale" ? `${n.festa} / ${n.exec} / ${n.acc}` : `${n.festa} / ${n.exec}`,
      piecesTotal: n.total,
      status: statusOf(r),
      history: !!d.history,
      imageUrl: r.imageUrl,
    };
  });
  return { list: list.filter((x) => !x.history), history: list.filter((x) => x.history) };
}

export async function getCollectionForEdit(id: string) {
  const db = await getDb();
  const rows = await db.select().from(categories).orderBy(asc(categories.position));
  const row = rows.find((r) => r.id === id);
  if (!row || !isSeasonalTree(row, rows)) throw new AppError("NOT_FOUND", "Colecção não encontrada.", 404);
  const ids = [row.id];
  const linked = await db.select({ productId: productCategories.productId }).from(productCategories).where(inArray(productCategories.categoryId, ids));
  const mains = await db.select({ id: products.id }).from(products).where(eq(products.collectionId, row.id));
  const pieceIds = [...new Set([...linked.map((l) => l.productId), ...mains.map((m) => m.id)])];
  // EN: Every collection active now (several when the one-at-a-time rule was switched off). PT: Todas as activas agora.
  const actives = rows.filter((r) => isSeasonalTree(r, rows) && r.details?.active && !r.parentId && r.id !== row.id);
  const special = rows.filter((r) => r.parentId === row.id && r.kind === "collection");
  return { row, pieceIds, activeName: actives.length ? actives.map((r) => r.name.pt).join(" e a ") : null, special: special.map((s) => ({ id: s.id, name: s.name.pt, dates: plannedDates(s.details), imageUrl: s.imageUrl })), parents: rows.filter((r) => r.kind === "collection" && !r.parentId && isSeasonalTree(r, rows) && r.id !== row.id && !r.details?.history).map((r) => ({ id: r.id, name: r.name.pt })) };
}

/** EN: Pieces for the collection editor (by line and type). PT: Peças para o editor da colecção (por linha e tipo). */
export async function collectionPieces(pieceIds: string[]) {
  const db = await getDb();
  const rows = await db.select().from(categories);
  const all = await db.select({ id: products.id, code: products.code, typeId: products.typeId, status: products.status, price: products.price }).from(products).where(inArray(products.status, ["published", "draft", "scheduled"]));
  const variants = await db.select({ productId: productVariants.productId, stock: productVariants.stock }).from(productVariants);
  const images = await db.select({ productId: productImages.productId, url: productImages.url }).from(productImages).orderBy(asc(productImages.position));
  const imageOf = new Map<string, string>();
  for (const i of images) if (!imageOf.has(i.productId)) imageOf.set(i.productId, i.url);
  const stock = new Map<string, number>();
  for (const v of variants) stock.set(v.productId, (stock.get(v.productId) ?? 0) + v.stock);
  // EN: Accessory types sit under Acessórios de Festa / Executivos: both count as the line "acessorios".
  // PT: Os tipos de acessório estão em Acessórios de Festa / Executivos: os dois contam como a linha «acessorios».
  const lineOf = (typeId: string | null) => {
    const t = rows.find((r) => r.id === typeId);
    const p = t?.parentId ? rows.find((r) => r.id === t.parentId) : null;
    const top = p?.parentId ? rows.find((r) => r.id === p.parentId) : null;
    return top?.slug === "acessorios" ? "acessorios" : (p?.slug ?? null);
  };
  return all.map((p) => ({
    id: p.id,
    code: p.code,
    typeId: p.typeId,
    type: rows.find((r) => r.id === p.typeId)?.name.pt ?? "—",
    line: lineOf(p.typeId),
    status: p.status === "draft" ? "Armazém" : (stock.get(p.id) ?? 0) === 0 ? "Sem stock" : "Publicada",
    price: p.price,
    inCollection: pieceIds.includes(p.id),
    image: imageOf.get(p.id) ?? null,
  }));
}

export type CollectionType = "seasonal" | "special" | "festive" | "sale";
const LINES = ["roupa-de-festa", "roupa-executiva"];
/** EN: Saldos also has accessories on sale (owner 2026-12-17). PT: Os Saldos também têm acessórios em saldo. */
const SALE_LINES = [...LINES, "acessorios"];

/** EN: The two parts of Natal & Réveillon, as first shown. PT: As duas partes de Natal & Réveillon, como aparecem ao início. */
export const FESTIVE_PARTS: CollectionPart[] = [
  {
    key: "natal",
    name: { pt: "Natal", en: "Christmas" },
    text: { pt: "Veludo, vermelho e dourado para a noite de 24, à mesa com quem mais importa.", en: "Velvet, red and gold for the night of the 24th, at the table with those who matter most." },
    imageUrl: null,
    ids: [],
  },
  {
    key: "reveillon",
    name: { pt: "Réveillon", en: "New Year's Eve" },
    text: { pt: "Brilho, lantejoulas e champanhe para entrar no ano novo à meia-noite.", en: "Sparkle, sequins and champagne to step into the new year at midnight." },
    imageUrl: null,
    ids: [],
  },
];

export interface CollectionInput {
  id?: string;
  collectionType: CollectionType;
  parts?: { key: string; name: string; text: string; imageUrl: string | null; ids: string[] }[];
  salePercent?: number;
  saleItems?: Record<string, number>;
  lineCovers?: Record<string, string>;
  parentId: string | null;
  name: string;
  number: string;
  year: number;
  startsOn: string | null;
  endsOn: string | null;
  description: string;
  message: string;
  buttonText: string;
  buttonLink: string;
  imageUrl: string | null;
  history: boolean;
}

const slugify = (v: string) =>
  v
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

function seasonText(startsOn: string | null, endsOn: string | null): Localized | undefined {
  if (!startsOn || !endsOn) return undefined;
  const m1 = Number(startsOn.slice(5, 7)) - 1;
  const m2 = Number(endsOn.slice(5, 7)) - 1;
  const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
  return { pt: `${cap(MONTHS_PT[m1])} a ${MONTHS_PT[m2]} · na Loja 2 e no site`, en: `${MONTHS_EN[m1]} to ${MONTHS_EN[m2]} · at Store 2 and online` };
}

export async function saveCollection(staff: StaffContext, input: CollectionInput): Promise<string> {
  const db = await getDb();
  const name = input.name.trim();
  if (name.length < 2) throw new AppError("VALIDATION_ERROR", "Escreva o nome da colecção.", 400);
  const existing = input.id ? (await db.select().from(categories).where(eq(categories.id, input.id)))[0] : null;
  if (input.id && !existing) throw new AppError("NOT_FOUND", "Colecção não encontrada.", 404);
  const keep = existing?.details ?? {};
  const details: CategoryDetails = {
    ...keep,
    collectionType: input.collectionType,
    number: input.number || undefined,
    year: input.year || undefined,
    startsOn: input.startsOn || undefined,
    endsOn: input.endsOn || undefined,
    history: input.history || undefined,
    // EN: Natal & Réveillon and Saldos have no "Colecção II" line (the home page shows its own). PT: Sem «Colecção II».
    edition: input.collectionType === "festive" || input.collectionType === "sale" ? undefined : input.number ? { pt: `Colecção ${input.number} · ${input.year}`, en: `Collection ${input.number} · ${input.year}` } : keep.edition,
    season: seasonText(input.startsOn, input.endsOn) ?? keep.season,
    // EN: Saldos keeps Festa / Executiva; Natal & Réveillon shows its two parts instead. PT: Saldos mantém Festa / Executiva.
    lines: input.collectionType === "festive" ? [] : input.collectionType === "sale" ? SALE_LINES : keep.lines?.length ? keep.lines : input.collectionType === "seasonal" ? LINES : undefined,
    parts:
      input.collectionType === "festive"
        ? (input.parts?.length ? input.parts : FESTIVE_PARTS.map((p) => ({ ...p, name: p.name.pt, text: p.text.pt }))).map((p) => {
            const old = keep.parts?.find((o) => o.key === p.key) ?? FESTIVE_PARTS.find((o) => o.key === p.key);
            const loc = (pt: string, prev?: Localized): Localized => ({ pt, en: prev && prev.pt === pt ? prev.en : pt });
            return { key: p.key, name: loc(p.name, old?.name), text: loc(p.text, old?.text), imageUrl: p.imageUrl, ids: [...new Set(p.ids)] };
          })
        : undefined,
    salePercent: input.collectionType === "sale" ? (input.salePercent ?? keep.salePercent ?? 40) : undefined,
    saleItems: input.collectionType === "sale" ? (input.saleItems ?? keep.saleItems ?? {}) : undefined,
    lineCovers: input.collectionType === "sale" ? Object.fromEntries(Object.entries(input.lineCovers ?? keep.lineCovers ?? {}).filter(([k, v]) => SALE_LINES.includes(k) && v)) : undefined,
    message: input.message ? { pt: input.message, en: keep.message?.en ?? input.message } : undefined,
    buttonText: input.buttonText ? { pt: input.buttonText, en: keep.buttonText?.en ?? input.buttonText } : undefined,
    buttonLink: input.buttonLink || "auto",
    status: keep.active ? "active" : (keep.status ?? (input.history ? "archived" : "draft")),
  };
  const values = {
    name: { pt: name, en: existing?.name.en && existing.name.pt === name ? existing.name.en : name },
    description: input.description ? { pt: input.description, en: existing?.description?.en ?? input.description } : null,
    imageUrl: input.imageUrl,
    parentId: input.collectionType === "special" ? input.parentId : null,
    details,
    updatedAt: new Date(),
  };
  let id = input.id;
  if (existing) {
    await db.update(categories).set(values).where(eq(categories.id, existing.id));
  } else {
    let slug = slugify(`${name}${input.history && input.year ? `-${input.year}` : ""}`);
    const [taken] = await db.select({ id: categories.id }).from(categories).where(eq(categories.slug, slug));
    if (taken) slug = `${slug}-${input.year || Date.now().toString(36)}`;
    const [row] = await db.insert(categories).values({ slug, kind: "collection", ...values }).returning({ id: categories.id });
    id = row.id;
  }
  await audit({ actor: actor(staff), action: existing ? "Colecção alterada" : "Colecção criada", detail: name });
  return id!;
}

/** EN: Pieces in and out of a collection. PT: Peças a entrar e a sair de uma colecção. */
export async function setCollectionPieces(staff: StaffContext, id: string, add: string[], remove: string[]) {
  const db = await getDb();
  const [col] = await db.select().from(categories).where(eq(categories.id, id));
  if (!col || col.kind !== "collection") throw new AppError("NOT_FOUND", "Colecção não encontrada.", 404);
  for (const productId of add) {
    await db.insert(productCategories).values({ productId, categoryId: id }).onConflictDoNothing();
    await db.update(products).set({ collectionId: id }).where(and(eq(products.id, productId), isNull(products.collectionId)));
  }
  if (remove.length) {
    await db.delete(productCategories).where(and(eq(productCategories.categoryId, id), inArray(productCategories.productId, remove)));
    for (const productId of remove) {
      const [p] = await db.select({ collectionId: products.collectionId }).from(products).where(eq(products.id, productId));
      if (p?.collectionId === id) await db.update(products).set({ collectionId: null }).where(eq(products.id, productId));
    }
  }
  await audit({ actor: actor(staff), action: "Peças da colecção alteradas", detail: `${col.name.pt} · +${add.length} −${remove.length}` });
}

/**
 * EN: Piece picker of the collection editor (same groups as "Nova campanha"): every piece of a group and its
 *     sub-groups, in the shop or in the warehouse.
 * PT: Escolha de peças do editor (os mesmos grupos de «Nova campanha»): todas as peças de um grupo, na loja ou no armazém.
 */
export async function groupPieceIds(categoryId: string): Promise<string[]> {
  const db = await getDb();
  const rows = await db.select({ id: categories.id, parentId: categories.parentId }).from(categories);
  const ids = [categoryId];
  for (let i = 0; i < ids.length; i++) for (const r of rows) if (r.parentId === ids[i]) ids.push(r.id);
  const linked = await db.select({ id: productCategories.productId }).from(productCategories).where(inArray(productCategories.categoryId, ids));
  const typed = await db.select({ id: products.id }).from(products).where(inArray(products.typeId, ids));
  const inCol = await db.select({ id: products.id }).from(products).where(inArray(products.collectionId, ids));
  return [...new Set([...linked, ...typed, ...inCol].map((x) => x.id))];
}

/** EN: "Importar Excel": 1st column = code, optional 2nd = % (Saldos). PT: 1.ª coluna = código, 2.ª opcional = %. */
export function codesFromExcel(file: Buffer): { code: string; percent: number | null }[] {
  return readXlsx(file)
    .slice(1)
    .map((r) => ({ code: (r[0] ?? "").trim().toUpperCase(), percent: r[1] ? Math.round(Number(String(r[1]).replace(",", ".").replace(/[^\d.]/g, "")) * (/^0?\.\d+$/.test(String(r[1]).trim()) ? 100 : 1)) || null : null }))
    .filter((r) => r.code);
}

/** EN: How many pieces are available if activated. PT: Quantas peças ficam disponíveis ao activar. */
export async function activationCheck(id: string) {
  const db = await getDb();
  const linked = await db.select({ productId: productCategories.productId }).from(productCategories).where(eq(productCategories.categoryId, id));
  const mains = await db.select({ id: products.id }).from(products).where(eq(products.collectionId, id));
  const pieceIds = [...new Set([...linked.map((l) => l.productId), ...mains.map((m) => m.id)])];
  if (!pieceIds.length) return { total: 0, available: 0 };
  const rows = await db.select({ id: products.id, status: products.status }).from(products).where(inArray(products.id, pieceIds));
  const variants = await db.select({ productId: productVariants.productId, stock: productVariants.stock }).from(productVariants).where(inArray(productVariants.productId, pieceIds));
  const available = rows.filter((r) => r.status === "published" && variants.some((v) => v.productId === r.id && v.stock > 0)).length;
  return { total: rows.length, available };
}

/**
 * EN: "Activar colecção": the previous seasonal collection goes to the archive (its pieces stay linked); special editions
 *     are activated on their own and do not replace the seasonal one.
 * PT: "Activar colecção": a sazonal anterior passa ao arquivo (as peças ficam ligadas); as edições especiais activam-se
 *     sozinhas e não substituem a sazonal.
 */
/**
 * EN: What happens to the shop on a collection change (owner 2026-11-23): "all" = every piece leaves the shop for the
 *     warehouse, "previous" = only the old collection's pieces, "this" = only this collection's (when deactivating),
 *     "keep" = nothing moves. Fixed pieces never leave; `publishNew` puts the new collection's warehouse pieces in the shop.
 * PT: O que acontece à loja ao mudar de colecção (dona 23-11-2026): "all" = todas as peças saem para o armazém,
 *     "previous" = só as da colecção anterior, "this" = só as desta (ao desactivar), "keep" = nada se mexe. As fixas
 *     nunca saem; `publishNew` põe na loja as peças da colecção nova que estão no armazém.
 */
export interface ShopChange {
  send: "all" | "previous" | "this" | "keep";
  publishNew?: boolean;
  /** EN: Deactivate the collection active now (default yes; owner 2026-12-13). PT: Desactivar a activa (por omissão sim). */
  exclusive?: boolean;
}

export async function setCollectionStatus(staff: StaffContext, id: string, status: "active" | "archived" | "draft", shop: ShopChange = { send: "keep" }) {
  const db = await getDb();
  const rows = await db.select().from(categories);
  const row = rows.find((r) => r.id === id);
  if (!row || !isSeasonalTree(row, rows)) throw new AppError("NOT_FOUND", "Colecção não encontrada.", 404);
  const special = !!row.parentId || row.details?.collectionType === "special";
  let replaced: string | null = null;
  const replacedIds: string[] = [];
  if (status === "active" && !special && shop.exclusive !== false) {
    for (const other of rows.filter((r) => r.id !== id && isSeasonalTree(r, rows) && !r.parentId && r.details?.active)) {
      await db
        .update(categories)
        .set({ details: { ...(other.details ?? {}), active: false, status: "archived" }, updatedAt: new Date() })
        .where(eq(categories.id, other.id));
      replaced = other.name.pt;
      replacedIds.push(other.id);
    }
  }
  await db
    .update(categories)
    .set({ details: { ...(row.details ?? {}), active: status === "active", status, activatedAt: status === "active" ? new Date().toISOString() : row.details?.activatedAt }, updatedAt: new Date() })
    .where(eq(categories.id, id));

  // EN: The shop follows the collection change. PT: A loja acompanha a mudança de colecção.
  let sent = 0;
  let published = 0;
  if (shop.send !== "keep" || shop.publishNew) {
    const own = await collectionPieceIds(db, id);
    const keep = await fixedProductIds(db);
    if (status === "active") for (const p of own) keep.add(p);
    if (shop.send === "all" && status === "active") sent = await sendToWarehouse(db, "all", keep);
    else if (shop.send === "previous" && status === "active") {
      const old = (await Promise.all(replacedIds.map((r) => collectionPieceIds(db, r)))).flat();
      sent = await sendToWarehouse(db, old, keep);
    } else if (shop.send === "this" && status !== "active") sent = await sendToWarehouse(db, own, await fixedProductIds(db));
    if (shop.publishNew && status === "active") published = await putInStore(db, own);
  }
  await audit({
    actor: actor(staff),
    action: status === "active" ? "Colecção activada" : status === "archived" ? "Colecção arquivada" : "Colecção passada a rascunho",
    detail: `${row.name.pt}${replaced ? ` · substitui ${replaced}` : ""}${sent ? ` · ${sent} peças para o armazém` : ""}${published ? ` · ${published} peças na loja` : ""}`,
  });
  return { sent, published };
}

/** EN: "Importar Excel + capas" of old collections. PT: Importar colecções antigas (Excel + ZIP de capas). */
export async function importHistory(staff: StaffContext, excel: Buffer, zip: Buffer | null) {
  const rows = readXlsx(excel);
  const head = (rows[0] ?? []).map((h) =>
    h
      .toLowerCase()
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, ""),
  );
  const col = (n: string) => head.findIndex((h) => h.startsWith(n));
  const [cName, cNum, cYear, cStart, cEnd] = [col("nome"), col("numero"), col("ano"), col("inicio"), col("fim")];
  if (cName < 0) throw new AppError("VALIDATION_ERROR", "O Excel precisa da coluna Nome (e Número, Ano, Início, Fim).", 400);
  const covers = new Map<string, Buffer>();
  if (zip) for (const e of readZip(zip)) if (/\.(jpe?g|png|webp)$/i.test(e.name)) covers.set(e.name.split("/").pop()!.replace(/\.[^.]+$/, "").toLowerCase(), e.data());
  const toDate = (v: string) => {
    if (/^\d{4}-\d{2}-\d{2}/.test(v)) return v.slice(0, 10);
    if (/^\d+(\.\d+)?$/.test(v)) return toMaputo(new Date(Math.round((Number(v) - 25569) * 86_400_000))).date; // Excel serial
    const m = v.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    return m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : null;
  };
  let created = 0;
  for (const r of rows.slice(1)) {
    const name = (r[cName] ?? "").trim();
    if (!name) continue;
    const key = name.toLowerCase();
    const cover = covers.get(key) ?? covers.get(slugify(name));
    let imageUrl: string | null = null;
    if (cover) imageUrl = await savePublicUpload(new File([new Uint8Array(cover)], `${slugify(name)}.jpg`, { type: "image/jpeg" }), "content");
    await saveCollection(staff, {
      collectionType: "seasonal",
      parentId: null,
      name,
      number: cNum >= 0 ? (r[cNum] ?? "").trim() : "",
      year: cYear >= 0 ? Number(r[cYear]) || 0 : 0,
      startsOn: cStart >= 0 ? toDate((r[cStart] ?? "").trim()) : null,
      endsOn: cEnd >= 0 ? toDate((r[cEnd] ?? "").trim()) : null,
      description: "",
      message: "",
      buttonText: "",
      buttonLink: "auto",
      imageUrl,
      history: true,
    });
    created++;
  }
  return created;
}
