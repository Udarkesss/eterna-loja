"use server";

import { revalidatePath } from "next/cache";
import { refreshCatalog } from "@/server/catalogCache";
import { saveAssistant } from "@/server/admin/assistant";
import { closeConversation, previewPieces, teamReply } from "@/server/assistant/chat";
import type { Topic } from "@/data/assistant";
import { AppError } from "@/server/errors";
import { requireStaffAction } from "@/server/staff/access";

/** EN: Gestão → Assistente (content access: Superadministrador and Administrador). PT: Só quem tem acesso a conteúdo. */
type Result = { ok: boolean; message?: string; whatsappUrl?: string; learned?: Topic | null };

async function run(fn: () => Promise<Result | void>, message: string): Promise<Result> {
  try {
    const r = await fn();
    revalidatePath("/", "layout");
    refreshCatalog();
    return r ?? { ok: true, message };
  } catch (e) {
    if (e instanceof AppError) return { ok: false, message: e.message === "NO_ACCESS" ? "O seu papel não permite esta acção." : e.message };
    throw e;
  }
}

export async function saveAssistantAction(settings: unknown) {
  const staff = await requireStaffAction("content");
  return run(() => saveAssistant(staff, settings), "Guardado.");
}

export async function replyChatAction(conversationId: string, text: string, opts: { search?: string; slugs?: string[]; learn?: { name: string; keywords: string[] } } = {}) {
  const staff = await requireStaffAction("content");
  const body = text.trim().slice(0, 2000);
  if (!body) return { ok: false, message: "Escreva a resposta." };
  const clean = {
    search: typeof opts.search === "string" ? opts.search.slice(0, 120) : undefined,
    slugs: Array.isArray(opts.slugs) ? opts.slugs.filter((x): x is string => typeof x === "string").slice(0, 8) : undefined,
    learn:
      opts.learn && Array.isArray(opts.learn.keywords)
        ? { name: String(opts.learn.name ?? "").slice(0, 80), keywords: opts.learn.keywords.filter((k): k is string => typeof k === "string").slice(0, 6) }
        : undefined,
  };
  return run(async () => {
    const r = await teamReply(conversationId, body, staff.id, clean);
    const taught = r.learned ? " O assistente aprendeu esta resposta." : "";
    if (r.whatsappUrl) return { ok: true, message: `Abra o WhatsApp para enviar a resposta.${taught}`, whatsappUrl: r.whatsappUrl, learned: r.learned };
    return { ok: true, message: r.sent ? `Resposta enviada.${taught}` : "Guardada, mas o WhatsApp não respondeu: tente outra vez.", learned: r.learned };
  }, "Resposta enviada.");
}

/** EN: The pieces a description finds, before sending them. PT: As peças que uma descrição encontra, antes de enviar. */
export async function previewPiecesAction(search: string) {
  await requireStaffAction("content");
  const q = String(search ?? "").trim().slice(0, 120);
  return previewPieces(q);
}

export async function closeChatAction(conversationId: string) {
  await requireStaffAction("content");
  return run(() => closeConversation(conversationId), "Conversa fechada.");
}
