/**
 * EN: Covers of past collections ("Catálogos que contam a nossa história", in "Sobre nós"). The team uploads them by
 *     themselves in Gestão → Colecções → Capas das colecções antigas; closing a collection never adds one (owner 2026-12-30).
 * PT: Capas das colecções antigas (no «Sobre nós»). A equipa carrega-as à parte em Gestão → Colecções → Capas das
 *     colecções antigas; fechar uma colecção nunca acrescenta nenhuma (dona 30-12-2026).
 */
export const PAST_COVERS_KEY = "site.pastCovers";
export const PAST_COVERS_MAX = 60;

export interface PastCover {
  id: string;
  imageUrl: string;
  /** EN: Optional: the covers already carry their name. PT: Opcional: as capas já trazem o nome escrito. */
  name: string;
  period: string;
}
