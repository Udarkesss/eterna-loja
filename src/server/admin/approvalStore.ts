import "server-only";
import { and, eq } from "drizzle-orm";
import { APPROVAL_KIND_LABEL, APPROVAL_REASONS, approvalReasonText, type ApprovalKind, type ReasonKind } from "@/data/approvals";
import { audit } from "../audit";
import { getDb } from "../db";
import { approvalRequests } from "../db/schema";
import { AppError } from "../errors";
import type { StaffContext } from "../staff/access";

/**
 * EN: Stores a request that waits for an administrator (see data/approvals.ts). Kept apart from the code that
 *     applies an approved request (approvals.ts) so orders, products and staff can ask without importing each other.
 * PT: Guarda um pedido que espera por um administrador. Separado do código que aplica o pedido aprovado
 *     (approvals.ts), para encomendas, produtos e equipa poderem pedir sem se importarem uns aos outros.
 */

/** EN: The reason must be on the list; "outro" needs a note. PT: O motivo tem de ser da lista; "outro" pede nota. */
export function checkReason(kind: ReasonKind, reason: string, note?: string | null): { reason: string; note: string | null } {
  if (!APPROVAL_REASONS[kind].some((r) => r.key === reason)) throw new AppError("VALIDATION_ERROR", "Escolha o motivo.", 400);
  const clean = note?.trim().slice(0, 300) || null;
  if (reason === "outro" && !clean) throw new AppError("VALIDATION_ERROR", "Escreva o motivo na nota.", 400);
  return { reason, note: clean };
}

export async function requestApproval(
  staff: StaffContext,
  r: { kind: ApprovalKind; action: string; targetId: string | null; targetLabel: string; summary: string; payload: Record<string, unknown>; reason: string; note?: string | null },
) {
  const { reason, note } = checkReason(r.kind, r.reason, r.note);
  const db = await getDb();
  if (r.targetId) {
    const [open] = await db
      .select({ id: approvalRequests.id })
      .from(approvalRequests)
      .where(and(eq(approvalRequests.kind, r.kind), eq(approvalRequests.action, r.action), eq(approvalRequests.targetId, r.targetId), eq(approvalRequests.status, "pending")));
    if (open) throw new AppError("CONFLICT", "Já há um pedido destes à espera de aprovação.", 409);
  }
  await db.insert(approvalRequests).values({
    kind: r.kind,
    action: r.action,
    targetId: r.targetId,
    targetLabel: r.targetLabel,
    summary: r.summary,
    payload: r.payload,
    reason,
    note,
    requestedById: staff.id,
    requestedByName: staff.name,
  });
  await audit({
    actor: { type: "staff", id: staff.id, name: staff.name, role: staff.roleName },
    action: `Pedido de aprovação: ${APPROVAL_KIND_LABEL[r.kind].toLowerCase()}`,
    detail: `${r.targetLabel} · ${r.summary} · ${approvalReasonText(r.kind, reason, note)}`,
  });
}
