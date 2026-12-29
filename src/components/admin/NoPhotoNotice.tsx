import Link from "next/link";
import { Icon } from "@/components/ui/Icon";
import { photolessCounts } from "@/server/admin/products";
import type { StaffContext } from "@/server/staff/access";
import s from "./NoPhotoNotice.module.css";

/**
 * EN: Notice with the pieces that still have no photo (owner 2026-12-30): they stay in their collection, but the site
 *     only shows them with at least one photo. A click opens the list.
 * PT: Aviso com as peças ainda sem fotografia (dona 30-12-2026): ficam na colecção, mas o site só as mostra com pelo
 *     menos uma foto. Um clique abre a lista.
 */
export async function NoPhotoNotice({ staff }: { staff: StaffContext }) {
  const { shop, warehouse } = await photolessCounts(staff);
  const total = shop + warehouse;
  if (!total) return null;
  return (
    <aside className={s.notice} aria-label="Peças sem fotografia">
      <Icon name="image" size={20} />
      <div className={s.text}>
        <b>
          {total} {total === 1 ? "produto sem fotografia" : "produtos sem fotografia"}
        </b>
        <span>Só aparecem no site quando tiverem pelo menos uma foto.</span>
      </div>
      <div className={s.links}>
        {shop > 0 && <Link href="/gestao/produtos?vista=publicados&foto=sem">Na loja à espera de foto ({shop})</Link>}
        {warehouse > 0 && <Link href="/gestao/produtos?vista=rascunhos&foto=sem">No armazém ({warehouse})</Link>}
        <Link href="/gestao/produtos?vista=sem-foto">Ver a lista toda</Link>
      </div>
    </aside>
  );
}
