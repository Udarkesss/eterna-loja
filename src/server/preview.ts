import "server-only";
import { eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { cache } from "react";
import type { CategoryDetails } from "@/types";
import { getDb } from "./db";
import { categories } from "./db/schema";
import { can, currentStaff } from "./staff/access";

/**
 * EN: "Ver no site antes de activar" (owner 2026-12-29): a staff member opens the real site as it will be with one
 *     collection active (Saldos with its prices, sections and menu), while nothing changes for customers. A cookie says
 *     which collection; every request checks again that the person is staff and may publish. Buying never uses it: the
 *     checkout reads the real prices.
 * PT: «Ver no site antes de activar» (dona 29-12-2026): alguém da equipa abre o site verdadeiro como ficará com uma
 *     colecção activa (Saldos com os preços, secções e menu), sem nada mudar para as clientes. Um cookie diz qual a
 *     colecção; cada pedido volta a confirmar que a pessoa é da equipa e pode publicar. A compra nunca o usa: o checkout
 *     lê os preços verdadeiros.
 */
export const PREVIEW_COOKIE = "eterna_previa";

export interface CollectionPreview {
  id: string;
  slug: string;
  name: string;
  sale: boolean;
  startsOn: string | null;
  endsOn: string | null;
}

export const currentPreview = cache(async (): Promise<CollectionPreview | null> => {
  let id: string | undefined;
  try {
    id = (await cookies()).get(PREVIEW_COOKIE)?.value;
  } catch {
    return null; // EN: scripts and cached reads have no request. PT: scripts e leituras em cache não têm pedido.
  }
  if (!id || !/^[0-9a-f-]{36}$/i.test(id)) return null;
  const staff = await currentStaff();
  if (!staff || staff.status === "temp_password" || !can(staff, "products.publish")) return null;
  const db = await getDb();
  const [row] = await db.select().from(categories).where(eq(categories.id, id));
  if (!row || row.kind !== "collection" || row.parentId || row.details?.history) return null;
  return { id: row.id, slug: row.slug, name: row.name.pt, sale: row.details?.collectionType === "sale", startsOn: row.details?.startsOn ?? null, endsOn: row.details?.endsOn ?? null };
});

/**
 * EN: Is this collection active, now or in the preview? In the preview the chosen one is, and the ones that end before
 *     it starts are not (Essenza ends on 31 Dec, Saldos starts on 6 Jan).
 * PT: Esta colecção está activa, agora ou na pré-visualização? Na pré-visualização a escolhida está, e as que acabam
 *     antes de ela começar não (a Essenza acaba a 31 dez., os Saldos começam a 6 jan.).
 */
export function isActiveIn(row: { id: string; details: CategoryDetails | null }, preview: Pick<CollectionPreview, "id" | "sale" | "startsOn"> | null): boolean {
  if (!preview) return !!row.details?.active;
  if (row.id === preview.id) return true;
  // EN: One Saldos at a time in the preview. PT: Na pré-visualização, uns Saldos de cada vez.
  if (preview.sale && row.details?.collectionType === "sale") return false;
  const ended = !!preview.startsOn && !!row.details?.endsOn && row.details.endsOn < preview.startsOn;
  return !!row.details?.active && !ended;
}
