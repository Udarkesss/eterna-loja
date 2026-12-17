import "server-only";
import { revalidateTag } from "next/cache";

/**
 * EN: The shop's catalog reads are kept in Next's data cache (owner's plan of 2026-12-17: the old Neon database spent
 *     8.87 GB in a month because every visit read whole categories with all variants and photos). Any change made in
 *     the gestão, and any order or reservation that moves stock, clears this tag; otherwise the cache renews itself
 *     every two minutes (scheduled pieces, campaigns that start). Buying stays safe: stock is checked again in the
 *     database when the order is created.
 * PT: As leituras do catálogo ficam na cache de dados do Next (plano de 17-12-2026: a base Neon antiga gastou 8,87 GB
 *     num mês porque cada visita lia categorias inteiras com variantes e fotos). Qualquer mudança na gestão, e qualquer
 *     encomenda ou reserva que mexa no stock, limpa esta etiqueta; de resto a cache renova-se a cada dois minutos.
 *     Comprar continua seguro: o stock volta a ser verificado na base ao criar a encomenda.
 */
export const CATALOG_TAG = "catalog";
export const CATALOG_SECONDS = 120;

/** EN: Clears the catalog cache; harmless where it cannot run (scripts). PT: Limpa a cache; inofensivo fora do Next. */
export function refreshCatalog() {
  try {
    revalidateTag(CATALOG_TAG);
  } catch {
    /* EN: outside a request (scripts, seed). PT: fora de um pedido (scripts, seed). */
  }
}
