import Link from "next/link";
import c from "@/components/admin/AdminV3.module.css";
import { AutoSubmitSelect } from "@/components/admin/AutoSubmitSelect";
import d3 from "@/components/admin/Dashboard.module.css";
import { FixedPiecesForm } from "@/components/admin/FixedPiecesForm";
import { NoPhotoNotice } from "@/components/admin/NoPhotoNotice";
import { ProductsTable } from "@/components/admin/ProductsTable";
import { PageTop } from "@/components/admin/ui";
import { Icon } from "@/components/ui/Icon";
import { listCategoriesByKind, listProductsAdmin, PRODUCT_VIEWS, type ProductView } from "@/server/admin/products";
import { getFixedPieces } from "@/server/admin/warehouse";
import { getDb } from "@/server/db";
import { campaigns } from "@/server/db/schema";
import { accessOf, canEdit, requireStaffPage } from "@/server/staff/access";

export const metadata = { title: "Produtos" };

type Props = { searchParams: Promise<{ vista?: string; q?: string; tipo?: string; colecao?: string; ocasiao?: string; grupo?: string; campanha?: string; foto?: string; ordem?: string }> };

/**
 * EN: "Gestão · Produtos" of design V3-G-Produtos. PT: Produtos do V3.
 */
export default async function ProductsPage({ searchParams }: Props) {
  const staff = await requireStaffPage("products.view");
  const p = await searchParams;
  const view: ProductView = p.vista && p.vista in PRODUCT_VIEWS ? (p.vista as ProductView) : "todos";
  const photo = p.foto === "sem" || p.foto === "com" ? p.foto : undefined;
  const order = p.ordem === "antigas" ? "antigas" : "recentes";
  const [{ list, counts }, cats, fixed, sales] = await Promise.all([
    listProductsAdmin(staff, { view, q: p.q, type: p.tipo, collection: p.colecao, occasion: p.ocasiao, group: p.grupo, campaign: p.campanha, photo, order }),
    listCategoriesByKind(),
    getFixedPieces(),
    getDb().then((db) => db.select({ id: campaigns.id, name: campaigns.name }).from(campaigns)),
  ]);
  const link = (vista: ProductView) =>
    `?${new URLSearchParams(
      Object.entries({ q: p.q, tipo: p.tipo, colecao: p.colecao, ocasiao: p.ocasiao, grupo: p.grupo, campanha: p.campanha, foto: p.foto, ordem: p.ordem, vista: vista === "todos" ? undefined : vista }).filter(
        (e): e is [string, string] => !!e[1],
      ),
    )}`;
  const edit = canEdit(staff, "products.edit");
  const publish = accessOf(staff, "products.publish") === "T";

  return (
    <>
      <PageTop
        eyebrow="Catálogo"
        title="Produtos"
        actions={
          <>
            {publish && (
              <Link href="/gestao/produtos/importar" className={`${c.btn} ${c.sm}`}>
                <Icon name="upload" size={15} />
                Importar
              </Link>
            )}
            {edit && (
              <Link href="/gestao/produtos/novo" className={`${c.btnPrimary} ${c.sm}`}>
                <Icon name="plus" size={15} />
                Novo produto
              </Link>
            )}
          </>
        }
      />
      {photo !== "sem" && view !== "sem-foto" && <NoPhotoNotice staff={staff} />}
      <section className={d3.panel}>
        <div className={d3.panelHead}>
          <h2>Produtos</h2>
        </div>
        <div className={d3.panelBody}>
          <nav className={d3.tabs} aria-label="Estado">
            {(Object.keys(PRODUCT_VIEWS) as ProductView[]).map((v) => (
              <Link key={v} href={link(v)} aria-current={v === view ? "page" : undefined}>
                {PRODUCT_VIEWS[v]}
                {(v === "todos" || v === "sem-foto") && counts[v] > 0 && <span className={d3.count}>{counts[v]}</span>}
              </Link>
            ))}
          </nav>
          <form className={d3.filterRow} role="search">
            {p.vista && <input type="hidden" name="vista" value={p.vista} />}
            <label className={d3.search}>
              <Icon name="search" size={16} />
              <input type="search" name="q" defaultValue={p.q} placeholder="Código, nome ou cor" aria-label="Procurar produtos" />
            </label>
            <AutoSubmitSelect className={c.select} name="tipo" defaultValue={p.tipo ?? ""} aria-label="Tipo" style={{ width: 180 }}>
              <option value="">Todos os tipos</option>
              {cats.types.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </AutoSubmitSelect>
            <AutoSubmitSelect className={c.select} name="colecao" defaultValue={p.colecao ?? ""} aria-label="Colecção" style={{ width: 180 }}>
              <option value="">Todas as colecções</option>
              {cats.collections.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </AutoSubmitSelect>
            <AutoSubmitSelect className={c.select} name="ocasiao" defaultValue={p.ocasiao ?? ""} aria-label="Ocasião" style={{ width: 180 }}>
              <option value="">Todas as ocasiões</option>
              {cats.occasions.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </AutoSubmitSelect>
            {sales.length > 0 && (
              <AutoSubmitSelect className={c.select} name="campanha" defaultValue={p.campanha ?? ""} aria-label="Campanha" style={{ width: 180 }}>
                <option value="">Todas as campanhas</option>
                {sales.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name.pt}
                  </option>
                ))}
              </AutoSubmitSelect>
            )}
            {/* EN: Works with any tab and collection (owner 2026-12-30). PT: Junta-se a qualquer separador e colecção (dona 30-12-2026). */}
            <AutoSubmitSelect className={c.select} name="foto" defaultValue={photo ?? ""} aria-label="Fotografia" style={{ width: 180 }}>
              <option value="">Com e sem foto</option>
              <option value="sem">Sem foto</option>
              <option value="com">Com foto</option>
            </AutoSubmitSelect>
            <AutoSubmitSelect className={c.select} name="ordem" defaultValue={order} aria-label="Ordem" style={{ width: 170 }}>
              <option value="recentes">Mais recentes primeiro</option>
              <option value="antigas">Mais antigas primeiro</option>
            </AutoSubmitSelect>
            <AutoSubmitSelect className={c.select} name="grupo" defaultValue={p.grupo ?? ""} aria-label="Grupo" style={{ width: 180 }}>
              <option value="">Todos os grupos</option>
              {cats.groups.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.note ? `${x.name} · ${x.note}` : x.name}
                </option>
              ))}
            </AutoSubmitSelect>
          </form>
          {photo && list.length > 0 && <span className={c.xsMuted}>{list.length} {list.length === 1 ? "peça" : "peças"} {photo} foto.</span>}
          {list.length === 0 ? (
            <p className={d3.empty}>{p.q ? "Nenhum produto encontrado." : `Nenhum produto em “${PRODUCT_VIEWS[view]}”.`}</p>
          ) : (
            <ProductsTable items={list.slice(0, 200)} allIds={list.map((i) => i.id)} collections={cats.collections} canPublish={publish} canEdit={edit} />
          )}
          {list.length > 200 && <span className={c.xsMuted}>A mostrar 200 de {list.length}. Use a pesquisa ou os filtros para encontrar o resto.</span>}
        </div>
      </section>
      {publish && (
        <section className={d3.panel}>
          <div className={d3.panelHead}>
            <h2>Fixas na loja</h2>
          </div>
          <div className={d3.panelBody}>
            <FixedPiecesForm groups={cats.groups.map((g) => ({ slug: g.slug, name: g.name, note: g.note }))} chosen={fixed.categories} singles={fixed.products.length} />
          </div>
        </section>
      )}
    </>
  );
}
