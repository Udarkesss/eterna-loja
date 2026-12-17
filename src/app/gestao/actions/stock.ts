"use server";

import { revalidatePath } from "next/cache";
import { refreshCatalog } from "@/server/catalogCache";
import { AppError } from "@/server/errors";
import { applySchema, applyStockSync, auditStockSync, linesSchema, planStockSync, readStockTotal, type StockLine, type StockPlan } from "@/server/import/stock";
import { requireStaffAction } from "@/server/staff/access";

/**
 * EN: Actions of "Importar → Stock Total (Word)" (src/server/import/stock.ts). Only people who may publish products.
 * PT: Acções de "Importar → Stock Total (Word)". Só quem pode publicar produtos.
 */

const message = (e: unknown, fallback: string) =>
  e instanceof AppError ? (e.message === "NO_ACCESS" ? "O seu papel não permite actualizar o stock pela importação." : e.message) : fallback;

export async function readStockAction(form: FormData): Promise<{ ok: true; lines: StockLine[]; plan: StockPlan } | { ok: false; message: string }> {
  try {
    await requireStaffAction("products.publish");
    const file = form.get("file");
    if (!(file instanceof File) || !/\.docx$/i.test(file.name) || file.size > 900_000) throw new AppError("VALIDATION_ERROR", "Escolha o Word «Stock Total» (.docx).", 400);
    const lines = readStockTotal(Buffer.from(await file.arrayBuffer()));
    if (!lines.length) throw new AppError("VALIDATION_ERROR", "Não encontrei tabelas com «REF» neste Word.", 400);
    return { ok: true, lines, plan: await planStockSync(lines) };
  } catch (e) {
    return { ok: false, message: message(e, "Não foi possível ler este Word.") };
  }
}

export async function applyStockAction(lines: StockLine[], keys: string[]): Promise<{ ok: true; created: number; updated: number; drafted: number } | { ok: false; message: string }> {
  try {
    const staff = await requireStaffAction("products.publish");
    return { ok: true, ...(await applyStockSync(staff, linesSchema.parse(lines), applySchema.parse({ keys }))) };
  } catch (e) {
    return { ok: false, message: message(e, "Este lote não foi gravado.") };
  }
}

export async function finishStockAction(summary: string): Promise<void> {
  const staff = await requireStaffAction("products.publish");
  await auditStockSync(staff, summary);
  revalidatePath("/gestao/produtos");
  revalidatePath("/", "layout");
  refreshCatalog();
}
