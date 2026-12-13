"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { changeClient, reviewClientChange, type ClientChange } from "@/server/admin/clientChanges";
import { importClients, notifyLevelUps, registerStorePurchase, type ImportResult } from "@/server/admin/customers";
import { normalizeMsisdn } from "@/lib/payments/msisdn";
import { AppError } from "@/server/errors";
import { requireStaffAction } from "@/server/staff/access";

/**
 * EN: Actions of "Gestão · Clientes" (design V3). Only roles that edit customers change levels and points; every change
 *     is in the audit log with the person's name.
 * PT: Acções de Clientes (V3). Só os papéis que editam clientes mudam níveis e pontos; tudo fica na auditoria.
 */

export type ClientActionResult = { ok: true; message: string } | { ok: false; message: string };

const fail = (e: unknown, fallback: string): ClientActionResult => ({
  ok: false,
  message: e instanceof AppError ? (e.message === "NO_ACCESS" ? "O seu papel não permite alterar clientes." : e.message) : fallback,
});
const done = (message: string): ClientActionResult => {
  revalidatePath("/gestao", "layout");
  return { ok: true, message };
};

const why = { reason: z.string().min(1).max(40), note: z.string().trim().max(300).optional() };
const changeSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("contact"), name: z.string().trim().min(2).max(120), phone: z.string().trim().max(30), email: z.string().trim().max(160) }),
  z.object({ kind: z.literal("level"), level: z.enum(["rubi", "safira", "perola", "diamante"]) }),
  z.object({ kind: z.literal("points"), points: z.number().int().min(-500).max(500).refine((n) => n !== 0) }),
]);

/**
 * EN: Contact, level by hand or points of a card: applied now (administrators) or sent for approval (store manager).
 * PT: Contacto, nível à mão ou pontos: aplica logo (administradores) ou vai para aprovação (gestora).
 */
export async function changeClientAction(id: string, input: z.input<typeof changeSchema>, reason: string, note?: string): Promise<ClientActionResult> {
  try {
    const staff = await requireStaffAction("customers.edit");
    const v = changeSchema.safeParse(input);
    const w = z.object(why).safeParse({ reason, note });
    if (!z.string().uuid().safeParse(id).success || !v.success) {
      const kind = input.kind;
      return { ok: false, message: kind === "contact" ? "Escreva o nome e um telefone (9 dígitos) ou e-mail válidos." : kind === "points" ? "Escreva os pontos (ex.: + 5 ou − 3)." : "Escolha o nível." };
    }
    if (!w.success) return { ok: false, message: "Escolha o motivo." };
    let change: ClientChange;
    if (v.data.kind === "contact") {
      const phone = v.data.phone ? normalizeMsisdn(v.data.phone) : null;
      if (v.data.phone && !phone) return { ok: false, message: "O telefone tem de ter 9 dígitos de Moçambique (ex.: 84 123 4567)." };
      const email = v.data.email.toLowerCase() || null;
      if (email && !z.string().email().safeParse(email).success) return { ok: false, message: "O e-mail não é válido." };
      change = { kind: "contact", name: v.data.name, phone, email };
    } else change = v.data;
    const r = await changeClient(staff, id, change, w.data.reason, w.data.note ?? null);
    return done(r === "applied" ? "Alteração guardada." : "Pedido enviado. Fica à espera da aprovação de um administrador.");
  } catch (e) {
    return fail(e, "Não foi possível guardar a alteração.");
  }
}

export async function reviewClientChangeAction(requestId: string, approve: boolean, note?: string): Promise<ClientActionResult> {
  try {
    const staff = await requireStaffAction("customers.edit");
    if (!z.string().uuid().safeParse(requestId).success) return { ok: false, message: "Pedido desconhecido." };
    await reviewClientChange(staff, requestId, approve, note?.slice(0, 300) ?? null);
    return done(approve ? "Alteração aprovada e aplicada." : "Pedido recusado.");
  } catch (e) {
    return fail(e, "Não foi possível tratar o pedido.");
  }
}

const storeSchema = z.object({ id: z.string().uuid(), amount: z.number().int().min(1000).max(100_000_000), store: z.string().min(1).max(10) });

export async function registerStorePurchaseAction(input: z.input<typeof storeSchema>): Promise<ClientActionResult> {
  try {
    const staff = await requireStaffAction("customers");
    const v = storeSchema.safeParse(input);
    if (!v.success) return { ok: false, message: "Escreva o valor da compra (pelo menos 1 000 MT) e escolha a loja." };
    const points = await registerStorePurchase(staff, v.data.id, v.data.amount, v.data.store);
    return done(`Venda associada · +${points} ${points === 1 ? "ponto" : "pontos"}.`);
  } catch (e) {
    return fail(e, "Não foi possível associar a venda.");
  }
}

export async function notifyLevelUpsAction(): Promise<ClientActionResult> {
  try {
    const staff = await requireStaffAction("customers");
    const sent = await notifyLevelUps(staff);
    return done(sent ? `${sent} ${sent === 1 ? "cliente avisada" : "clientes avisadas"} por WhatsApp.` : "Não há clientes com telefone a subir de nível.");
  } catch (e) {
    return fail(e, "Não foi possível enviar os avisos.");
  }
}

export async function importClientsAction(form: FormData): Promise<{ ok: true; result: ImportResult } | { ok: false; message: string }> {
  try {
    const staff = await requireStaffAction("customers");
    const file = form.get("file");
    if (!(file instanceof File) || file.size === 0) return { ok: false, message: "Escolha o ficheiro Excel." };
    if (file.size > 10 * 1024 * 1024) return { ok: false, message: "O ficheiro tem mais de 10 MB." };
    const result = await importClients(staff, Buffer.from(await file.arrayBuffer()));
    revalidatePath("/gestao/clientes");
    return { ok: true, result };
  } catch (e) {
    const r = fail(e, "Não foi possível importar o ficheiro.");
    return { ok: false, message: r.message };
  }
}
