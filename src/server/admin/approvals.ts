import "server-only";
import { and, count, desc, eq, inArray, ne, sql } from "drizzle-orm";
import { APPROVAL_AREA, APPROVAL_KIND_LABEL, approvalReasonText, type ApprovalKind } from "@/data/approvals";
import { audit } from "../audit";
import { getDb } from "../db";
import { approvalRequests, clientChangeRequests, orderEvents, products, refunds } from "../db/schema";
import { AppError } from "../errors";
import { accessOf, type StaffContext } from "../staff/access";
import { inviteDriver, setDriverActive, type InviteInput } from "./drivers";
import { approveRefund } from "./orders";
import { createStaff, setSuspended, updateStaff, type StaffInput } from "./staff";

/**
 * EN: Approving or refusing what a store manager asked (price, refund, store team), and the lists of requests.
 *     Only someone with "T" on the kind's area reviews, never their own request; approving applies the change with
 *     the reviewer's rights. Both outcomes go to the audit log.
 * PT: Aprovar ou recusar o que a gestora pediu (preço, devolução, equipa da loja) e as listas de pedidos. Só quem
 *     tem "T" na área revê, nunca o próprio pedido; aprovar aplica a alteração com os direitos de quem aprova.
 */

export interface ApprovalRow {
  id: string;
  kind: ApprovalKind;
  kindLabel: string;
  targetLabel: string;
  summary: string;
  why: string;
  href: string | null;
  status: "pending" | "approved" | "rejected";
  requestedById: string | null;
  requestedByName: string;
  reviewedByName: string | null;
  reviewNote: string | null;
  createdAt: Date;
  reviewedAt: Date | null;
}

export interface ReviewResult {
  password?: string;
  text?: string;
  whatsappUrl?: string | null;
}

const actor = (s: StaffContext) => ({ type: "staff" as const, id: s.id, name: s.name, role: s.roleName });

/** EN: Where the request's shortcut leads. PT: Para onde leva o atalho do pedido. */
function hrefOf(r: typeof approvalRequests.$inferSelect): string | null {
  const p = r.payload as Record<string, unknown>;
  if (r.kind === "price") return `/gestao/produtos/${r.targetId}`;
  if (r.kind === "refund") return `/gestao/encomendas/${String(p.orderId)}`;
  if (r.action === "invite" || p.driver) return "/gestao/entregas";
  return "/gestao/utilizadores";
}

/** EN: Kinds this person reviews (T) or asks (Pd). PT: Tipos que a pessoa revê (T) ou pede (Pd). */
export function approvalKinds(staff: StaffContext) {
  const kinds = Object.keys(APPROVAL_AREA) as ApprovalKind[];
  return {
    review: kinds.filter((k) => accessOf(staff, APPROVAL_AREA[k]) === "T"),
    ask: kinds.filter((k) => accessOf(staff, APPROVAL_AREA[k]) === "Pd"),
  };
}

export async function approvalsList(filter: { pending?: boolean; done?: boolean; kinds?: ApprovalKind[]; requestedById?: string; targetId?: string; limit?: number }): Promise<ApprovalRow[]> {
  if (filter.kinds && !filter.kinds.length) return [];
  const db = await getDb();
  const where = [
    filter.pending ? eq(approvalRequests.status, "pending") : undefined,
    filter.done ? ne(approvalRequests.status, "pending") : undefined,
    filter.kinds ? inArray(approvalRequests.kind, filter.kinds) : undefined,
    filter.requestedById ? eq(approvalRequests.requestedById, filter.requestedById) : undefined,
    filter.targetId ? eq(approvalRequests.targetId, filter.targetId) : undefined,
  ].filter((x) => x !== undefined);
  const rows = await db
    .select()
    .from(approvalRequests)
    .where(where.length ? and(...where) : undefined)
    .orderBy(desc(filter.done ? approvalRequests.reviewedAt : approvalRequests.createdAt))
    .limit(filter.limit ?? 100);
  return rows.map((r) => ({
    id: r.id,
    kind: r.kind,
    kindLabel: APPROVAL_KIND_LABEL[r.kind],
    targetLabel: r.targetLabel,
    summary: r.summary,
    why: approvalReasonText(r.kind, r.reason, r.note),
    href: hrefOf(r),
    status: r.status,
    requestedById: r.requestedById,
    requestedByName: r.requestedByName,
    reviewedByName: r.reviewedByName,
    reviewNote: r.reviewNote,
    createdAt: r.createdAt,
    reviewedAt: r.reviewedAt,
  }));
}

/** EN: Applies an approved request with the reviewer's rights. PT: Aplica o pedido aprovado com os direitos de quem aprova. */
async function apply(staff: StaffContext, r: typeof approvalRequests.$inferSelect): Promise<ReviewResult> {
  const p = r.payload as Record<string, unknown>;
  const db = await getDb();
  if (r.kind === "price") {
    const [product] = await db.select().from(products).where(eq(products.id, String(r.targetId)));
    if (!product) throw new AppError("NOT_FOUND", "O produto já não existe.", 404);
    const price = Math.round(Number(p.price));
    const salePrice = p.salePrice == null ? null : Math.round(Number(p.salePrice));
    if (!(price > 0) || (salePrice !== null && !(salePrice > 0 && salePrice < price))) throw new AppError("VALIDATION_ERROR", "Preços inválidos.", 400);
    await db.update(products).set({ price, salePrice }).where(eq(products.id, product.id));
    return {};
  }
  if (r.kind === "refund") {
    await approveRefund(staff, String(p.refundId));
    return {};
  }
  if (r.action === "create") {
    const out = await createStaff(staff, p.input as StaffInput);
    return out.requested ? {} : { password: out.password, text: out.message, whatsappUrl: out.whatsappUrl };
  }
  if (r.action === "invite") return inviteDriver(staff, p.input as InviteInput);
  if (r.action === "reactivate") {
    if (p.driver) await setDriverActive(staff, String(r.targetId), true);
    else await setSuspended(staff, String(r.targetId), false);
    return {};
  }
  if (r.action === "stores") {
    await updateStaff(staff, String(r.targetId), p.input as Parameters<typeof updateStaff>[2]);
    return {};
  }
  throw new AppError("VALIDATION_ERROR", "Pedido desconhecido.", 400);
}

export async function reviewApproval(staff: StaffContext, id: string, approve: boolean, reviewNote?: string | null): Promise<ReviewResult> {
  const db = await getDb();
  const [r] = await db.select().from(approvalRequests).where(eq(approvalRequests.id, id));
  if (!r || r.status !== "pending") throw new AppError("CONFLICT", "Este pedido já foi tratado.", 409);
  if (accessOf(staff, APPROVAL_AREA[r.kind]) !== "T") throw new AppError("FORBIDDEN", "NO_ACCESS", 403);
  if (r.requestedById === staff.id) throw new AppError("FORBIDDEN", "Não pode aprovar um pedido seu.", 403);
  const note = reviewNote?.trim().slice(0, 300) || null;

  const result = approve ? await apply(staff, r) : {};
  if (!approve && r.kind === "refund") {
    const refundId = String((r.payload as Record<string, unknown>).refundId);
    const [refund] = await db.update(refunds).set({ status: "rejected" }).where(eq(refunds.id, refundId)).returning();
    if (refund) {
      await db.insert(orderEvents).values({ orderId: refund.orderId, type: "refund_rejected", detail: `${refund.amount} MT${note ? ` · ${note}` : ""}`, actorName: staff.name });
    }
  }
  await db
    .update(approvalRequests)
    .set({ status: approve ? "approved" : "rejected", reviewedById: staff.id, reviewedByName: staff.name, reviewNote: note, reviewedAt: new Date() })
    .where(eq(approvalRequests.id, id));
  await audit({
    actor: actor(staff),
    action: `${APPROVAL_KIND_LABEL[r.kind]}: pedido ${approve ? "aprovado" : "recusado"}`,
    detail: `${r.targetLabel} · ${r.summary} · pedido de ${r.requestedByName}${note ? ` · ${note}` : ""}`,
  });
  return result;
}

/**
 * EN: Approve / refuse a refund from the order page: goes through its request when there is one (older refunds
 *     asked before the Aprovações list have none).
 * PT: Aprovar / recusar uma devolução na página da encomenda: passa pelo pedido quando existe (as devoluções pedidas
 *     antes da lista de Aprovações não têm).
 */
export async function reviewRefund(staff: StaffContext, refundId: string, approve: boolean, note?: string | null) {
  const db = await getDb();
  const [r] = await db
    .select({ id: approvalRequests.id })
    .from(approvalRequests)
    .where(and(eq(approvalRequests.kind, "refund"), eq(approvalRequests.status, "pending"), sql`${approvalRequests.payload}->>'refundId' = ${refundId}`));
  if (r) return reviewApproval(staff, r.id, approve, note);
  if (accessOf(staff, "refunds") !== "T") throw new AppError("FORBIDDEN", "NO_ACCESS", 403);
  if (approve) return approveRefund(staff, refundId);
  const [refund] = await db.update(refunds).set({ status: "rejected" }).where(and(eq(refunds.id, refundId), eq(refunds.status, "requested"))).returning();
  if (!refund) throw new AppError("CONFLICT", "Esta devolução já foi tratada.", 409);
  await db.insert(orderEvents).values({ orderId: refund.orderId, type: "refund_rejected", detail: `${refund.amount} MT${note?.trim() ? ` · ${note.trim()}` : ""}`, actorName: staff.name });
  await audit({ actor: actor(staff), action: "Devolução: pedido recusado", detail: `${refund.amount} MT` });
}

/** EN: How many requests wait for this person (menu badge, Painel). PT: Quantos pedidos esperam por esta pessoa. */
export async function pendingApprovalsFor(staff: StaffContext): Promise<number> {
  const db = await getDb();
  const { review } = approvalKinds(staff);
  let n = 0;
  if (review.length) {
    const [r] = await db.select({ n: count() }).from(approvalRequests).where(and(eq(approvalRequests.status, "pending"), inArray(approvalRequests.kind, review)));
    n += r.n;
  }
  if (accessOf(staff, "customers.edit") === "T") {
    const [r] = await db.select({ n: count() }).from(clientChangeRequests).where(eq(clientChangeRequests.status, "pending"));
    n += r.n;
  }
  return n;
}
