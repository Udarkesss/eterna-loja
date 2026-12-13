"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import {
  changeClientAction,
  importClientsAction,
  notifyLevelUpsAction,
  registerStorePurchaseAction,
  reviewClientChangeAction,
  type ClientActionResult,
} from "@/app/gestao/actions/customers";
import { Icon } from "@/components/ui/Icon";
import { CHANGE_REASONS, type ClientChangeKind } from "@/data/clientChanges";
import type { ImportResult } from "@/server/admin/customers";
import c from "./AdminV3.module.css";

/**
 * EN: Interactive parts of "Gestão · Clientes" (design V3): the card's three forms, "Avisar quem sobe" and the import.
 * PT: Partes interactivas de Clientes (V3): os três formulários da ficha, "Avisar quem sobe" e a importação.
 */

function Feedback({ result }: { result: ClientActionResult | null }) {
  if (!result) return null;
  return (
    <span role="status" className={result.ok ? c.ok : c.err}>
      {result.message}
    </span>
  );
}

/** EN: "14 000,00 MT" → 14000. PT: "14 000,00 MT" → 14000. */
const parseMt = (v: string) => {
  const clean = v.replace(/[^\d,.]/g, "").replace(/\./g, "").split(",")[0];
  return clean ? Number(clean) : 0;
};
/** EN: "+ 5", "−3", "-3" → 5, -3. PT: "+ 5", "−3" → 5, -3. */
const parsePoints = (v: string) => {
  const t = v.replace(/\s/g, "").replace("−", "-");
  return /^[+-]?\d+$/.test(t) ? Number(t) : NaN;
};

/** EN: Reason (pick list) + optional note, shared by the three changes. PT: Motivo (lista) + nota opcional. */
function Why({ kind, reason, note, onReason, onNote }: { kind: ClientChangeKind; reason: string; note: string; onReason: (v: string) => void; onNote: (v: string) => void }) {
  return (
    <div className={c.pair}>
      <select className={c.select} value={reason} onChange={(e) => onReason(e.target.value)} aria-label="Motivo" required>
        <option value="" disabled>
          Motivo…
        </option>
        {CHANGE_REASONS[kind].map((r) => (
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

/**
 * EN: The card's forms. "edit": T = administrators change at once; Pd = store manager asks for approval; null = no
 *     changes (only the store purchase, which is daily sales work). "waiting" = kinds with a request already pending.
 * PT: Os formulários da ficha. "edit": T = administradores alteram logo; Pd = a gestora pede aprovação; null = sem
 *     alterações (só a compra na loja, que é trabalho de venda). "waiting" = tipos com um pedido já à espera.
 */
export function ClientCardForms(props: {
  id: string;
  contact: { name: string; phone: string; email: string };
  phoneLocked: boolean;
  level: string;
  levels: { key: string; label: string }[];
  stores: { code: string; name: string }[];
  canStore: boolean;
  edit: "T" | "Pd" | null;
  waiting: ClientChangeKind[];
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [name, setName] = useState(props.contact.name);
  const [phone, setPhone] = useState(props.contact.phone);
  const [email, setEmail] = useState(props.contact.email);
  const [level, setLevel] = useState(props.level);
  const [amount, setAmount] = useState("");
  const [store, setStore] = useState(props.stores[0]?.code ?? "");
  const [points, setPoints] = useState("");
  const [why, setWhy] = useState<Record<ClientChangeKind, { reason: string; note: string }>>({
    contact: { reason: "", note: "" },
    level: { reason: "", note: "" },
    points: { reason: "", note: "" },
  });
  const [res, setRes] = useState<{ form: ClientChangeKind | "store"; result: ClientActionResult } | null>(null);
  const mt = parseMt(amount);
  const earn = Math.floor(mt / 1000);
  const ask = props.edit === "Pd";
  const contactChanged = name.trim() !== props.contact.name || phone.replace(/\D/g, "") !== props.contact.phone.replace(/\D/g, "") || email.trim() !== props.contact.email;

  const run = (form: ClientChangeKind | "store", act: () => Promise<ClientActionResult>, reset?: () => void) =>
    start(async () => {
      const result = await act();
      setRes({ form, result });
      if (result.ok) {
        reset?.();
        router.refresh();
      }
    });
  const fb = (form: ClientChangeKind | "store") => <Feedback result={res?.form === form ? res.result : null} />;
  const whyOf = (kind: ClientChangeKind) => (
    <Why
      kind={kind}
      reason={why[kind].reason}
      note={why[kind].note}
      onReason={(v) => setWhy((w) => ({ ...w, [kind]: { ...w[kind], reason: v } }))}
      onNote={(v) => setWhy((w) => ({ ...w, [kind]: { ...w[kind], note: v } }))}
    />
  );
  const clearWhy = (kind: ClientChangeKind) => setWhy((w) => ({ ...w, [kind]: { reason: "", note: "" } }));
  const submit = (kind: ClientChangeKind) => (ask ? "Pedir aprovação" : kind === "contact" ? "Guardar contacto" : kind === "level" ? "Guardar nível" : "Guardar ajuste");
  const waitNote = (kind: ClientChangeKind) =>
    props.waiting.includes(kind) ? <span className={c.xsMuted}>Já há um pedido destes à espera de aprovação (em cima).</span> : null;

  return (
    <>
      {props.edit && (
        <details className={`${c.block} ${c.disclosure}`}>
          <summary className={c.label}>Alterar contacto</summary>
          <form
            className={c.stack}
            onSubmit={(e) => {
              e.preventDefault();
              run("contact", () => changeClientAction(props.id, { kind: "contact", name, phone, email }, why.contact.reason, why.contact.note), () => clearWhy("contact"));
            }}
          >
            <input className={c.input} value={name} onChange={(e) => setName(e.target.value)} placeholder="Nome" aria-label="Nome" required minLength={2} />
            <div className={c.half}>
              <input
                className={`${c.input} ${c.num}`}
                inputMode="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="84 123 4567"
                aria-label="Telefone"
                disabled={props.phoneLocked}
              />
              <input className={c.input} type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="E-mail" aria-label="E-mail" />
            </div>
            {props.phoneLocked && <span className={c.xsMuted}>Ela entra no site com este número (verificado por código): só muda na conta dela.</span>}
            {whyOf("contact")}
            <span className={c.xsMuted}>As encomendas, reservas e provas em aberto passam a usar o contacto novo.</span>
            <button className={`${c.btn} ${c.sm}`} disabled={pending || !contactChanged || !why.contact.reason || props.waiting.includes("contact")}>
              {submit("contact")}
            </button>
            {waitNote("contact")}
            {fb("contact")}
          </form>
        </details>
      )}

      {props.edit && (
        <form
          className={c.block}
          onSubmit={(e) => {
            e.preventDefault();
            run("level", () => changeClientAction(props.id, { kind: "level", level: level as "rubi" }, why.level.reason, why.level.note), () => clearWhy("level"));
          }}
        >
          <span className={c.label}>Nível</span>
          <select className={c.select} value={level} onChange={(e) => setLevel(e.target.value)} aria-label="Nível">
            {props.levels.map((l) => (
              <option key={l.key} value={l.key}>
                {l.label}
              </option>
            ))}
          </select>
          {whyOf("level")}
          <span className={c.xsMuted}>
            Muda o desconto a partir de hoje e fica no registo de auditoria. As clientes importadas da loja antiga entram com o nível do Excel; corrija aqui se for preciso.
          </span>
          <button className={`${c.btn} ${c.sm}`} disabled={pending || level === props.level || !why.level.reason || props.waiting.includes("level")}>
            {submit("level")}
          </button>
          {waitNote("level")}
          {fb("level")}
        </form>
      )}

      <form
        className={c.block}
        onSubmit={(e) => {
          e.preventDefault();
          run("store", () => registerStorePurchaseAction({ id: props.id, amount: mt, store }), () => setAmount(""));
        }}
      >
        <span className={c.label}>Registar compra na loja</span>
        <div className={c.half}>
          <input className={`${c.input} ${c.num}`} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0,00 MT" aria-label="Valor da compra" disabled={!props.canStore} />
          <select className={c.select} value={store} onChange={(e) => setStore(e.target.value)} aria-label="Loja" disabled={!props.canStore}>
            {props.stores.map((s) => (
              <option key={s.code} value={s.code}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
        <button className={`${c.btn} ${c.sm}`} disabled={!props.canStore || pending || earn < 1}>
          <Icon name="plus" size={14} />
          Associar venda{earn > 0 ? ` · +${earn} ${earn === 1 ? "ponto" : "pontos"}` : ""}
        </button>
        {fb("store")}
      </form>

      {props.edit && (
        <form
          className={c.block}
          onSubmit={(e) => {
            e.preventDefault();
            run("points", () => changeClientAction(props.id, { kind: "points", points: parsePoints(points) }, why.points.reason, why.points.note), () => {
              setPoints("");
              clearWhy("points");
            });
          }}
        >
          <span className={c.label}>Ajustar pontos</span>
          <input className={`${c.input} ${c.num}`} value={points} onChange={(e) => setPoints(e.target.value)} placeholder="+ 5 ou − 3" aria-label="Pontos" style={{ maxWidth: 160 }} />
          {whyOf("points")}
          <span className={c.xsMuted}>Fica no registo de auditoria com o seu nome.</span>
          <button
            className={`${c.btn} ${c.sm}`}
            disabled={pending || !Number.isFinite(parsePoints(points)) || parsePoints(points) === 0 || !why.points.reason || props.waiting.includes("points")}
          >
            {submit("points")}
          </button>
          {waitNote("points")}
          {fb("points")}
        </form>
      )}

      {!props.edit && <span className={c.xsMuted}>Para mudar o contacto, o nível ou os pontos desta ficha, fale com um administrador.</span>}
    </>
  );
}

/**
 * EN: "Aprovar" / "Recusar" of a pending change (administrators), with an optional note when refusing.
 * PT: "Aprovar" / "Recusar" um pedido (administradores), com nota opcional ao recusar.
 */
export function ReviewChangeButtons({ id, own }: { id: string; own: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [res, setRes] = useState<ClientActionResult | null>(null);
  const [refusing, setRefusing] = useState(false);
  const [note, setNote] = useState("");
  if (own) return <span className={c.xsMuted}>Pedido seu · outro administrador aprova</span>;
  const go = (approve: boolean) =>
    start(async () => {
      const r = await reviewClientChangeAction(id, approve, approve ? undefined : note);
      setRes(r);
      if (r.ok) router.refresh();
    });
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
      <Feedback result={res} />
    </span>
  );
}

export function NotifyUpsButton({ disabled }: { disabled: boolean }) {
  const [pending, start] = useTransition();
  const [res, setRes] = useState<ClientActionResult | null>(null);
  return (
    <>
      <button
        type="button"
        className={`${c.btn} ${c.xs}`}
        disabled={disabled || pending}
        onClick={() => {
          if (!window.confirm("Enviar por WhatsApp o aviso de subida de nível a todas as clientes que sobem?")) return;
          start(async () => setRes(await notifyLevelUpsAction()));
        }}
      >
        <Icon name="whatsapp" size={14} />
        Avisar quem sobe
      </button>
      <Feedback result={res} />
    </>
  );
}

/** EN: "Importar clientes" (header and note): picks the Excel and sends it. PT: Escolhe o Excel e envia. */
export function ImportClientsButton({ primary, size, disabled }: { primary?: boolean; size: "sm" | "xs"; disabled: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const [pending, start] = useTransition();
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <input
        ref={input}
        type="file"
        accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          const form = new FormData();
          form.set("file", file);
          start(async () => {
            const r = await importClientsAction(form);
            if (r.ok) {
              setResult(r.result);
              setError(null);
              router.refresh();
            } else setError(r.message);
          });
        }}
      />
      <button type="button" className={`${primary ? c.btnPrimary : c.btn} ${size === "sm" ? c.sm : c.xs}`} disabled={disabled || pending} onClick={() => input.current?.click()}>
        {!primary && <Icon name="upload" size={size === "sm" ? 15 : 13} />}
        {pending ? "A importar…" : "Importar clientes"}
      </button>
      {error && (
        <span role="alert" className={c.err}>
          {error}
        </span>
      )}
      {result && (
        <span role="status" className={c.importBox}>
          <span>
            {result.created} {result.created === 1 ? "nova" : "novas"} · {result.updated} {result.updated === 1 ? "actualizada" : "actualizadas"}
            {result.skipped.length > 0 && ` · ${result.skipped.length} ${result.skipped.length === 1 ? "linha ignorada" : "linhas ignoradas"}`}
          </span>
          {result.skipped.length > 0 && (
            <ul>
              {result.skipped.slice(0, 8).map((s) => (
                <li key={s.row}>
                  Linha {s.row}: {s.reason}
                </li>
              ))}
            </ul>
          )}
        </span>
      )}
    </>
  );
}
