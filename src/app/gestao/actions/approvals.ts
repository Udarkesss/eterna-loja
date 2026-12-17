"use server";

import { revalidatePath } from "next/cache";
import { refreshCatalog } from "@/server/catalogCache";
import { z } from "zod";
import { reviewApproval } from "@/server/admin/approvals";
import { AppError } from "@/server/errors";
import { currentStaff } from "@/server/staff/access";

/**
 * EN: "Aprovações": approve or refuse a store manager's request. Who may review is checked in server/admin/approvals.ts.
 * PT: Aprovações: aprovar ou recusar um pedido da gestora. Quem pode rever é verificado no servidor.
 */

export interface ApprovalResult {
  ok: boolean;
  message?: string;
  password?: string;
  text?: string;
  whatsappUrl?: string | null;
}

export async function reviewApprovalAction(id: string, approve: boolean, note?: string): Promise<ApprovalResult> {
  try {
    const staff = await currentStaff();
    if (!staff || staff.status === "temp_password") throw new AppError("UNAUTHORIZED", "SIGN_IN_REQUIRED", 401);
    const out = await reviewApproval(staff, z.string().uuid().parse(id), approve, z.string().max(300).optional().parse(note));
    // EN: With a password or WhatsApp link to hand over, the page refreshes only after "Feito" (so it stays visible).
    // PT: Com palavra-passe ou link para entregar, a página só actualiza depois de "Feito" (para continuar visível).
    if (!out.password && !out.whatsappUrl) {
      revalidatePath("/gestao", "layout");
      revalidatePath("/", "layout");
      refreshCatalog();
    }
    return { ok: true, message: approve ? "Aprovado e aplicado." : "Pedido recusado.", ...out };
  } catch (e) {
    if (e instanceof AppError) return { ok: false, message: e.message === "NO_ACCESS" ? "O seu papel não permite esta acção." : e.message };
    if (e instanceof z.ZodError) return { ok: false, message: "Pedido inválido." };
    throw e;
  }
}
