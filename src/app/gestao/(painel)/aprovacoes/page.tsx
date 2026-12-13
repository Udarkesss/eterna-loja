import Link from "next/link";
import { redirect } from "next/navigation";
import c from "@/components/admin/AdminV3.module.css";
import { ApprovalButtons } from "@/components/admin/ApprovalButtons";
import { ReviewChangeButtons } from "@/components/admin/ClientsForms";
import d3 from "@/components/admin/Dashboard.module.css";
import { PageTop, when } from "@/components/admin/ui";
import { Icon } from "@/components/ui/Icon";
import { APPROVAL_AREAS } from "@/data/approvals";
import { CHANGE_KIND_LABEL } from "@/data/clientChanges";
import { approvalKinds, approvalsList } from "@/server/admin/approvals";
import { clientChangeRequestsList } from "@/server/admin/clientChanges";
import { accessOf, can, requireStaffPage } from "@/server/staff/access";

export const metadata = { title: "Aprovações" };

/**
 * EN: "Aprovações": the sensitive changes asked by the store managers (price of a piece, refund, store team, customer
 *     cards). Administrators approve or refuse here; the store manager follows her own requests. Each line leads to
 *     the piece, order, team or card it is about (when the person can open it).
 * PT: Aprovações: as alterações sensíveis pedidas pela gestão das lojas (preço, devolução, equipa da loja, fichas de
 *     clientes). Os administradores aprovam ou recusam aqui; a gestora acompanha os seus pedidos. Cada linha leva à
 *     peça, encomenda, equipa ou ficha a que diz respeito (quando a pessoa a pode abrir).
 */

type Line = {
  id: string;
  client: boolean;
  label: string;
  target: string;
  href: string | null;
  summary: string;
  why: string;
  status: "pending" | "approved" | "rejected";
  requestedById: string | null;
  requestedByName: string;
  reviewedByName: string | null;
  reviewNote: string | null;
  at: Date;
};

const STATUS = { pending: ["À espera", "warn"], approved: ["Aprovado", "ok"], rejected: ["Recusado", "bad"] } as const;

export default async function ApprovalsPage() {
  const staff = await requireStaffPage();
  if (!APPROVAL_AREAS.some((a) => ["T", "Pd"].includes(accessOf(staff, a)))) redirect("/gestao/sem-acesso");
  const { review, ask } = approvalKinds(staff);
  const clientsReview = accessOf(staff, "customers.edit") === "T";
  const clientsAsk = accessOf(staff, "customers.edit") === "Pd";
  const reviewer = review.length > 0 || clientsReview;
  const asker = ask.length > 0 || clientsAsk;

  const [pending, pendingClients, mine, mineClients, done, doneClients] = await Promise.all([
    approvalsList({ pending: true, kinds: review }),
    clientsReview ? clientChangeRequestsList({ pending: true }) : [],
    asker ? approvalsList({ requestedById: staff.id, limit: 30 }) : [],
    clientsAsk ? clientChangeRequestsList({ requestedById: staff.id }) : [],
    reviewer ? approvalsList({ done: true, kinds: review, limit: 20 }) : [],
    clientsReview ? clientChangeRequestsList({ done: true }) : [],
  ]);

  // EN: Shortcuts only where the person may go. PT: Atalhos só para onde a pessoa pode ir.
  const open = (href: string | null) => {
    if (!href) return null;
    if (href.startsWith("/gestao/produtos")) return can(staff, "products.view") ? href : null;
    if (href.startsWith("/gestao/encomendas")) return can(staff, "orders.view") ? href : null;
    if (href.startsWith("/gestao/entregas")) return can(staff, "deliveries.assign") ? href : null;
    if (href.startsWith("/gestao/clientes")) return can(staff, "customers") ? href : null;
    return href;
  };
  const toLines = (
    rows: Awaited<ReturnType<typeof approvalsList>>,
    clients: Awaited<ReturnType<typeof clientChangeRequestsList>>,
    by: "createdAt" | "reviewedAt",
  ): Line[] =>
    [
      ...rows.map((r) => ({
        id: r.id,
        client: false,
        label: r.kindLabel,
        target: r.targetLabel,
        href: open(r.href),
        summary: r.summary,
        why: r.why,
        status: r.status,
        requestedById: r.requestedById,
        requestedByName: r.requestedByName,
        reviewedByName: r.reviewedByName,
        reviewNote: r.reviewNote,
        at: (by === "reviewedAt" ? r.reviewedAt : null) ?? r.createdAt,
      })),
      ...clients.map((r) => ({
        id: r.id,
        client: true,
        label: `Ficha · ${CHANGE_KIND_LABEL[r.kind]}`,
        target: r.customerName,
        href: open(`/gestao/clientes?c=${r.customerId}`),
        summary: r.what,
        why: r.why,
        status: r.status,
        requestedById: r.requestedById,
        requestedByName: r.requestedByName,
        reviewedByName: r.reviewedByName,
        reviewNote: r.reviewNote,
        at: r.createdAt,
      })),
    ].sort((a, b) => b.at.getTime() - a.at.getTime());

  const waiting = toLines(pending, pendingClients, "createdAt");
  const own = toLines(mine, mineClients, "createdAt");
  const handled = toLines(done, doneClients, "reviewedAt").slice(0, 20);

  const row = (l: Line, actions: React.ReactNode) => (
    <li key={l.id} data-status={l.status}>
      <span className={c.who}>
        <span>
          <b>{l.label}</b> ·{" "}
          {l.href ? (
            <Link href={l.href} className={c.clientLink}>
              {l.target}
            </Link>
          ) : (
            l.target
          )}
          : {l.summary}
        </span>
        <span className={c.xsMuted}>
          {l.why} · pedido de {l.requestedByName} · {when(l.at)}
          {l.status === "approved" && l.reviewedByName && ` · aprovado por ${l.reviewedByName}`}
          {l.status === "rejected" && l.reviewedByName && ` · recusado por ${l.reviewedByName}${l.reviewNote ? ` (${l.reviewNote})` : ""}`}
        </span>
      </span>
      {actions}
    </li>
  );
  const chip = (l: Line) => (
    <span className={c.st} data-tone={STATUS[l.status][1]}>
      {STATUS[l.status][0]}
    </span>
  );

  return (
    <>
      <PageTop eyebrow="Pedidos da gestão das lojas" title="Aprovações" />

      <div className={c.note}>
        <Icon name="shield" size={18} />
        <span>
          Só as alterações sensíveis esperam aqui: <b>preço ou saldo</b> de uma peça que já existe, <b>devoluções</b> de dinheiro, <b>acesso à gestão</b> (pessoa nova,
          convite de entregador, reactivar, mudar de loja) e <b>fichas de clientes</b> (contacto, nível, pontos). Vendas, stock, entregas, cancelar uma encomenda por
          pagar e suspender alguém continuam directos.
        </span>
      </div>

      {reviewer && (
        <section className={d3.panel}>
          <div className={d3.panelHead}>
            <h2>À espera de aprovação</h2>
            <span className={c.xsMuted}>{waiting.length ? `${waiting.length} ${waiting.length === 1 ? "pedido" : "pedidos"}` : "Nada à espera"}</span>
          </div>
          <div className={d3.panelBody}>
            {waiting.length ? (
              <ul className={c.requests}>
                {waiting.map((l) => row(l, l.client ? <ReviewChangeButtons id={l.id} own={l.requestedById === staff.id} /> : <ApprovalButtons id={l.id} own={l.requestedById === staff.id} />))}
              </ul>
            ) : (
              <p className={c.xsMuted}>Quando a gestão de uma loja pedir uma destas alterações, aparece aqui e no Painel.</p>
            )}
          </div>
        </section>
      )}

      {asker && (
        <section className={d3.panel}>
          <div className={d3.panelHead}>
            <h2>Os meus pedidos</h2>
          </div>
          <div className={d3.panelBody}>
            {own.length ? (
              <ul className={c.requests}>{own.map((l) => row(l, chip(l)))}</ul>
            ) : (
              <p className={c.xsMuted}>Ainda não fez nenhum pedido. Ao mudar um preço, registar uma devolução ou dar acesso a alguém, o pedido aparece aqui com o estado.</p>
            )}
          </div>
        </section>
      )}

      {reviewer && handled.length > 0 && (
        <section className={d3.panel}>
          <div className={d3.panelHead}>
            <h2>Tratados recentemente</h2>
            <Link href="/gestao/auditoria" className={c.xsMuted} style={{ textDecoration: "underline" }}>
              Ver na auditoria
            </Link>
          </div>
          <div className={d3.panelBody}>
            <ul className={c.requests}>{handled.map((l) => row(l, chip(l)))}</ul>
          </div>
        </section>
      )}
    </>
  );
}
