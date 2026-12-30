"use server";

import { revalidatePath } from "next/cache";
import { PAST_COVERS_MAX, type PastCover } from "@/data/pastCovers";
import { refreshCatalog } from "@/server/catalogCache";
import { z } from "zod";
import { codesFromExcel, confirmSalePieces, groupPieceIds, removeSalePiece, saveCollection, scheduleCollection, setCollectionPieces, setCollectionStatus, type ShopChange } from "@/server/admin/collections";
import { savePastCovers } from "@/server/admin/pastCovers";
import { AppError } from "@/server/errors";
import { requireStaffAction } from "@/server/staff/access";
import { savePublicUpload } from "@/server/uploads";

/**
 * EN: Actions of "Gestão · Colecções" (design V3). Every change goes to the audit log.
 * PT: Acções de Colecções (V3). Cada alteração fica no registo de auditoria.
 */

export type CollectionActionResult = { ok: true; message: string; id?: string; url?: string } | { ok: false; message: string };

const fail = (e: unknown, fallback: string): CollectionActionResult => ({
  ok: false,
  message: e instanceof AppError ? (e.message === "NO_ACCESS" ? "O seu papel não permite alterar colecções." : e.message) : fallback,
});
const refresh = () => {
  revalidatePath("/gestao/coleccoes");
  revalidatePath("/", "layout");
  refreshCatalog();
};

const input = z.object({
  id: z.string().uuid().optional(),
  collectionType: z.enum(["seasonal", "special", "festive", "sale"]),
  parts: z
    .array(z.object({ key: z.string().max(20), name: z.string().trim().min(1).max(40), text: z.string().max(400), imageUrl: z.string().max(500).nullable(), ids: z.array(z.string().uuid()).max(2000) }))
    .max(4)
    .optional(),
  salePercent: z.number().int().min(1).max(90).optional(),
  saleItems: z.record(z.string().uuid(), z.number().int().min(1).max(90)).optional(),
  lineCovers: z.record(z.string().max(60), z.string().max(500)).optional(),
  parentId: z.string().uuid().nullable(),
  name: z.string().trim().min(2).max(60),
  number: z.string().trim().max(8),
  year: z.number().int().min(0).max(2100),
  startsOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  endsOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  description: z.string().max(600),
  message: z.string().max(600),
  buttonText: z.string().max(60),
  buttonLink: z.string().max(300),
  imageUrl: z.string().max(500).nullable(),
});

export async function saveCollectionAction(data: z.input<typeof input>): Promise<CollectionActionResult> {
  try {
    const staff = await requireStaffAction("products.publish");
    const v = input.safeParse(data);
    if (!v.success) return { ok: false, message: v.error.issues[0]?.path[0] === "name" ? "Escreva o nome da colecção." : "Verifique os dados da colecção." };
    const id = await saveCollection(staff, v.data);
    refresh();
    return { ok: true, id, message: "Colecção guardada." };
  } catch (e) {
    return fail(e, "Não foi possível guardar a colecção.");
  }
}

export async function setCollectionStatusAction(id: string, status: "active" | "archived" | "draft", shop?: ShopChange): Promise<CollectionActionResult> {
  try {
    const staff = await requireStaffAction("products.publish");
    const change = z.object({ send: z.enum(["all", "previous", "this", "keep"]), publishNew: z.boolean().optional(), exclusive: z.boolean().optional() }).optional().parse(shop);
    const r = await setCollectionStatus(staff, z.string().uuid().parse(id), z.enum(["active", "archived", "draft"]).parse(status), change);
    refresh();
    revalidatePath("/gestao/produtos");
    const moved = [r.sent ? `${r.sent} ${r.sent === 1 ? "peça foi" : "peças foram"} para o armazém` : "", r.published ? `${r.published} ${r.published === 1 ? "peça entrou" : "peças entraram"} na loja` : ""].filter(Boolean).join(" · ");
    const base = status === "active" ? "Colecção activada." : status === "archived" ? "Colecção arquivada." : "Colecção passada a rascunho.";
    return { ok: true, message: moved ? `${base} ${moved}.` : base };
  } catch (e) {
    return fail(e, "Não foi possível mudar o estado.");
  }
}

export async function scheduleCollectionAction(id: string, on: boolean, toWarehouse = true): Promise<CollectionActionResult> {
  try {
    const staff = await requireStaffAction("products.publish");
    await scheduleCollection(staff, z.string().uuid().parse(id), z.boolean().parse(on), z.boolean().parse(toWarehouse));
    refresh();
    return { ok: true, message: on ? `Colecção agendada: entra sozinha na data de início. As peças que saem ${toWarehouse ? "vão para o armazém" : "ficam na loja"}.` : "Agendamento retirado. A colecção ficou em rascunho." };
  } catch (e) {
    return fail(e, "Não foi possível agendar.");
  }
}

export async function setCollectionPiecesAction(id: string, add: string[], remove: string[]): Promise<CollectionActionResult> {
  try {
    const staff = await requireStaffAction("products.publish");
    const ids = z.array(z.string().uuid()).max(2000);
    await setCollectionPieces(staff, z.string().uuid().parse(id), ids.parse(add), ids.parse(remove));
    refresh();
    return { ok: true, message: "Peças guardadas." };
  } catch (e) {
    return fail(e, "Não foi possível guardar as peças.");
  }
}

/** EN: "Ver e confirmar" of Saldos. PT: «Ver e confirmar» dos Saldos. */
export async function confirmSalePiecesAction(id: string, ids: string[], on: boolean): Promise<CollectionActionResult> {
  try {
    const staff = await requireStaffAction("products.publish");
    await confirmSalePieces(staff, z.string().uuid().parse(id), z.array(z.string().uuid()).min(1).max(2000).parse(ids), z.boolean().parse(on));
    revalidatePath(`/gestao/coleccoes/${id}/previa`);
    return { ok: true, message: on ? (ids.length === 1 ? "Peça confirmada." : `${ids.length} peças confirmadas.`) : "Confirmação retirada." };
  } catch (e) {
    return fail(e, "Não foi possível guardar a confirmação.");
  }
}

export async function removeSalePieceAction(id: string, productId: string): Promise<CollectionActionResult> {
  try {
    const staff = await requireStaffAction("products.publish");
    await removeSalePiece(staff, z.string().uuid().parse(id), z.string().uuid().parse(productId));
    refresh();
    return { ok: true, message: "Peça retirada dos saldos." };
  } catch (e) {
    return fail(e, "Não foi possível retirar a peça.");
  }
}

export async function uploadCoverAction(form: FormData): Promise<CollectionActionResult> {
  try {
    await requireStaffAction("products.publish");
    const file = form.get("file");
    if (!(file instanceof File) || !file.size) return { ok: false, message: "Escolha uma imagem." };
    return { ok: true, message: "Imagem carregada.", url: await savePublicUpload(file, "content") };
  } catch (e) {
    return fail(e, "Não foi possível carregar a imagem.");
  }
}

/** EN: Covers of past collections, on their own (no collection involved). PT: Capas das colecções antigas, à parte. */
export async function savePastCoversAction(list: PastCover[]): Promise<CollectionActionResult> {
  try {
    const staff = await requireStaffAction("products.publish");
    const v = z.array(z.object({ id: z.string().min(1).max(60), imageUrl: z.string().regex(/^(\/uploads\/content\/|https:\/\/[a-z0-9.-]+\.public\.blob\.vercel-storage\.com\/)/).max(500), name: z.string().trim().max(60), period: z.string().trim().max(40) })).max(PAST_COVERS_MAX).safeParse(list);
    if (!v.success) return { ok: false, message: "Verifique as capas." };
    await savePastCovers(staff, v.data);
    refresh();
    return { ok: true, message: v.data.length ? "Capas guardadas. Já aparecem no site, em «Sobre nós»." : "Sem capas: a faixa deixa de aparecer no site." };
  } catch (e) {
    return fail(e, "Não foi possível guardar as capas.");
  }
}

/** EN: Pieces of a group for the collection editor. PT: Peças de um grupo para o editor da colecção. */
export async function groupPiecesAction(categoryId: string): Promise<string[]> {
  await requireStaffAction("products.publish");
  return groupPieceIds(z.string().uuid().parse(categoryId));
}

/** EN: Codes (and %) from an Excel. PT: Códigos (e %) de um Excel. */
export async function codesExcelAction(form: FormData): Promise<{ code: string; percent: number | null }[] | { error: string }> {
  try {
    await requireStaffAction("products.publish");
    const file = form.get("file");
    if (!(file instanceof File) || !file.size) return { error: "Escolha o Excel." };
    return codesFromExcel(Buffer.from(await file.arrayBuffer()));
  } catch {
    return { error: "Não foi possível ler o Excel (1.ª coluna: código; 2.ª: desconto %)." };
  }
}
