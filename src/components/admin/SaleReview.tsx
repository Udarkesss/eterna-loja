"use client";

import Image from "next/image";
import { useOptimistic, useState, useTransition } from "react";
import { confirmSalePiecesAction, removeSalePieceAction, type CollectionActionResult } from "@/app/gestao/actions/collections";
import { Icon } from "@/components/ui/Icon";
import c from "./AdminV3.module.css";
import k from "./Collections.module.css";
import d3 from "./Dashboard.module.css";

/**
 * EN: "Ver e confirmar" of Saldos: opens the staff-only preview of the site and lists every piece with its final price
 *     to tick off or take out. PT: «Ver e confirmar» dos Saldos: abre a pré-visualização do site, só para a equipa, e
 *     mostra cada peça com o preço final para confirmar ou retirar.
 */

interface Piece {
  id: string;
  code: string;
  brand: string;
  type: string;
  line: string;
  sizes: string;
  price: number;
  percent: number;
  salePrice: number;
  image: string | null;
  warnings: string[];
  confirmed: boolean;
}

const mt = (n: number) => `${n.toLocaleString("pt-PT").replace(/[.,]/g, " ")} MT`;
const LINES = [
  ["", "Todas"],
  ["roupa-de-festa", "Festa"],
  ["roupa-executiva", "Executiva"],
  ["acessorios", "Acessórios"],
] as const;
const SHOW = [
  ["all", "Todas"],
  ["todo", "Por confirmar"],
  ["done", "Confirmadas"],
  ["warn", "Com aviso"],
] as const;
const PAGE = 60;

export function SaleReview({ data }: { data: { id: string; name: string; dates: string; status: "draft" | "active" | "archived" | "scheduled"; pieces: Piece[] } }) {
  // EN: The tick shows at once; the server confirms behind it. PT: A marca aparece logo; o servidor confirma a seguir.
  const [pieces, mark] = useOptimistic(data.pieces, (cur: Piece[], c: { ids: string[]; on: boolean }) => cur.map((p) => (c.ids.includes(p.id) ? { ...p, confirmed: c.on } : p)));
  const [line, setLine] = useState("");
  const [show, setShow] = useState<(typeof SHOW)[number][0]>("all");
  const [shown, setShown] = useState(PAGE);
  const [removing, setRemoving] = useState<string | null>(null);
  const [res, setRes] = useState<CollectionActionResult | null>(null);
  const [pending, start] = useTransition();

  const matches = (p: Piece, s: typeof show) => (s === "todo" ? !p.confirmed : s === "done" ? p.confirmed : s === "warn" ? p.warnings.length > 0 : true);
  const inLine = pieces.filter((p) => !line || p.line === line);
  const list = inLine.filter((p) => matches(p, show));
  const visible = list.slice(0, shown);
  const done = pieces.filter((p) => p.confirmed).length;
  const waiting = visible.filter((p) => !p.confirmed && p.percent);

  const run = (work: () => Promise<CollectionActionResult>) =>
    start(async () => {
      const r = await work();
      setRes(r);
      setRemoving(null);
    });
  const confirm = (ids: string[], on: boolean) =>
    start(async () => {
      mark({ ids, on });
      setRes(await confirmSalePiecesAction(data.id, ids, on));
    });

  return (
    <div className={k.stack}>
      <section className={d3.panel}>
        <div className={d3.panelHead}>
          <h2>{data.name} no site</h2>
          <span className={c.st} data-tone={data.status === "active" ? "ok" : "warn"}>
            {data.status === "active" ? "Activa: as clientes já a vêem" : `${data.status === "scheduled" ? "Agendada" : "Ainda não activa"} · ${data.dates}`}
          </span>
        </div>
        <div className={k.body}>
          <span className={c.small}>
            {data.status === "active"
              ? "A colecção está activa neste site: os preços de saldo já são os que as clientes vêem e pagam."
              : "Abre o site como vai ficar com os saldos activos: menu, secção no Início, preços riscados e página dos saldos. Só quem está na gestão o vê assim; para as clientes nada muda até a colecção entrar."}
          </span>
          <span className={c.row} style={{ gap: 10, flexWrap: "wrap" }}>
            <a href={`/gestao/coleccoes/${data.id}/ver?em=inicio`} target="_blank" rel="noopener noreferrer" className={`${c.btnPrimary} ${c.sm}`}>
              <Icon name="eye" size={15} />
              Ver o Início
            </a>
            <a href={`/gestao/coleccoes/${data.id}/ver?em=pagina`} target="_blank" rel="noopener noreferrer" className={`${c.btn} ${c.sm}`}>
              <Icon name="eye" size={15} />
              Ver a página dos saldos
            </a>
          </span>
        </div>
      </section>

      <section className={d3.panel}>
        <div className={d3.panelHead}>
          <h2>
            Peças · {done} de {pieces.length} confirmadas
          </h2>
          <nav className={c.seg} aria-label="Linha">
            {LINES.map(([v, name]) => (
              <button key={v} type="button" aria-pressed={line === v} onClick={() => (setLine(v), setShown(PAGE))}>
                {name}
              </button>
            ))}
          </nav>
        </div>
        <div className={k.body}>
          <span className={c.row} style={{ gap: 12, flexWrap: "wrap", justifyContent: "space-between" }}>
            <span className={c.seg} role="group" aria-label="Mostrar">
              {SHOW.map(([v, name]) => (
                <button key={v} type="button" aria-pressed={show === v} onClick={() => (setShow(v), setShown(PAGE))}>
                  {name} ({inLine.filter((p) => matches(p, v)).length})
                </button>
              ))}
            </span>
            <span className={c.row} style={{ gap: 12 }}>
              {res && (
                <span role={res.ok ? "status" : "alert"} className={res.ok ? c.ok : c.err}>
                  {res.message}
                </span>
              )}
              <button type="button" className={`${c.btn} ${c.sm}`} disabled={!waiting.length} onClick={() => confirm(waiting.map((p) => p.id), true)}>
                <Icon name="check" size={15} />
                Confirmar as {waiting.length} à vista
              </button>
            </span>
          </span>

          <div className={k.grid}>
            {visible.map((p) => (
              <div key={p.id} className={k.piece}>
                <div className={k.photo} style={p.confirmed ? { outline: "2px solid var(--success, #4d6b4a)", outlineOffset: 2 } : undefined}>
                  {p.image && <Image src={p.image} alt="" fill sizes="180px" style={{ objectFit: "cover" }} />}
                  <span className={k.badge} style={{ background: "var(--danger)" }}>
                    −{p.percent}%
                  </span>
                </div>
                <span className={c.xsMuted} style={{ color: "var(--ink)" }}>
                  <b style={{ fontWeight: 500 }}>{p.code}</b> · {p.brand}
                </span>
                <span className={c.xsMuted}>
                  {p.type} · {p.sizes}
                </span>
                <span className={c.small}>
                  <s style={{ color: "var(--muted)" }}>{mt(p.price)}</s> <b style={{ fontWeight: 500, color: "var(--danger)" }}>{mt(p.salePrice)}</b>
                </span>
                {p.warnings.map((w) => (
                  <span key={w} className={c.st} data-tone="warn" style={{ alignSelf: "flex-start" }}>
                    {w}
                  </span>
                ))}
                {removing === p.id ? (
                  <span className={c.row} style={{ gap: 8, flexWrap: "wrap" }}>
                    <button type="button" className={`${c.btnPrimary} ${c.xs}`} disabled={pending} onClick={() => run(() => removeSalePieceAction(data.id, p.id))}>
                      Tirar dos saldos
                    </button>
                    <button type="button" className={c.textBtn} onClick={() => setRemoving(null)}>
                      Cancelar
                    </button>
                  </span>
                ) : (
                  <span className={c.row} style={{ gap: 8, flexWrap: "wrap" }}>
                    <button type="button" className={`${p.confirmed ? c.btnPrimary : c.btn} ${c.xs}`} aria-pressed={p.confirmed} disabled={!p.percent} onClick={() => confirm([p.id], !p.confirmed)}>
                      <Icon name="check" size={13} />
                      {p.confirmed ? "Confirmada" : "Confirmar"}
                    </button>
                    <button type="button" className={c.textBtn} onClick={() => setRemoving(p.id)}>
                      Tirar
                    </button>
                  </span>
                )}
              </div>
            ))}
          </div>
          {!visible.length && <span className={c.xsMuted}>Nenhuma peça aqui.</span>}
          {list.length > shown && (
            <button type="button" className={`${c.btn} ${c.sm}`} style={{ alignSelf: "center" }} onClick={() => setShown(shown + PAGE)}>
              Mostrar mais ({list.length - shown})
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
