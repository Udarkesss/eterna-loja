import "server-only";
import { and, desc, eq, inArray, ne, notInArray } from "drizzle-orm";
import { CHANGE_KIND_LABEL, CHANGE_REASONS, reasonText, type ClientChangeKind } from "@/data/clientChanges";
import { formatMsisdn } from "@/lib/payments/msisdn";
import { audit } from "../audit";
import { getDb } from "../db";
import { clientChangeRequests, customers, fittings, loyaltyEntries, orders, reservations } from "../db/schema";
import { AppError } from "../errors";
import { currentYear, loyaltyLevels } from "../loyalty";
import { accessOf, type StaffContext } from "../staff/access";

/**
 * EN: Changes to a customer card (contact, level by hand, points). Access "T" on "customers.edit" (Superadministrador,
 *     Administrador) applies them at once; "Pd" (Gestor de loja) sends a request that an administrator approves or
 *     refuses. Every change carries a reason from the list (data/clientChanges.ts) and an optional note, and goes to the
 *     audit log with both names.
 * PT: Alterações à ficha (contacto, nível à mão, pontos). Acesso "T" em "customers.edit" aplica logo; "Pd" (gestora)
 *     envia um pedido que um administrador aprova ou recusa. Cada alteração leva um motivo da lista e uma nota opcional,
 *     e fica na auditoria com os dois nomes.
 */

export type ClientChange =
  | { kind: "contact"; name: string; phone: string | null; email: string | null }
  | { kind: "level"; level: string }
  | { kind: "points"; points: number };

type Values = Record<string, string | number | null>;

const actor = (staff: StaffContext) => ({ type: "staff" as const, id: staff.id, name: staff.name, role: staff.roleName });
const fmtPhone = (p: string | number | null | undefined) => (p ? `+258 ${formatMsisdn(String(p))}` : "sem telefone");

async function card(id: string) {
  const db = await getDb();
  const [c] = await db.select().from(customers).where(eq(customers.id, id));
  if (!c) throw new AppError("NOT_FOUND", "Cliente não encontrada.", 404);
  return c;
}

/** EN: What the card has now, in the shape of the change. PT: O que a ficha tem agora, na forma da alteração. */
async function beforeOf(c: typeof customers.$inferSelect, change: ClientChange): Promise<Values> {
  if (change.kind === "contact") return { name: c.name, phone: c.phone, email: c.email };
  if (change.kind === "level") return { level: c.levelOverrideYear === currentYear() ? c.levelOverride : null };
  return {};
}

/** EN: One line for the audit log, the card and the approvals list. PT: Uma linha para a auditoria, a ficha e as aprovações. */
export async function describeChange(kind: ClientChangeKind, change: Values, before: Values): Promise<string> {
  if (kind === "contact") {
    const parts: string[] = [];
    if (change.name !== before.name) parts.push(`nome: ${before.name} → ${change.name}`);
    if ((change.phone ?? null) !== (before.phone ?? null)) parts.push(`telefone: ${fmtPhone(before.phone)} → ${fmtPhone(change.phone)}`);
    if ((change.email ?? null) !== (before.email ?? null)) parts.push(`e-mail: ${before.email ?? "sem e-mail"} → ${change.email ?? "sem e-mail"}`);
    return parts.join(" · ") || "sem diferenças";
  }
  if (kind === "level") {
    const levels = await loyaltyLevels();
    const name = (k: string | number | null | undefined) => levels.find((l) => l.key === k)?.name.pt ?? "pelos pontos";
    return `${currentYear()}: ${name(before.level)} → ${name(change.level)}`;
  }
  const n = Number(change.points);
  return `${n > 0 ? "+" : ""}${n} ${Math.abs(n) === 1 ? "ponto" : "pontos"} em ${currentYear()}`;
}

async function validate(c: typeof customers.$inferSelect, change: ClientChange) {
  const db = await getDb();
  if (change.kind === "contact") {
    if (!change.phone && !change.email) throw new AppError("VALIDATION_ERROR", "A ficha precisa de um telefone ou de um e-mail.", 400);
    if (change.phone) {
      const [taken] = await db.select({ name: customers.name }).from(customers).where(and(eq(customers.phone, change.phone), ne(customers.id, c.id)));
      if (taken) throw new AppError("CONFLICT", `Este telefone já está na ficha de ${taken.name}.`, 409);
    }
    if (change.email) {
      const [taken] = await db.select({ name: customers.name }).from(customers).where(and(eq(customers.email, change.email), ne(customers.id, c.id)));
      if (taken) throw new AppError("CONFLICT", `Este e-mail já está na ficha de ${taken.name}.`, 409);
    }
    // EN: A verified number belongs to the person who signed up with it. PT: Um número verificado é de quem criou conta com ele.
    if (c.passwordHash && c.phoneVerifiedAt && c.phone !== change.phone)
      throw new AppError("CONFLICT", "Esta cliente entra no site com este número (verificado por código). O número só muda na conta dela.", 409);
  }
  if (change.kind === "level" && !(await loyaltyLevels()).some((l) => l.key === change.level)) throw new AppError("VALIDATION_ERROR", "Nível desconhecido.", 400);
}

async function apply(staff: StaffContext, c: typeof customers.$inferSelect, change: ClientChange, reason: string) {
  const db = await getDb();
  if (change.kind === "contact") {
    await db.update(customers).set({ name: change.name, phone: change.phone, email: change.email, updatedAt: new Date() }).where(eq(customers.id, c.id));
    // EN: Open orders, reservations and fittings use the new contact (messages and codes go there).
    // PT: Encomendas, reservas e provas em aberto passam a usar o contacto novo (mensagens e códigos vão para lá).
    const contact = { name: change.name, phone: change.phone ?? undefined, email: change.email ?? undefined };
    const open = await db
      .select({ id: orders.id, contact: orders.contact })
      .from(orders)
      .where(and(eq(orders.customerId, c.id), notInArray(orders.fulfillmentStatus, ["collected", "delivered", "confirmed", "cancelled"])));
    for (const o of open) await db.update(orders).set({ contact: { ...o.contact, ...contact }, updatedAt: new Date() }).where(eq(orders.id, o.id));
    const res = await db
      .select({ id: reservations.id, contact: reservations.contact })
      .from(reservations)
      .where(and(eq(reservations.customerId, c.id), inArray(reservations.status, ["pending", "active"])));
    for (const r of res) await db.update(reservations).set({ contact: { ...r.contact, ...contact }, updatedAt: new Date() }).where(eq(reservations.id, r.id));
    if (change.phone)
      await db
        .update(fittings)
        .set({ clientName: change.name, phone: change.phone, updatedAt: new Date() })
        .where(and(eq(fittings.customerId, c.id), inArray(fittings.status, ["requested", "pending", "confirmed"])));
  } else if (change.kind === "level") {
    await db.update(customers).set({ levelOverride: change.level, levelOverrideYear: currentYear(), levelReason: reason, updatedAt: new Date() }).where(eq(customers.id, c.id));
  } else {
    await db.insert(loyaltyEntries).values({ customerId: c.id, year: currentYear(), kind: "adjust", points: change.points, reason, actorName: staff.name });
  }
}

const valuesOf = (change: ClientChange): Values =>
  change.kind === "contact" ? { name: change.name, phone: change.phone, email: change.email } : change.kind === "level" ? { level: change.level } : { points: change.points };

/**
 * EN: Applies the change (T) or records it for approval (Pd). Returns what happened, for the form's message.
 * PT: Aplica a alteração (T) ou regista-a para aprovação (Pd). Devolve o que aconteceu, para a mensagem do formulário.
 */
export async function changeClient(staff: StaffContext, id: string, change: ClientChange, reason: string, note: string | null): Promise<"applied" | "requested"> {
  if (!CHANGE_REASONS[change.kind].some((r) => r.key === reason)) throw new AppError("VALIDATION_ERROR", "Escolha o motivo.", 400);
  if (reason === "outro" && !note?.trim()) throw new AppError("VALIDATION_ERROR", "Com «Outro», escreva o motivo na nota.", 400);
  const access = accessOf(staff, "customers.edit");
  if (access !== "T" && access !== "Pd") throw new AppError("FORBIDDEN", "NO_ACCESS", 403);
  const c = await card(id);
  await validate(c, change);
  const before = await beforeOf(c, change);
  const what = await describeChange(change.kind, valuesOf(change), before);
  const why = reasonText(change.kind, reason, note);
  const db = await getDb();
  if (access === "T") {
    await apply(staff, c, change, why);
    await audit({ actor: actor(staff), action: `Ficha de cliente alterada (${CHANGE_KIND_LABEL[change.kind].toLowerCase()})`, detail: `${c.name} · ${what} · ${why}` });
    return "applied";
  }
  const [open] = await db
    .select({ id: clientChangeRequests.id })
    .from(clientChangeRequests)
    .where(and(eq(clientChangeRequests.customerId, id), eq(clientChangeRequests.kind, change.kind), eq(clientChangeRequests.status, "pending")));
  if (open) throw new AppError("CONFLICT", "Já há um pedido deste tipo à espera de aprovação para esta cliente.", 409);
  await db.insert(clientChangeRequests).values({
    customerId: id,
    kind: change.kind,
    change: valuesOf(change),
    before,
    reason,
    note: note?.trim() || null,
    requestedById: staff.id,
    requestedByName: staff.name,
  });
  await audit({ actor: actor(staff), action: "Alteração de ficha pedida (a aguardar aprovação)", detail: `${c.name} · ${what} · ${why}` });
  return "requested";
}

/** EN: Approve (apply now) or refuse a request. Only access "T". PT: Aprovar (aplica agora) ou recusar. Só acesso "T". */
export async function reviewClientChange(staff: StaffContext, requestId: string, approve: boolean, reviewNote: string | null) {
  if (accessOf(staff, "customers.edit") !== "T") throw new AppError("FORBIDDEN", "NO_ACCESS", 403);
  const db = await getDb();
  const [r] = await db.select().from(clientChangeRequests).where(eq(clientChangeRequests.id, requestId));
  if (!r || r.status !== "pending") throw new AppError("CONFLICT", "Este pedido já foi tratado.", 409);
  if (r.requestedById === staff.id) throw new AppError("FORBIDDEN", "Um pedido seu tem de ser aprovado por outra pessoa.", 403);
  const c = await card(r.customerId);
  const change = { kind: r.kind, ...r.change } as ClientChange;
  const why = reasonText(r.kind, r.reason, r.note);
  if (approve) {
    await validate(c, change);
    await apply(staff, c, change, `${why} (pedido de ${r.requestedByName})`);
  }
  await db
    .update(clientChangeRequests)
    .set({ status: approve ? "approved" : "rejected", reviewedById: staff.id, reviewedByName: staff.name, reviewNote: reviewNote?.trim() || null, reviewedAt: new Date(), updatedAt: new Date() })
    .where(eq(clientChangeRequests.id, r.id));
  const what = await describeChange(r.kind, r.change, r.before);
  await audit({
    actor: actor(staff),
    action: approve ? "Alteração de ficha aprovada" : "Alteração de ficha recusada",
    detail: [`${c.name} · ${what} · pedido de ${r.requestedByName} · ${why}`, reviewNote?.trim() || null].filter(Boolean).join(" · "),
  });
}

export interface ChangeRequestRow {
  id: string;
  customerId: string;
  customerName: string;
  kind: ClientChangeKind;
  what: string;
  why: string;
  status: "pending" | "approved" | "rejected";
  requestedById: string | null;
  requestedByName: string;
  reviewedByName: string | null;
  reviewNote: string | null;
  createdAt: Date;
}

/**
 * EN: Requests: every pending one (for the approvals list) or the latest of one card.
 * PT: Pedidos: todos os pendentes (lista de aprovações) ou os últimos de uma ficha.
 */
export async function clientChangeRequestsList(filter: { pending: true } | { customerId: string } | { requestedById: string } | { done: true }): Promise<ChangeRequestRow[]> {
  const db = await getDb();
  const rows = await db
    .select({ r: clientChangeRequests, name: customers.name })
    .from(clientChangeRequests)
    .innerJoin(customers, eq(customers.id, clientChangeRequests.customerId))
    .where(
      "pending" in filter
        ? eq(clientChangeRequests.status, "pending")
        : "done" in filter
          ? ne(clientChangeRequests.status, "pending")
          : "requestedById" in filter
            ? eq(clientChangeRequests.requestedById, filter.requestedById)
            : eq(clientChangeRequests.customerId, filter.customerId),
    )
    .orderBy(desc("done" in filter ? clientChangeRequests.reviewedAt : clientChangeRequests.createdAt))
    .limit("customerId" in filter ? 5 : "pending" in filter ? 100 : 20);
  return Promise.all(
    rows.map(async ({ r, name }) => ({
      id: r.id,
      customerId: r.customerId,
      customerName: name,
      kind: r.kind,
      what: await describeChange(r.kind, r.change, r.before),
      why: reasonText(r.kind, r.reason, r.note),
      status: r.status,
      requestedById: r.requestedById,
      requestedByName: r.requestedByName,
      reviewedByName: r.reviewedByName,
      reviewNote: r.reviewNote,
      createdAt: r.createdAt,
    })),
  );
}
