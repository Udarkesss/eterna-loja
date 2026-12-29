import Link from "next/link";
import { plannedDates } from "@/server/admin/collections";
import { currentPreview } from "@/server/preview";
import styles from "./PreviewBar.module.css";

/**
 * EN: Bar of the staff preview (src/server/preview.ts): says the page is not public and how to leave. Portuguese only,
 *     like the back-office. PT: Barra da pré-visualização da equipa: diz que a página não é pública e como sair.
 */
export async function PreviewBar() {
  const p = await currentPreview();
  if (!p) return null;
  return (
    <aside className={styles.bar} aria-label="Pré-visualização">
      <span className={styles.text}>
        <b>Pré-visualização · {p.name}</b>
        <span>
          Só a equipa vê{p.startsOn ? ` · planeada para ${plannedDates({ startsOn: p.startsOn, endsOn: p.endsOn ?? undefined })}` : ""}
        </span>
      </span>
      <span className={styles.links}>
        <Link href="/pt">Início</Link>
        <a href={`/pt/category/${p.slug}`}>Página da colecção</a>
        {p.sale && <a href={`/gestao/coleccoes/${p.id}/previa`}>Confirmar peças</a>}
        <a href={`/gestao/coleccoes/${p.id}/ver?sair=1`} className={styles.out}>
          Sair
        </a>
      </span>
    </aside>
  );
}
