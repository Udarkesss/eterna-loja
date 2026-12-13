"use server";

import { revalidatePath } from "next/cache";
import { createStaff, deleteStaff, endSessions, newTemporaryPassword, setSuspended, updateStaff, type StaffInput, type Why } from "@/server/admin/staff";
import { saveMatrix } from "@/server/admin/roles";
import { AppError } from "@/server/errors";
import { savePrivateUpload } from "@/server/uploads";
import { currentStaff, type StaffContext } from "@/server/staff/access";

/**
 * EN: Staff and role actions. Who may do what is decided in src/server/admin/staff.ts (never in the browser).
 * PT: Acções de utilizadores e papéis. Quem pode fazer o quê decide-se no servidor.
 */

export interface StaffResult {
  ok: boolean;
  message?: string;
  password?: string;
  text?: string;
  whatsappUrl?: string | null;
  /** EN: Sent for approval instead of done. PT: Enviado para aprovação em vez de feito. */
  requested?: boolean;
}

const ASKED = "Pedido enviado. Fica à espera da aprovação de um administrador (em Aprovações).";

async function me(): Promise<StaffContext> {
  const staff = await currentStaff();
  if (!staff || staff.status === "temp_password") throw new AppError("UNAUTHORIZED", "SIGN_IN_REQUIRED", 401);
  return staff;
}

async function run(fn: (s: StaffContext) => Promise<Partial<StaffResult> | void>, message: string): Promise<StaffResult> {
  try {
    const extra = (await fn(await me())) ?? {};
    revalidatePath("/gestao", "layout");
    return { ok: true, message, ...extra };
  } catch (e) {
    if (e instanceof AppError) return { ok: false, message: e.message === "NO_ACCESS" ? "O seu papel não permite esta acção." : e.message };
    throw e;
  }
}

export const createStaffAction = async (input: StaffInput, photo?: FormData, why?: Why) =>
  run(async (s) => {
    // EN: Driver photo (V3 "Foto"), kept private. PT: Foto do entregador, guardada em privado.
    const file = photo?.get("photo");
    const photoUrl = file instanceof File && file.size ? await savePrivateUpload(file, "entregador") : null;
    const r = await createStaff(s, { ...input, photoUrl }, why);
    if (r.requested) return { requested: true, message: ASKED };
    return { password: r.password, text: r.message, whatsappUrl: r.whatsappUrl };
  }, "Utilizador criado. Palavra-passe temporária pronta a enviar.");

export const suspendStaffAction = async (id: string, suspended: boolean, why?: Why) =>
  run(async (s) => ((await setSuspended(s, id, suspended, why)) ? {} : { requested: true, message: ASKED }), suspended ? "Utilizador suspenso." : "Utilizador reactivado.");

export const resetStaffPasswordAction = async (id: string) =>
  run(async (s) => {
    const r = await newTemporaryPassword(s, id);
    return { password: r.password, whatsappUrl: r.whatsappUrl };
  }, "Nova palavra-passe temporária criada.");

export const endSessionsAction = async (id: string) => run((s) => endSessions(s, id), "Sessões terminadas.");
export const deleteStaffAction = async (id: string) => run((s) => deleteStaff(s, id), "Utilizador apagado.");
export const updateStaffAction = async (
  id: string,
  input: { name: string; email: string; storeCodes: string[]; phone?: string; vehicleType?: string; vehiclePlate?: string },
  why?: Why,
) =>
  run(
    async (s) => ((await updateStaff(s, id, input, why)) ? {} : { requested: true, message: "Guardado. A mudança de loja fica à espera da aprovação de um administrador." }),
    "Alterações guardadas.",
  );
export const saveMatrixAction = async (matrix: Record<string, Record<string, string>>) => run((s) => saveMatrix(s, matrix), "Guardado e registado na auditoria.");
