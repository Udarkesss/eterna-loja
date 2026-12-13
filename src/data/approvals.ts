/**
 * EN: Only the sensitive changes wait for an administrator (owner's rule: nothing that slows sales or urgent work):
 *     the price of an existing piece, money going back (refund) and access to the back office (new person, driver
 *     invitation, reactivating, moving store). Cancelling an unpaid order stays direct but asks for a reason too.
 *     "Outro" asks for a note. Shared by the forms and the server.
 * PT: Só as alterações sensíveis esperam por um administrador (regra da dona: nada que atrase vendas ou o urgente):
 *     preço de uma peça que já existe, dinheiro devolvido e acesso à gestão (pessoa nova, convite de entregador,
 *     reactivar, mudar de loja). Cancelar uma encomenda por pagar continua directo, mas também pede um motivo.
 */

export type ApprovalKind = "price" | "refund" | "staff";
export type ReasonKind = ApprovalKind | "cancel";

export const APPROVAL_KIND_LABEL: Record<ApprovalKind, string> = {
  price: "Preço",
  refund: "Devolução",
  staff: "Equipa da loja",
};

/** EN: The access area that approves (T) or asks (Pd) for each kind. PT: A área que aprova (T) ou pede (Pd). */
export const APPROVAL_AREA: Record<ApprovalKind, string> = {
  price: "products.price",
  refund: "refunds",
  staff: "staff.access",
};

/** EN: Every area with requests, customer cards included (Aprovações page). PT: Todas as áreas com pedidos. */
export const APPROVAL_AREAS = [...Object.values(APPROVAL_AREA), "customers.edit"];

export const APPROVAL_REASONS: Record<ReasonKind, { key: string; label: string }[]> = {
  price: [
    { key: "saldo", label: "Peça em saldo / promoção" },
    { key: "fim-saldo", label: "Fim do saldo" },
    { key: "erro-preco", label: "Preço escrito com erro" },
    { key: "fornecedor", label: "O preço do fornecedor mudou" },
    { key: "defeito", label: "Peça com defeito ou última unidade" },
    { key: "outro", label: "Outro (escrever na nota)" },
  ],
  cancel: [
    { key: "cliente-desistiu", label: "A cliente desistiu" },
    { key: "sem-stock", label: "A peça não está disponível" },
    { key: "sem-pagamento", label: "O pagamento não chegou" },
    { key: "duplicada", label: "Encomenda repetida" },
    { key: "sem-contacto", label: "Não foi possível falar com a cliente" },
    { key: "outro", label: "Outro (escrever na nota)" },
  ],
  refund: [
    { key: "devolucao", label: "A cliente devolveu a peça" },
    { key: "defeito", label: "Peça com defeito" },
    { key: "sem-stock", label: "A peça paga não estava disponível" },
    { key: "atraso", label: "Atraso na entrega" },
    { key: "cobranca-errada", label: "Valor cobrado a mais" },
    { key: "outro", label: "Outro (escrever na nota)" },
  ],
  staff: [
    { key: "entrada", label: "Pessoa nova na loja" },
    { key: "reforco", label: "Reforço para a época alta" },
    { key: "regresso", label: "Regresso ao trabalho" },
    { key: "mudanca-loja", label: "Mudança de loja" },
    { key: "outro", label: "Outro (escrever na nota)" },
  ],
};

export const approvalReasonLabel = (kind: ReasonKind, key: string) =>
  APPROVAL_REASONS[kind].find((r) => r.key === key)?.label.replace(/ \(escrever na nota\)$/, "") ?? key;

/** EN: "Motivo · nota" for the audit log and the lists. PT: "Motivo · nota" para a auditoria e as listas. */
export const approvalReasonText = (kind: ReasonKind, key: string, note?: string | null) =>
  [approvalReasonLabel(kind, key), note?.trim() || null].filter(Boolean).join(" · ");
