/**
 * EN: Reasons the team picks when changing a customer card (Gestão · Clientes). One short list per kind of change, so
 *     approvals and the audit log read the same way; "Outro" asks for a note. Shared by the forms and the server.
 * PT: Motivos que a equipa escolhe ao alterar uma ficha de cliente. Uma lista curta por tipo de alteração, para as
 *     aprovações e a auditoria se lerem da mesma forma; "Outro" pede uma nota. Usado nos formulários e no servidor.
 */

export type ClientChangeKind = "contact" | "level" | "points";

export const CHANGE_KIND_LABEL: Record<ClientChangeKind, string> = {
  contact: "Contacto",
  level: "Nível",
  points: "Pontos",
};

export const CHANGE_REASONS: Record<ClientChangeKind, { key: string; label: string }[]> = {
  contact: [
    { key: "novo-numero", label: "A cliente mudou de número" },
    { key: "erro-escrita", label: "Número ou e-mail escrito com erro" },
    { key: "nome", label: "Nome incompleto ou com erro" },
    { key: "pedido-cliente", label: "A cliente pediu a correcção" },
    { key: "teste", label: "Teste interno da equipa" },
    { key: "outro", label: "Outro (escrever na nota)" },
  ],
  level: [
    { key: "loja-antiga", label: "Compras da loja antiga não registadas" },
    { key: "cliente-especial", label: "Cliente especial (decisão da direcção)" },
    { key: "compensacao", label: "Compensação por um problema" },
    { key: "correccao", label: "Correcção de um erro" },
    { key: "outro", label: "Outro (escrever na nota)" },
  ],
  points: [
    { key: "compra-nao-registada", label: "Compra na loja não registada" },
    { key: "registo-a-mais", label: "Pontos registados a mais" },
    { key: "devolucao", label: "Devolução de uma peça" },
    { key: "compensacao", label: "Compensação por um problema" },
    { key: "correccao", label: "Correcção de um erro" },
    { key: "outro", label: "Outro (escrever na nota)" },
  ],
};

export const reasonLabel = (kind: ClientChangeKind, key: string) => CHANGE_REASONS[kind].find((r) => r.key === key)?.label.replace(/ \(escrever na nota\)$/, "") ?? key;

/** EN: "Motivo · nota" for the audit log and the card. PT: "Motivo · nota" para a auditoria e a ficha. */
export const reasonText = (kind: ClientChangeKind, key: string, note?: string | null) => [reasonLabel(kind, key), note?.trim() || null].filter(Boolean).join(" · ");
