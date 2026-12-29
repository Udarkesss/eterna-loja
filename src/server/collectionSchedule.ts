import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { todayMaputo } from "@/lib/time";
import type { CategoryDetails } from "@/types";
import { audit } from "./audit";
import { getDb } from "./db";
import { categories } from "./db/schema";

type Row = { id: string; kind: string; parentId: string | null; name: { pt: string }; details: CategoryDetails | null };

/**
 * EN: Scheduled collections (owner 2026-12-29: Saldos comes in when Natal & Réveillon goes out). On its start date the
 *     scheduled one becomes the active collection and takes the place of the one on the site, which stays until then (no
 *     empty days in between); after its end date it leaves by itself. There is no clock job: whoever reads the
 *     collections first on that day makes the change, once, so prices, menu and home always agree.
 * PT: Colecções agendadas (dona 29-12-2026: os Saldos entram à saída do Natal & Réveillon). Na data de início a
 *     agendada passa a ser a activa e toma o lugar da que está no site, que fica até lá (sem dias vazios); depois da data
 *     do fim sai sozinha. Não há relógio: quem ler as colecções primeiro nesse dia faz a mudança, uma só vez, para os
 *     preços, o menu e o Início estarem sempre de acordo.
 */
export async function applySchedule<T extends Row>(rows: T[]): Promise<T[]> {
  const today = todayMaputo();
  const own = rows.filter((r) => r.kind === "collection" && !r.parentId && r.details && !r.details.history);
  const patch = new Map<string, CategoryDetails>();
  const due = own
    .filter((r) => r.details!.scheduled && r.details!.startsOn && r.details!.startsOn <= today)
    .sort((a, b) => a.details!.startsOn!.localeCompare(b.details!.startsOn!));
  const over = (r: T) => !!r.details!.endsOn && r.details!.endsOn < today;
  const next = due.filter((r) => !over(r)).at(-1);
  for (const r of due) if (r !== next) patch.set(r.id, { ...r.details, scheduled: false, active: false, status: "archived" });
  if (next) {
    patch.set(next.id, { ...next.details, scheduled: false, endsAlone: true, active: true, status: "active", activatedAt: new Date().toISOString() });
    for (const r of own) if (r !== next && r.details!.active && r.details!.collectionType !== "special") patch.set(r.id, { ...r.details, active: false, endsAlone: false, status: "archived" });
  }
  for (const r of own) if (r !== next && !patch.has(r.id) && r.details!.active && r.details!.endsAlone && over(r)) patch.set(r.id, { ...r.details, active: false, endsAlone: false, status: "archived" });
  if (!patch.size) return rows;

  const db = await getDb();
  for (const [id, details] of patch) {
    const before = rows.find((r) => r.id === id)!;
    // EN: Two visits at the same moment: only the first writes. PT: Duas visitas ao mesmo tempo: só a primeira escreve.
    const wrote = await db
      .update(categories)
      .set({ details, updatedAt: new Date() })
      .where(and(eq(categories.id, id), sql`coalesce(${categories.details}->>'active', 'false') = ${String(!!before.details!.active)}`))
      .returning({ id: categories.id });
    if (wrote.length) await audit({ actor: { type: "system", name: "Agenda das colecções" }, action: details.active ? "Colecção activada pela agenda" : "Colecção arquivada pela agenda", detail: before.name.pt });
  }
  return rows.map((r) => (patch.has(r.id) ? { ...r, details: patch.get(r.id)! } : r));
}
