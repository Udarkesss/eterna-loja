"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { reviewApprovalAction, type ApprovalResult } from "@/app/gestao/actions/approvals";
import { Icon } from "@/components/ui/Icon";
import c from "./AdminV3.module.css";

/**
 * EN: "Aprovar / Recusar" of one request (Aprovações). Refusing asks for an optional note to the person who asked.
 *     After a new account is approved, the temporary password and the WhatsApp link show here once.
 * PT: "Aprovar / Recusar" de um pedido. Recusar pede uma nota opcional para quem pediu. Depois de aprovar uma conta
 *     nova, a palavra-passe temporária e o link do WhatsApp aparecem aqui uma vez.
 */
export function ApprovalButtons({ id, own }: { id: string; own: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [res, setRes] = useState<ApprovalResult | null>(null);
  const [refusing, setRefusing] = useState(false);
  const [note, setNote] = useState("");
  if (own) return <span className={c.xsMuted}>Pedido seu · outro administrador aprova</span>;
  const go = (approve: boolean) =>
    start(async () => {
      const r = await reviewApprovalAction(id, approve, approve ? undefined : note);
      setRes(r);
      if (r.ok && !r.password && !r.whatsappUrl) router.refresh();
    });
  if (res?.ok && (res.password || res.whatsappUrl)) {
    return (
      <span className={c.stack}>
        <span className={c.ok}>{res.message}</span>
        {res.password && (
          <span className={c.small}>
            Palavra-passe temporária: <strong style={{ fontWeight: 500, fontFamily: "monospace" }}>{res.password}</strong> · só aparece agora.
          </span>
        )}
        {res.whatsappUrl && (
          <a href={res.whatsappUrl} target="_blank" rel="noopener noreferrer" className={`${c.btnPrimary} ${c.xs}`}>
            <Icon name="whatsapp" size={14} />
            Enviar no WhatsApp
          </a>
        )}
        <button type="button" className={`${c.btn} ${c.xs}`} onClick={() => router.refresh()}>
          Feito
        </button>
      </span>
    );
  }
  return (
    <span className={c.noteActions}>
      {refusing ? (
        <>
          <input className={c.input} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Nota para quem pediu (opcional)" aria-label="Nota da recusa" maxLength={300} autoFocus />
          <button type="button" className={`${c.btn} ${c.xs}`} disabled={pending} onClick={() => go(false)}>
            Confirmar recusa
          </button>
          <button type="button" className={`${c.btn} ${c.xs}`} disabled={pending} onClick={() => setRefusing(false)}>
            Voltar
          </button>
        </>
      ) : (
        <>
          <button type="button" className={`${c.btnPrimary} ${c.xs}`} disabled={pending} onClick={() => go(true)}>
            Aprovar
          </button>
          <button type="button" className={`${c.btn} ${c.xs}`} disabled={pending} onClick={() => setRefusing(true)}>
            Recusar
          </button>
        </>
      )}
      {res && !res.ok && (
        <span role="alert" className={c.err}>
          {res.message}
        </span>
      )}
    </span>
  );
}
