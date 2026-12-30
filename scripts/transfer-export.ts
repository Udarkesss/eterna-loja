/**
 * EN: Packs this computer's site (catalogue, photos, content, settings and the imported customers) into one file for
 *     the online site: Gestão → Definições → "Trazer os dados do computador" (owner 2026-11-25: "passa tudo para
 *     online"). Test data stays here: orders, reservations, fittings, test campaigns, staff, demo customers, payment
 *     settings and counters. Run with the local server stopped (the local database allows one program at a time):
 *       npm run transfer:export
 *     Only the pieces of the owner's Word "Stock Total" (owner 2026-12-14: "os produtos têm de ser os do Word"):
 *       npm run transfer:export -- --word "D:\\…\\Stock Total.docx"
 *     Only the edited ones (the yellow rows of the Word are still to be edited; owner 2026-12-29):
 *       npm run transfer:export -- --word "D:\\…\\Stock Total.docx" --editadas
 *     A Saldos collection planned for later goes scheduled, so its prices never start with the import.
 *     File format: first line = header length in bytes; then the header (JSON); then the photos one after the other.
 * PT: Junta o site deste computador (catálogo, fotos, conteúdo, definições e clientes importadas) num ficheiro para o
 *     site online: Gestão → Definições → "Trazer os dados do computador". Os dados de teste ficam cá: encomendas,
 *     reservas, provas, campanhas de teste, equipa, clientes de demonstração, pagamentos e contadores. Correr com o
 *     servidor local parado. Com `--word "<Stock Total.docx>"` só vão as peças que estão no Word;
 *     com `--editadas`, só as que já têm fotografia editada (sem as linhas amarelas). Uns Saldos com data futura vão
 *     agendados: os preços nunca começam com a importação.
 */
import { createWriteStream } from "node:fs";
import { createRequire } from "node:module";
import { mkdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { loadEnvConfig } from "@next/env";

loadEnvConfig(process.cwd());

// EN: Runs outside Next: the "server-only" guard has nothing to guard here (and the Word reader needs plain React).
// PT: Corre fora do Next: a protecção "server-only" não tem nada a proteger aqui (e o leitor do Word precisa do React normal).
const require = createRequire(import.meta.url);
require.cache[require.resolve("server-only")] = { exports: {} } as NodeJS.Module;

// EN: Settings that belong to this computer, payments, the covers of past collections (uploaded online), or the Google / Facebook keys (set in the online back-office;
//     secrets never travel in the file).
// PT: Definições deste computador, dos pagamentos, as capas das colecções antigas (carregadas online) ou as chaves do Google / Facebook (definem-se na gestão online; os
//     segredos nunca viajam no ficheiro).
const SKIP_SETTINGS = /^(data\.version|.*\.sequence(\..*)?|payments\..*|auth\.social|site\.pastCovers)$/;

type Details = Record<string, unknown> & { parts?: { ids?: string[] }[]; saleItems?: Record<string, number>; confirmed?: Record<string, number>; listing?: { featured?: string[] } };

/** EN: Product ids inside category details → product codes. PT: Ids das peças nos detalhes da categoria → códigos. */
function piecesByCode(details: unknown, codeOf: Map<string, string>) {
  if (!details) return details;
  const d = { ...(details as Details) };
  const codes = (ids: string[] = []) => ids.map((id) => codeOf.get(id)).filter((x): x is string => !!x);
  if (d.parts) d.parts = d.parts.map((p) => ({ ...p, ids: codes(p.ids) }));
  if (d.saleItems) d.saleItems = Object.fromEntries(Object.entries(d.saleItems).flatMap(([id, n]) => (codeOf.get(id) ? [[codeOf.get(id)!, n]] : [])));
  if (d.confirmed) d.confirmed = Object.fromEntries(Object.entries(d.confirmed).flatMap(([id, n]) => (codeOf.get(id) ? [[codeOf.get(id)!, n]] : [])));
  const today = new Date(Date.now() + 2 * 3600_000).toISOString().slice(0, 10); // EN: Maputo. PT: Maputo.
  if (d.collectionType === "sale" && d.active && typeof d.startsOn === "string" && d.startsOn > today) {
    d.active = false;
    d.scheduled = true;
    d.status = "draft";
  }
  if (d.listing?.featured) d.listing = { ...d.listing, featured: codes(d.listing.featured) };
  return d;
}

async function main() {
  if (process.env.DATABASE_URL) throw new Error("DATABASE_URL is set: this script only reads the local database.");
  const { getDb } = await import("../src/server/db");
  const s = await import("../src/server/db/schema");
  const { PUBLIC_DIR } = await import("../src/server/uploads");
  const { eq, and, ne } = await import("drizzle-orm");
  const db = await getDb();

  const cats = await db.select().from(s.categories);
  const slugOf = new Map(cats.map((c) => [c.id, c.slug]));
  const storeRows = await db.select().from(s.stores);
  const storeCode = new Map(storeRows.map((r) => [r.id, r.code]));
  // EN: --word <docx>: only the products of the Word "Stock Total". PT: --word <docx>: só os produtos do Word.
  const wordAt = process.argv.indexOf("--word");
  let onlyCodes: Set<string> | null = null;
  if (wordAt > 0) {
    const docx = process.argv[wordAt + 1];
    if (!docx) throw new Error("--word needs the path of the Word file / --word precisa do caminho do Word");
    const { readStockTotal, wordProductCodes } = await import("../src/server/import/stock");
    const lines = readStockTotal(await readFile(docx));
    onlyCodes = new Set(await wordProductCodes(process.argv.includes("--editadas") ? lines.filter((l) => !l.yellow) : lines));
    if (!onlyCodes.size) throw new Error("No product of this Word exists here / Nenhum produto deste Word existe cá");
  }
  const prods = (await db.select().from(s.products)).filter((p) => p.status !== "archived" && (!onlyCodes || onlyCodes.has(p.code)));
  const codeOf = new Map(prods.map((p) => [p.id, p.code]));
  const [variants, images, links] = await Promise.all([db.select().from(s.productVariants), db.select().from(s.productImages), db.select().from(s.productCategories)]);

  const files = new Map<string, { path: string; type: string; offset: number; size: number }>();
  const want = (url: string) => {
    if (url.startsWith("/uploads/products/") && !files.has(url)) files.set(url, { path: url, type: url.endsWith(".jpg") ? "image/jpeg" : url.endsWith(".png") ? "image/png" : "image/webp", offset: 0, size: 0 });
    return url;
  };

  const header = {
    version: 1,
    createdAt: new Date().toISOString(),
    onlyWord: !!onlyCodes,
    // EN: Pieces named inside a category (Natal / Réveillon parts, Saldos %, featured order) travel by code: ids differ
    //     online (pieceCodes tells the site to turn them back into its own ids).
    // PT: As peças nomeadas dentro de uma categoria (partes Natal / Réveillon, % dos Saldos, ordem em destaque) vão pelo
    //     código: os ids são outros online (pieceCodes diz ao site para as voltar a ligar às suas peças).
    categories: cats.map((c) => ({ slug: c.slug, kind: c.kind, parent: c.parentId ? slugOf.get(c.parentId) ?? null : null, name: c.name, singular: c.singular, description: c.description, imageUrl: c.imageUrl, details: piecesByCode(c.details, codeOf), pieceCodes: true, position: c.position })),
    stores: storeRows.map((r) => ({ code: r.code, name: r.name, location: r.location, phone: r.phone, hours: r.hours, lat: r.lat, lng: r.lng, position: r.position })),
    products: prods.map((p) => ({
      code: p.code,
      slug: p.slug,
      name: p.name,
      description: p.description,
      composition: p.composition,
      price: p.price,
      salePrice: p.salePrice,
      colors: p.colors,
      type: p.typeId ? slugOf.get(p.typeId) ?? null : null,
      collection: p.collectionId ? slugOf.get(p.collectionId) ?? null : null,
      status: p.status,
      publishAt: p.publishAt,
      isNew: p.isNew,
      fitting: p.fitting,
      seoTitle: p.seoTitle,
      model: p.model,
      sourceId: p.sourceId,
      createdAt: p.createdAt,
      categories: links.filter((l) => l.productId === p.id).map((l) => slugOf.get(l.categoryId)).filter((x): x is string => !!x),
      variants: variants.filter((v) => v.productId === p.id).map((v) => ({ sku: v.sku, color: v.color, size: v.size, store: v.storeId ? storeCode.get(v.storeId) ?? null : null, stock: v.stock, position: v.position })),
      images: images.filter((i) => i.productId === p.id).map((i) => ({ url: want(i.url), color: i.color, alt: i.alt, position: i.position, sourceUrl: i.sourceUrl })),
    })),
    sections: (await db.select().from(s.contentSections)).map((r) => ({ page: r.page, key: r.key, position: r.position, visible: r.visible, data: r.data, publishedAt: r.publishedAt })),
    tiles: (await db.select().from(s.occasionTiles)).map((t) => ({ name: t.name, phrase: t.phrase, imageUrl: t.imageUrl, category: t.categoryId ? slugOf.get(t.categoryId) ?? null : null, size: t.size, position: t.position })),
    settings: (await db.select().from(s.settings))
      .filter((r) => !SKIP_SETTINGS.test(r.key))
      .map((r) => {
        // EN: Fixed single pieces travel by code (ids differ online). PT: As peças fixas soltas vão pelo código.
        if (r.key !== "store.fixed") return { key: r.key, value: r.value };
        const v = r.value as { categories?: string[]; products?: string[] };
        return { key: r.key, value: { categories: v.categories ?? [], productCodes: (v.products ?? []).map((id) => codeOf.get(id)).filter(Boolean) } };
      }),
    customers: await (async () => {
      const rows = await db.select().from(s.customers).where(and(eq(s.customers.origin, "import"), eq(s.customers.isDemo, false)));
      const points = await db.select().from(s.loyaltyEntries).where(ne(s.loyaltyEntries.kind, "adjust"));
      return rows.map((c) => ({
        phone: c.phone,
        email: c.email,
        name: c.name,
        locale: c.locale,
        levelOverride: c.levelOverride,
        levelOverrideYear: c.levelOverrideYear,
        levelReason: c.levelReason,
        loyalty: points.filter((e) => e.customerId === c.id && e.kind === "import").map((e) => ({ year: e.year, kind: e.kind, points: e.points, reason: e.reason, actorName: e.actorName })),
      }));
    })(),
    files: [] as { path: string; type: string; offset: number; size: number }[],
  };

  // EN: Photo offsets inside the file. PT: Posição de cada foto dentro do ficheiro.
  let offset = 0;
  for (const f of files.values()) {
    const full = path.join(PUBLIC_DIR, f.path.replace(/^\/uploads\//, ""));
    const size = (await stat(full).catch(() => null))?.size;
    if (!size) {
      console.warn("missing / em falta:", f.path);
      continue;
    }
    header.files.push({ ...f, offset, size });
    offset += size;
  }

  const outDir = path.join(process.cwd(), ".data", "transfer");
  await mkdir(outDir, { recursive: true });
  const out = path.join(outDir, "eterna-site.dados");
  const json = Buffer.from(JSON.stringify(header), "utf8");
  const stream = createWriteStream(out);
  const write = (b: Buffer | string) => new Promise<void>((ok, fail) => stream.write(b, (e) => (e ? fail(e) : ok())));
  await write(`${json.length}\n`);
  await write(json);
  for (const f of header.files) await write(await readFile(path.join(PUBLIC_DIR, f.path.replace(/^\/uploads\//, ""))));
  await new Promise<void>((ok) => stream.end(ok));

  console.log(`✓ ${out}${onlyCodes ? " (só as peças do Word / Word pieces only)" : ""}`);
  console.log(
    `  ${header.categories.length} categorias · ${header.products.length} peças · ${header.files.length} fotos (${(offset / 1024 / 1024).toFixed(0)} MB) · ${header.sections.length} secções · ${header.tiles.length} ocasiões · ${header.settings.length} definições · ${header.customers.length} clientes · dados ${(json.length / 1024).toFixed(0)} KB`,
  );
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
