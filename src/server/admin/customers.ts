import "server-only";
import { and, asc, desc, eq, inArray, isNull, max, or, sql } from "drizzle-orm";
import { LOYALTY_LEVELS, type LoyaltyLevel } from "@/data/help";
import { levelFor } from "@/lib/loyalty";
import { formatMsisdn, normalizeMsisdn } from "@/lib/payments/msisdn";
import { audit } from "../audit";
import { getDb } from "../db";
import { chatConversations, customers, fittings, loyaltyEntries, orders, reservations, stores } from "../db/schema";
import { AppError } from "../errors";
import { currentYear, levelInYear, loyaltyLevels, loyaltySettings, loyaltyYears, type YearPoints } from "../loyalty";
import { sendMessage } from "../messaging";
import type { StaffContext } from "../staff/access";
import { readXlsx, writeXlsx } from "../xlsx";

/**
 * EN: "Gestão · Clientes" of design V3: the loyalty programme (Rubi, Safira, Pérola, Diamante). Level of this year
 *     (editable, with a reason), points of this year (online · store), origin, last purchase; the customer's card with
 *     the yearly history, "Registar compra na loja", "Ajustar pontos"; the yearly review on 1 January; and the import of
 *     the old store's customers (Excel). Every change goes to the audit log.
 * PT: Clientes do V3: nível deste ano (editável, com motivo), pontos deste ano (online · loja), origem, última compra;
 *     a ficha com o histórico por ano, "Registar compra na loja", "Ajustar pontos"; a revisão anual a 1 de janeiro; e a
 *     importação das clientes da loja antiga (Excel). Cada alteração fica no registo de auditoria.
 */

export interface ClientRow {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  since: Date;
  origin: "site" | "import" | "order";
  hasAccount: boolean; // EN: can sign in to the site. PT: entra no site.
  phoneVerified: boolean; // EN: signs in with this number (code). PT: entra com este número (código).
  level: LoyaltyLevel; // EN: this year. PT: deste ano.
  levelSetByHand: boolean;
  levelReason: string | null;
  year: YearPoints;
  nextLevel: LoyaltyLevel; // EN: next year's level with today's points. PT: nível do próximo ano com os pontos de hoje.
  lastPurchase: Date | null;
  isDemo: boolean;
}

const emptyYear = (): YearPoints => ({ onlineSpent: 0, storeSpent: 0, online: 0, store: 0, other: 0, points: 0 });
const fold = (v: string) =>
  v
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s/g, "");

/** EN: Every customer with this year's level and points. PT: Todas as clientes com o nível e os pontos deste ano. */
export async function listClients(filter: { q?: string; level?: string } = {}): Promise<ClientRow[]> {
  await syncGuestClients();
  const db = await getDb();
  const rows = await db.select().from(customers).orderBy(asc(customers.name));
  const ids = rows.map((r) => r.id);
  const [years, lastOrders, lastStore] = await Promise.all([
    loyaltyYears(ids),
    ids.length
      ? db
          .select({ id: orders.customerId, at: max(orders.createdAt) })
          .from(orders)
          .where(and(inArray(orders.customerId, ids), eq(orders.paymentStatus, "paid"), eq(orders.kind, "purchase")))
          .groupBy(orders.customerId)
      : [],
    ids.length
      ? db
          .select({ id: loyaltyEntries.customerId, at: max(loyaltyEntries.createdAt) })
          .from(loyaltyEntries)
          .where(and(inArray(loyaltyEntries.customerId, ids), eq(loyaltyEntries.kind, "store")))
          .groupBy(loyaltyEntries.customerId)
      : [],
  ]);
  const year = currentYear();
  const levels = await loyaltyLevels();
  const latest = new Map<string, Date>();
  for (const r of [...lastOrders, ...lastStore]) {
    if (!r.id || !r.at) continue;
    const at = new Date(r.at);
    if (!latest.has(r.id) || latest.get(r.id)! < at) latest.set(r.id, at);
  }
  return filterClients(
    rows
    .map((c): ClientRow => {
      const y = years.get(c.id)?.get(year) ?? emptyYear();
      return {
        id: c.id,
        name: c.name,
        phone: c.phone,
        email: c.email,
        since: c.createdAt,
        origin: c.origin,
        hasAccount: !!c.passwordHash,
        phoneVerified: !!c.passwordHash && !!c.phoneVerifiedAt,
        level: levelInYear(c, years.get(c.id), year, levels),
        levelSetByHand: c.levelOverrideYear === year && !!c.levelOverride,
        levelReason: c.levelOverrideYear === year ? c.levelReason : null,
        year: y,
        nextLevel: levelFor(y.points, levels),
        lastPurchase: latest.get(c.id) ?? null,
        isDemo: c.isDemo,
      };
    })
      .sort((a, b) => (b.lastPurchase?.getTime() ?? 0) - (a.lastPurchase?.getTime() ?? 0) || a.name.localeCompare(b.name, "pt")),
    filter,
  );
}

/** EN: Search (name, phone, e-mail) and level filter of the list. PT: Pesquisa (nome, telefone, e-mail) e filtro de nível. */
export function filterClients(list: ClientRow[], filter: { q?: string; level?: string }): ClientRow[] {
  const q = fold(filter.q ?? "");
  return list
    .filter((c) => !q || fold([c.name, c.phone ?? "", c.phone ? formatMsisdn(c.phone) : "", c.email ?? ""].join("")).includes(q))
    .filter((c) => !filter.level || c.level.key === filter.level);
}

/** EN: "Origem" column: "32 online · 14 loja", or imported. PT: Coluna "Origem". */
export function originText(c: ClientRow): string {
  if (c.origin === "import") return "Importada da loja antiga";
  if (c.origin === "order" && !c.hasAccount && !c.year.online && !c.year.store) return "Sem conta no site";
  const parts = [c.year.online ? `${c.year.online} online` : null, c.year.store ? `${c.year.store} loja` : null].filter(Boolean);
  return parts.join(" · ") || "Sem compras este ano";
}

/** EN: The card's yearly history (newest first). PT: Histórico por ano da ficha (mais recente primeiro). */
export async function clientHistory(c: ClientRow) {
  const years = (await loyaltyYears([c.id])).get(c.id);
  const db = await getDb();
  const [row] = await db.select().from(customers).where(eq(customers.id, c.id));
  const now = currentYear();
  const first = Math.min(Number(c.since.toISOString().slice(0, 4)), ...[...(years?.keys() ?? [])]);
  const out: { year: number; points: number; next: LoyaltyLevel; current: boolean }[] = [];
  for (let y = now; y >= first && out.length < 6; y--) {
    out.push({ year: y, points: years?.get(y)?.points ?? 0, next: levelInYear(row, years, y + 1), current: y === now });
  }
  return out;
}

/** EN: Forecast of the review on 1 January. PT: Previsão da revisão a 1 de janeiro. */
export function reviewForecast(list: ClientRow[]) {
  const rank = (l: LoyaltyLevel) => LOYALTY_LEVELS.findIndex((x) => x.key === l.key);
  const up = list.filter((c) => rank(c.nextLevel) > rank(c.level));
  const down = list.filter((c) => rank(c.nextLevel) < rank(c.level));
  return { up, keep: list.length - up.length - down.length, down };
}

const staffActor = (staff: StaffContext) => ({ type: "staff" as const, id: staff.id, name: staff.name, role: staff.roleName });
async function clientOrThrow(id: string) {
  const db = await getDb();
  const [c] = await db.select().from(customers).where(eq(customers.id, id));
  if (!c) throw new AppError("NOT_FOUND", "Cliente não encontrada.", 404);
  return c;
}

/** EN: "Registar compra na loja": 1 000 MT = 1 point. PT: 1 000 MT = 1 ponto. */
export async function registerStorePurchase(staff: StaffContext, id: string, amount: number, storeCode: string) {
  const c = await clientOrThrow(id);
  const db = await getDb();
  const [store] = await db.select().from(stores).where(eq(stores.code, storeCode));
  if (!store) throw new AppError("VALIDATION_ERROR", "Loja desconhecida.", 400);
  const points = Math.floor(amount / Math.max(1, (await loyaltySettings()).mtPerPoint));
  await db.insert(loyaltyEntries).values({ customerId: id, year: currentYear(), kind: "store", points, amount, storeId: store.id, actorName: staff.name });
  await audit({ actor: staffActor(staff), action: "Compra na loja associada", detail: `${c.name} · ${amount} MT · ${store.name} · +${points} pontos` });
  return points;
}

/** EN: "Avisar quem sobe": a WhatsApp to each customer going up on 1 January. PT: WhatsApp a cada cliente que sobe. */
export async function notifyLevelUps(staff: StaffContext) {
  const { up } = reviewForecast(await listClients());
  const next = currentYear() + 1;
  let sent = 0;
  for (const c of up) {
    if (!c.phone) continue;
    const first = c.name.replace(/\[[^\]]*\]\s*/g, "").split(" ")[0];
    await sendMessage(
      "whatsapp",
      `+258${c.phone}`,
      `Olá ${first}! Com as suas compras de ${next - 1}, a partir de 1 de janeiro de ${next} passa a ${c.nextLevel.name.pt}: ${c.nextLevel.pct}% de desconto em todas as compras e reservas. Obrigada por escolher a Eterna.`,
    );
    sent++;
  }
  await audit({ actor: staffActor(staff), action: "Clientes avisadas da subida de nível", detail: `${sent} mensagens por WhatsApp` });
  return sent;
}

// ── Cards of people without an account / Fichas de quem não tem conta ──────

/**
 * EN: Orders, reservations and fittings made without an account get a card from their contact (name and phone; never
 *     the e-mail, so it does not block an e-mail sign-up), so the team can find the person in Clientes and her purchases
 *     count for her level. A card without an account is joined by phone; a number that already signs in to the site is
 *     left alone (the order is shown on that card by its phone, never added to that account). Runs when Clientes or a
 *     card opens, so it also covers everything made before this existed.
 * PT: Encomendas, reservas e provas feitas sem conta ganham uma ficha a partir do contacto (nome e telefone; nunca o
 *     e-mail, para não bloquear o registo com e-mail), para a equipa encontrar a pessoa em Clientes e as compras
 *     contarem para o nível. Junta-se pelo telefone a uma ficha sem conta; um número que já entra no site fica como está
 *     (a encomenda aparece nessa ficha pelo telefone, sem entrar na conta). Corre ao abrir Clientes ou uma ficha.
 */
export async function syncGuestClients() {
  const db = await getDb();
  const owned = (phone: ReturnType<typeof sql>) => sql`not exists (select 1 from customers c where c.phone = ${phone} and c.password_hash is not null)`;
  const oPhone = sql`${orders.contact}->>'phone'`;
  const rPhone = sql`${reservations.contact}->>'phone'`;
  const nine = (phone: ReturnType<typeof sql>) => sql`${phone} ~ '^[0-9]{9}$'`;
  const [o, r, f] = await Promise.all([
    db
      .select({ id: orders.id, phone: sql<string>`${oPhone}`, name: sql<string>`${orders.contact}->>'name'`, isDemo: orders.isDemo, at: orders.createdAt })
      .from(orders)
      .where(and(isNull(orders.customerId), nine(oPhone), owned(oPhone))),
    db
      .select({ id: reservations.id, phone: sql<string>`${rPhone}`, name: sql<string>`${reservations.contact}->>'name'`, isDemo: sql<boolean>`false`, at: reservations.createdAt })
      .from(reservations)
      .where(and(isNull(reservations.customerId), nine(rPhone), owned(rPhone))),
    db
      .select({ id: fittings.id, phone: fittings.phone, name: fittings.clientName, isDemo: sql<boolean>`false`, at: fittings.createdAt })
      .from(fittings)
      .where(and(isNull(fittings.customerId), nine(sql`${fittings.phone}`), owned(sql`${fittings.phone}`))),
  ]);
  if (!o.length && !r.length && !f.length) return;
  const byPhone = new Map<string, { name: string; isDemo: boolean; at: Date }>();
  for (const x of [...o, ...r, ...f]) {
    const prev = byPhone.get(x.phone);
    if (!prev || prev.at < x.at) byPhone.set(x.phone, { name: x.name?.trim() || "Cliente sem nome", isDemo: (prev?.isDemo ?? true) && x.isDemo, at: x.at });
    else if (!x.isDemo) prev.isDemo = false;
  }
  const phones = [...byPhone.keys()];
  const existing = await db.select({ id: customers.id, phone: customers.phone }).from(customers).where(inArray(customers.phone, phones));
  const ids = new Map(existing.map((c) => [c.phone!, c.id]));
  const fresh = phones.filter((p) => !ids.has(p));
  if (fresh.length) {
    const made = await db
      .insert(customers)
      .values(fresh.map((p) => ({ name: byPhone.get(p)!.name, phone: p, origin: "order" as const, isDemo: byPhone.get(p)!.isDemo })))
      .onConflictDoNothing()
      .returning({ id: customers.id, phone: customers.phone });
    for (const m of made) ids.set(m.phone!, m.id);
  }
  for (const x of o) if (ids.has(x.phone)) await db.update(orders).set({ customerId: ids.get(x.phone)! }).where(eq(orders.id, x.id));
  for (const x of r) if (ids.has(x.phone)) await db.update(reservations).set({ customerId: ids.get(x.phone)! }).where(eq(reservations.id, x.id));
  for (const x of f) if (ids.has(x.phone)) await db.update(fittings).set({ customerId: ids.get(x.phone)! }).where(eq(fittings.id, x.id));
}

/**
 * EN: Card id for each name shown in the back office (orders, reservations, fittings, conversations): the linked card,
 *     else the card with that phone. Keys are "customerId|phone" as given.
 * PT: Id da ficha para cada nome mostrado na gestão: a ficha ligada, senão a ficha com esse telefone.
 */
export async function clientIdsFor(rows: { customerId?: string | null; phone?: string | null }[]): Promise<(string | null)[]> {
  const phones = [...new Set(rows.filter((r) => !r.customerId && r.phone).map((r) => normalizeMsisdn(r.phone!) ?? r.phone!))];
  const db = await getDb();
  const found = phones.length ? await db.select({ id: customers.id, phone: customers.phone }).from(customers).where(inArray(customers.phone, phones)) : [];
  const byPhone = new Map(found.map((c) => [c.phone!, c.id]));
  return rows.map((r) => r.customerId ?? (r.phone ? (byPhone.get(normalizeMsisdn(r.phone) ?? r.phone) ?? null) : null));
}

export interface ClientActivity {
  orders: { id: string; number: string; total: number; status: string; paid: boolean; at: Date }[];
  reservations: { id: string; number: string; name: string; status: string; at: Date }[];
  fittings: { id: string; code: string; status: (typeof fittings.$inferSelect)["status"]; at: Date }[];
  conversations: { id: string; at: Date; needsTeam: boolean }[];
}

/**
 * EN: The card's latest activity, by link or by phone (a number that signs in elsewhere still shows its guest orders).
 * PT: A actividade mais recente da ficha, pela ligação ou pelo telefone.
 */
export async function clientActivity(c: { id: string; phone: string | null }): Promise<ClientActivity> {
  const db = await getDb();
  const oWhere = c.phone ? or(eq(orders.customerId, c.id), sql`${orders.contact}->>'phone' = ${c.phone}`) : eq(orders.customerId, c.id);
  const rWhere = c.phone ? or(eq(reservations.customerId, c.id), sql`${reservations.contact}->>'phone' = ${c.phone}`) : eq(reservations.customerId, c.id);
  const fWhere = c.phone ? or(eq(fittings.customerId, c.id), eq(fittings.phone, c.phone)) : eq(fittings.customerId, c.id);
  const cWhere = c.phone ? or(eq(chatConversations.customerId, c.id), sql`${chatConversations.phone} like ${`%${c.phone}`}`) : eq(chatConversations.customerId, c.id);
  const [o, r, f, ch] = await Promise.all([
    db
      .select({ id: orders.id, number: orders.number, total: orders.total, status: orders.fulfillmentStatus, pay: orders.paymentStatus, at: orders.createdAt })
      .from(orders)
      .where(and(oWhere, eq(orders.kind, "purchase")))
      .orderBy(desc(orders.createdAt))
      .limit(6),
    db.select({ id: reservations.id, number: reservations.number, name: reservations.name, status: reservations.status, at: reservations.createdAt }).from(reservations).where(rWhere).orderBy(desc(reservations.createdAt)).limit(4),
    db.select({ id: fittings.id, code: fittings.code, status: fittings.status, at: fittings.startsAt }).from(fittings).where(fWhere).orderBy(desc(fittings.startsAt)).limit(4),
    db
      .select({ id: chatConversations.id, at: chatConversations.lastMessageAt, needsTeam: chatConversations.needsTeam })
      .from(chatConversations)
      .where(cWhere)
      .orderBy(desc(chatConversations.lastMessageAt))
      .limit(3),
  ]);
  return {
    orders: o.map((x) => ({ id: x.id, number: x.number, total: x.total, status: x.status, paid: x.pay === "paid", at: x.at })),
    reservations: r,
    fittings: f,
    conversations: ch,
  };
}

// ── Excel ───────────────────────────────────────────────────────────────

const TEMPLATE_HEAD = ["Nome", "Telefone", "E-mail", "Nível", "Pontos do ano"];

/** EN: "Modelo Excel" with the level pick list. PT: "Modelo Excel" com a lista de níveis. */
export function clientsTemplate(): Buffer {
  return writeXlsx("Clientes", [TEMPLATE_HEAD], {
    lists: { 3: LOYALTY_LEVELS.map((l) => l.name.pt) },
    widths: [28, 16, 28, 14, 14],
  });
}

/** EN: "Exportar CSV" as Excel-friendly CSV. PT: "Exportar CSV". */
export function clientsCsv(list: ClientRow[]): string {
  const esc = (v: string | number | null) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const y = currentYear();
  return [
    ["Nome", "Telefone", "E-mail", `Nível ${y}`, `Pontos ${y}`, "Pontos online", "Pontos loja", "Outros pontos", "Origem", "Última compra", "Cliente desde"].map(esc).join(";"),
    ...list.map((c) =>
      [
        c.name,
        c.phone ? `+258${c.phone}` : "",
        c.email,
        c.level.name.pt,
        c.year.points,
        c.year.online,
        c.year.store,
        c.year.other,
        c.origin === "import" ? "Loja antiga" : "Site",
        c.lastPurchase?.toISOString().slice(0, 10) ?? "",
        c.since.toISOString().slice(0, 10),
      ]
        .map(esc)
        .join(";"),
    ),
  ].join("\r\n");
}

export interface ImportResult {
  created: number;
  updated: number;
  skipped: { row: number; reason: string }[];
}

/**
 * EN: "Importar clientes": Excel with name, phone, e-mail, level and points of the year. A repeated phone (or e-mail)
 *     joins the same card; importing again replaces the imported points of the year, it never adds them twice.
 * PT: "Importar clientes": Excel com nome, telefone, e-mail, nível e pontos do ano. Telefone (ou e-mail) repetido junta-se
 *     à mesma ficha; importar de novo substitui os pontos importados do ano, nunca os soma duas vezes.
 */
export async function importClients(staff: StaffContext, file: Buffer): Promise<ImportResult> {
  let rows: string[][];
  try {
    rows = readXlsx(file);
  } catch {
    throw new AppError("VALIDATION_ERROR", "O ficheiro não é um Excel (.xlsx) válido.", 400);
  }
  const head = (rows[0] ?? []).map(fold);
  const col = (...names: string[]) => head.findIndex((h) => names.some((n) => h.startsWith(fold(n))));
  const cName = col("nome");
  const cPhone = col("telefone", "telemovel", "whatsapp");
  const cEmail = col("e-mail", "email");
  const cLevel = col("nivel");
  const cPoints = col("pontos");
  if (cName < 0 || (cPhone < 0 && cEmail < 0)) throw new AppError("VALIDATION_ERROR", "O Excel precisa das colunas Nome e Telefone (ou E-mail). Use o modelo.", 400);

  const db = await getDb();
  const year = currentYear();
  const result: ImportResult = { created: 0, updated: 0, skipped: [] };
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i] ?? [];
    const name = (r[cName] ?? "").trim();
    const rawPhone = cPhone >= 0 ? (r[cPhone] ?? "").trim() : "";
    const phone = rawPhone ? normalizeMsisdn(rawPhone) : null;
    const email = cEmail >= 0 ? (r[cEmail] ?? "").trim().toLowerCase() || null : null;
    if (!name && !rawPhone && !email) continue;
    if (!name) {
      result.skipped.push({ row: i + 1, reason: "Sem nome" });
      continue;
    }
    if (rawPhone && !phone) {
      result.skipped.push({ row: i + 1, reason: `Telefone inválido (${rawPhone})` });
      continue;
    }
    if (!phone && !email) {
      result.skipped.push({ row: i + 1, reason: "Sem telefone nem e-mail" });
      continue;
    }
    const levelText = cLevel >= 0 ? fold(r[cLevel] ?? "") : "";
    const level = levelText ? LOYALTY_LEVELS.find((l) => fold(l.name.pt) === levelText || fold(l.name.en) === levelText || l.key === levelText) : undefined;
    if (levelText && !level) {
      result.skipped.push({ row: i + 1, reason: `Nível desconhecido (${r[cLevel]})` });
      continue;
    }
    const pointsText = cPoints >= 0 ? (r[cPoints] ?? "").replace(/\s/g, "").replace(",", ".") : "";
    const points = pointsText ? Math.round(Number(pointsText)) : 0;
    if (!Number.isFinite(points) || points < 0) {
      result.skipped.push({ row: i + 1, reason: `Pontos inválidos (${r[cPoints]})` });
      continue;
    }

    const [byPhone] = phone ? await db.select().from(customers).where(eq(customers.phone, phone)) : [];
    const [byEmail] = !byPhone && email ? await db.select().from(customers).where(eq(customers.email, email)) : [];
    let id = (byPhone ?? byEmail)?.id;
    const levelPatch = level ? { levelOverride: level.key, levelOverrideYear: year, levelReason: "Nível da loja antiga" } : {};
    if (id) {
      const existing = byPhone ?? byEmail!;
      await db
        .update(customers)
        .set({ ...levelPatch, phone: existing.phone ?? phone, email: existing.email ?? (email ? await freeEmail(email) : null), updatedAt: new Date() })
        .where(eq(customers.id, id));
      result.updated++;
    } else {
      const [created] = await db
        .insert(customers)
        .values({ name, phone, email: email ? await freeEmail(email) : null, origin: "import", ...levelPatch })
        .returning({ id: customers.id });
      id = created.id;
      result.created++;
    }
    await db.delete(loyaltyEntries).where(and(eq(loyaltyEntries.customerId, id), eq(loyaltyEntries.year, year), eq(loyaltyEntries.kind, "import")));
    if (points > 0) await db.insert(loyaltyEntries).values({ customerId: id, year, kind: "import", points, reason: "Pontos da loja antiga", actorName: staff.name });
  }
  await audit({
    actor: staffActor(staff),
    action: "Clientes importadas da loja antiga",
    detail: `${result.created} novas · ${result.updated} actualizadas · ${result.skipped.length} ignoradas`,
    result: result.skipped.length ? "warning" : "success",
  });
  return result;
}

/** EN: An e-mail already used by another card is left out (it stays unique). PT: E-mail já usado noutra ficha fica de fora. */
async function freeEmail(email: string): Promise<string | null> {
  const db = await getDb();
  const [taken] = await db.select({ id: customers.id }).from(customers).where(eq(customers.email, email));
  return taken ? null : email;
}
