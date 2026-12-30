import "server-only";
import { PAST_COVERS_KEY, type PastCover } from "@/data/pastCovers";
import { audit } from "../audit";
import { getSetting, setSetting } from "../settings";
import type { StaffContext } from "../staff/access";
import { deletePublicFile } from "../uploads";

/** EN: Saves the whole list, in order; files of removed covers are deleted. PT: Guarda a lista por ordem; apaga os ficheiros das retiradas. */
export async function savePastCovers(staff: StaffContext, list: PastCover[]): Promise<void> {
  const before = await getSetting<PastCover[]>(PAST_COVERS_KEY, []);
  await setSetting(PAST_COVERS_KEY, list, staff.id);
  const kept = new Set(list.map((x) => x.imageUrl));
  for (const x of before) if (!kept.has(x.imageUrl)) await deletePublicFile(x.imageUrl).catch(() => undefined);
  await audit({ actor: { type: "staff", id: staff.id, name: staff.name, role: staff.roleName }, action: "Capas das colecções antigas", detail: `${list.length} ${list.length === 1 ? "capa" : "capas"}` });
}
