"use client";

import Link from "next/link";
import { useRef, useState, type ChangeEvent } from "react";
import { applyStockAction, finishStockAction, readStockAction } from "@/app/gestao/actions/stock";
import type { StockLine, StockPlan } from "@/server/import/stock";
import s from "./admin.module.css";

/**
 * EN: "Produtos → Importar → Stock Total (Word)": 1) choose the Word, 2) see what changes (nothing is written yet),
 *     3) apply in batches. Running it again with the same Word changes nothing.
 * PT: 1) escolher o Word, 2) ver o que muda (ainda nada é gravado), 3) aplicar aos poucos. Voltar a correr com o mesmo
 *     Word não muda nada.
 */

const BATCH = 50;

export function StockSyncImport() {
  const [phase, setPhase] = useState<"pick" | "reading" | "review" | "running" | "done">("pick");
  const [error, setError] = useState("");
  const [lines, setLines] = useState<StockLine[]>([]);
  const [plan, setPlan] = useState<StockPlan | null>(null);
  const [opts, setOpts] = useState({ creates: true, updates: true, drafts: true });
  const [progress, setProgress] = useState({ n: 0, total: 0, created: 0, updated: 0, drafted: 0 });
  const [failures, setFailures] = useState<string[]>([]);
  const stop = useRef(false);

  async function pick(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError("");
    setPhase("reading");
    const form = new FormData();
    form.set("file", file);
    const r = await readStockAction(form);
    if (!r.ok) {
      setError(r.message);
      setPhase("pick");
      return;
    }
    setLines(r.lines);
    setPlan(r.plan);
    setPhase("review");
  }

  async function run() {
    if (!plan) return;
    const keys = [...(opts.creates ? plan.creates : []), ...(opts.updates ? plan.updates : []), ...(opts.drafts ? plan.drafts : [])].map((x) => x.key);
    stop.current = false;
    setFailures([]);
    setPhase("running");
    const c = { n: 0, total: keys.length, created: 0, updated: 0, drafted: 0 };
    setProgress({ ...c });
    for (let i = 0; i < keys.length && !stop.current; i += BATCH) {
      const batch = keys.slice(i, i + BATCH);
      const r = await applyStockAction(lines, batch);
      if (r.ok) {
        c.created += r.created;
        c.updated += r.updated;
        c.drafted += r.drafted;
      } else setFailures((f) => [...f, `${batch[0]}…${batch[batch.length - 1]}: ${r.message}`]);
      c.n += batch.length;
      setProgress({ ...c });
    }
    await finishStockAction(`${c.created} criados, ${c.updated} actualizados, ${c.drafted} passados a rascunho${stop.current ? " (parada)" : ""}`);
    setPhase("done");
  }

  const pct = progress.total ? Math.round((progress.n / progress.total) * 100) : 100;
  const list = <T extends { key: string; code: string; name: string }>(items: T[], extra: (t: T) => string) => (
    <ul className={s.list}>
      {items.slice(0, 400).map((t) => (
        <li key={t.key} className={s.listItem}>
          <span className={s.strong}>{t.code}</span>
          <span className={s.muted}>
            {t.name} · {extra(t)}
          </span>
        </li>
      ))}
      {items.length > 400 && <li className={s.muted}>E mais {items.length - 400}.</li>}
    </ul>
  );

  return (
    <>
      {(phase === "pick" || phase === "reading") && (
        <section className={s.card}>
          <h2 className={s.h2}>1. Escolher o Word</h2>
          <p className={s.muted}>
            Escolha o <b>Stock Total</b> (.docx). Cada linha das tabelas é uma peça (REF · MARCA · TAM · COR · PREÇO), debaixo do título da secção (ex.: «VESTIDOS LONGOS»), que dá
            a categoria. As linhas a laranja (devolvidas à dona) ficam de fora. Ainda nada muda: primeiro vê o que vai mudar.
          </p>
          <label className={s.label}>
            Word do Stock Total
            <input type="file" accept=".docx" onChange={pick} className={s.input} disabled={phase === "reading"} />
          </label>
          {phase === "reading" && <p className={s.hint}>A ler o Word e a comparar com a loja…</p>}
          {error && <p className={s.error}>{error}</p>}
        </section>
      )}

      {phase === "review" && plan && (
        <>
          <div className={s.stats}>
            <div className={s.stat}>
              <span className={s.statLabel}>Peças novas</span>
              <span className={s.statValue}>{plan.creates.length}</span>
              <span className={s.statSub}>{plan.creates.filter((c) => c.yellow).length} a amarelo</span>
            </div>
            <div className={s.stat}>
              <span className={s.statLabel}>A actualizar</span>
              <span className={s.statValue}>{plan.updates.length}</span>
              <span className={s.statSub}>preço, quantidade, categoria ou publicar</span>
            </div>
            <div className={s.stat}>
              <span className={s.statLabel}>Fora do Word</span>
              <span className={s.statValue}>{plan.drafts.length}</span>
              <span className={s.statSub}>passam a rascunho</span>
            </div>
            <div className={s.stat}>
              <span className={s.statLabel}>Iguais</span>
              <span className={s.statValue}>{plan.unchanged}</span>
              <span className={s.statSub}>já estão como no Word</span>
            </div>
          </div>
          <section className={s.card}>
            <h2 className={s.h2}>2. Verificar antes de aplicar</h2>
            <p className={s.muted}>
              {plan.lines} linhas lidas · {plan.returned.length} peças devolvidas à dona ficam de fora{plan.returned.length ? ` (${plan.returned.join(", ")})` : ""}.
            </p>
            {plan.unknownSections.length > 0 && (
              <p className={s.warning}>Secções sem categoria conhecida (as peças entram sem tipo, em rascunho): {plan.unknownSections.join(", ")}.</p>
            )}
            <p className={s.muted}>
              As peças novas entram publicadas e aparecem no site assim que tiverem foto (as fotos importam-se depois em «Fotos de uma pasta»). Os preços de saldo não mudam aqui. Os produtos fora do
              Word não são apagados: passam a rascunho (armazém), com os dados todos.
            </p>
            <label className={s.check}>
              <input type="checkbox" checked={opts.creates} onChange={(e) => setOpts({ ...opts, creates: e.target.checked })} />
              Criar as {plan.creates.length} peças novas
            </label>
            <label className={s.check}>
              <input type="checkbox" checked={opts.updates} onChange={(e) => setOpts({ ...opts, updates: e.target.checked })} />
              Actualizar os {plan.updates.length} produtos com diferenças
            </label>
            <label className={s.check}>
              <input type="checkbox" checked={opts.drafts} onChange={(e) => setOpts({ ...opts, drafts: e.target.checked })} />
              Passar a rascunho os {plan.drafts.length} produtos que não estão no Word
            </label>
            <div className={s.actions}>
              <button type="button" className={s.btn} onClick={run} disabled={!(opts.creates || opts.updates || opts.drafts)}>
                Aplicar
              </button>
              <button type="button" className={s.btnOutline} onClick={() => setPhase("pick")}>
                Voltar
              </button>
            </div>
          </section>
          <details className={s.card}>
            <summary className={s.h2}>Peças novas ({plan.creates.length})</summary>
            {list(plan.creates, (c) => `${c.type ?? "sem tipo"} · ${c.price ? `${c.price.toLocaleString("pt-PT")} MT` : "sem preço"} · ${c.variants}${c.yellow ? " · amarelo" : ""}`)}
          </details>
          <details className={s.card}>
            <summary className={s.h2}>A actualizar ({plan.updates.length})</summary>
            {list(plan.updates, (u) => u.changes.join(" · "))}
          </details>
          <details className={s.card}>
            <summary className={s.h2}>Fora do Word, passam a rascunho ({plan.drafts.length})</summary>
            {list(plan.drafts, (d) => `${d.type ?? "sem tipo"} · ${d.stock} un.`)}
          </details>
        </>
      )}

      {(phase === "running" || phase === "done") && (
        <section className={s.card}>
          <h2 className={s.h2}>{phase === "running" ? "3. A aplicar…" : stop.current ? "Parado" : "Concluído"}</h2>
          <div className={s.bar} role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
            <span style={{ width: `${pct}%`, background: "var(--privee)" }} />
          </div>
          <p>
            {progress.n} de {progress.total} · {progress.created} criados · {progress.updated} actualizados · {progress.drafted} em rascunho
          </p>
          {phase === "running" ? (
            <>
              <p className={s.hint}>Mantenha esta página aberta. Se a fechar, escolha o Word outra vez: o que já foi feito não se repete.</p>
              <div className={s.actions}>
                <button type="button" className={s.btnOutline} onClick={() => (stop.current = true)}>
                  Parar
                </button>
              </div>
            </>
          ) : (
            <div className={s.actions}>
              <Link href="/gestao/produtos" className={s.btn}>
                Ver produtos
              </Link>
              <Link href="/gestao/produtos/importar/fotos" className={s.btnOutline}>
                Importar fotos
              </Link>
            </div>
          )}
          {failures.length > 0 && (
            <ul className={s.list}>
              {failures.slice(0, 40).map((f) => (
                <li key={f} className={s.listItem}>
                  <span className={s.muted}>{f}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </>
  );
}
