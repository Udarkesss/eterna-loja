"use client";

import c from "./AdminV3.module.css";

/**
 * EN: Reason from a short list + optional note ("Outro" makes the note required). Used wherever a change must be
 *     justified (customer card, price, cancel, refund, store team).
 * PT: Motivo de uma lista curta + nota opcional ("Outro" torna a nota obrigatória). Usado onde uma alteração tem de
 *     ser justificada (ficha da cliente, preço, cancelar, devolução, equipa da loja).
 */
export function ReasonPicker({
  reasons,
  reason,
  note,
  onReason,
  onNote,
}: {
  reasons: { key: string; label: string }[];
  reason: string;
  note: string;
  onReason: (v: string) => void;
  onNote: (v: string) => void;
}) {
  return (
    <div className={c.pair}>
      <select className={c.select} value={reason} onChange={(e) => onReason(e.target.value)} aria-label="Motivo" required>
        <option value="" disabled>
          Motivo…
        </option>
        {reasons.map((r) => (
          <option key={r.key} value={r.key}>
            {r.label}
          </option>
        ))}
      </select>
      <input
        className={c.input}
        value={note}
        onChange={(e) => onNote(e.target.value)}
        placeholder={reason === "outro" ? "Nota (obrigatória)" : "Nota (opcional)"}
        aria-label="Nota"
        maxLength={300}
        required={reason === "outro"}
      />
    </div>
  );
}

/** EN: Ready to send: a reason, and a note when it is "outro". PT: Pronto: motivo, e nota quando é "outro". */
export const reasonReady = (reason: string, note: string) => !!reason && (reason !== "outro" || !!note.trim());
